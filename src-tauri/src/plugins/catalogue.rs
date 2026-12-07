//! Catalogue loading: a bundled offline snapshot plus an optional GitHub-hosted
//! catalogue. Package signatures and hashes are verified at installation time,
//! not trusted because a catalogue said so.

use std::time::Duration;

use super::types::*;
use super::validate::{is_valid_plugin_id, validate_manifest};

pub const BUNDLED_CATALOGUE: &str = include_str!("../../../catalogue/index.json");

pub fn bundled_catalogue() -> Result<Catalogue, String> {
    let catalogue: Catalogue = serde_json::from_str(BUNDLED_CATALOGUE)
        .map_err(|error| format!("Bundled catalogue is invalid: {error}"))?;
    validate_catalogue(&catalogue)?;
    Ok(catalogue)
}

pub fn bundled_package(id: &str, version: &str) -> Option<&'static str> {
    super::bundled_packages::package(id, version)
}

pub fn validate_catalogue(catalogue: &Catalogue) -> Result<(), String> {
    if catalogue.schema_version != PLUGIN_SCHEMA_VERSION {
        return Err(format!(
            "Unsupported catalogue schema version {}.",
            catalogue.schema_version
        ));
    }
    if catalogue.plugins.len() > 500 {
        return Err("Catalogue contains more than 500 entries.".into());
    }
    let mut seen = std::collections::HashSet::new();
    for entry in &catalogue.plugins {
        let (errors, _) = validate_manifest(&entry.manifest);
        if !errors.is_empty() {
            return Err(format!(
                "Catalogue entry '{}' has an invalid manifest: {}",
                entry.manifest.id,
                errors.join(" ")
            ));
        }
        if !is_valid_plugin_id(&entry.manifest.id) {
            return Err("Catalogue contains an invalid plugin id.".into());
        }
        if !seen.insert(entry.manifest.id.clone()) {
            return Err(format!(
                "Catalogue contains duplicate plugin id '{}'.",
                entry.manifest.id
            ));
        }
        for version in &entry.versions {
            if semver::Version::parse(&version.version).is_err() {
                return Err(format!(
                    "Catalogue entry '{}' has an invalid version.",
                    entry.manifest.id
                ));
            }
            if version.version != entry.manifest.version {
                // Older versions are allowed, but each must be a valid SemVer.
            }
            let allowed_url = version.url.starts_with("https://")
                || version.url.starts_with("http://localhost")
                || version.url.starts_with("bundled:");
            if !allowed_url {
                return Err(format!(
                    "Catalogue entry '{}' has an unsupported package URL.",
                    entry.manifest.id
                ));
            }
            if version.sha256.len() != 64
                || !version.sha256.chars().all(|ch| ch.is_ascii_hexdigit())
            {
                return Err(format!(
                    "Catalogue entry '{}' has an invalid SHA-256.",
                    entry.manifest.id
                ));
            }
            if version.signature.is_some() != version.key_id.is_some() {
                return Err(format!(
                    "Catalogue entry '{}' has an incomplete signature record.",
                    entry.manifest.id
                ));
            }
        }
    }
    Ok(())
}

/// Parses a catalogue `generatedAt` value.
///
/// Returns `None` for values that are not RFC 3339 so callers can skip the
/// comparison instead of guessing which catalogue is newer.
pub fn parse_generated_at(value: &str) -> Option<chrono::DateTime<chrono::FixedOffset>> {
    chrono::DateTime::parse_from_rfc3339(value).ok()
}

/// True when `candidate` was generated before `reference`.
pub fn is_older_than(candidate: &str, reference: &str) -> bool {
    match (parse_generated_at(candidate), parse_generated_at(reference)) {
        (Some(candidate), Some(reference)) => candidate < reference,
        _ => false,
    }
}

pub async fn fetch_catalogue(url: &str) -> Result<Catalogue, String> {
    if !(url.starts_with("https://") || url.starts_with("http://localhost")) {
        return Err("Catalogue URL must use HTTPS.".into());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("Lucent-Plugin-Engine/0.2")
        .build()
        .map_err(|error| format!("Could not create HTTP client: {error}"))?;
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|error| format!("Could not reach the plugin catalogue: {error}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "Plugin catalogue returned HTTP {}.",
            response.status()
        ));
    }
    if let Some(length) = response.content_length() {
        if length > 5 * 1024 * 1024 {
            return Err("Plugin catalogue is larger than the 5 MB limit.".into());
        }
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("Could not download the plugin catalogue: {error}"))?;
    if bytes.len() > 5 * 1024 * 1024 {
        return Err("Plugin catalogue is larger than the 5 MB limit.".into());
    }
    let catalogue: Catalogue = serde_json::from_slice(&bytes)
        .map_err(|error| format!("Plugin catalogue is not valid JSON: {error}"))?;
    validate_catalogue(&catalogue)?;
    Ok(catalogue)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_catalogue_is_valid() {
        let catalogue = bundled_catalogue().expect("bundled catalogue should parse");
        assert!(!catalogue.plugins.is_empty());
        assert!(catalogue
            .plugins
            .iter()
            .any(|entry| entry.manifest.category == PluginCategory::DesktopWidget));
        for category in PluginCategory::all() {
            assert!(
                catalogue
                    .plugins
                    .iter()
                    .any(|entry| entry.manifest.category == category),
                "missing category {}",
                category.key()
            );
        }
    }

    #[test]
    fn generated_at_comparison_handles_offsets_and_invalid_values() {
        assert!(is_older_than(
            "2026-12-06T04:24:34.135Z",
            "2026-12-07T02:09:49.175Z"
        ));
        assert!(!is_older_than(
            "2026-12-07T02:09:49.175Z",
            "2026-12-06T04:24:34.135Z"
        ));
        // Equal timestamps are not "older", so a rebuild with the same
        // catalogue still refreshes.
        assert!(!is_older_than(
            "2026-12-07T02:09:49.175Z",
            "2026-12-07T02:09:49.175Z"
        ));
        // Unparseable values fall back to accepting the candidate.
        assert!(!is_older_than("not-a-date", "2026-12-07T02:09:49.175Z"));
        assert!(!is_older_than("2026-12-07T02:09:49.175Z", "not-a-date"));
    }
}
