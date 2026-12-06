//! The Lucent plugin platform.
//!
//! The module is split into small, testable layers:
//!
//! - [`types`]: the serialisable domain model shared with the frontend.
//! - [`validate`]: manifest, package, compatibility and signature checks.
//! - [`store`]: atomic on-disk registry, snapshot and catalogue persistence.
//! - [`catalogue`]: the embedded offline catalogue and the GitHub refresh.
//! - [`native`]: optional native-plugin preflight (no injector is shipped).
//! - [`service`]: the lifecycle engine used by the Tauri command surface.
//!
//! Frontend plugins are declarative data. They ship a `view.json` that the host
//! renders; no third-party JavaScript or webview is executed. Native plugins
//! are installed as trusted, privileged metadata only and stay disabled because
//! this build deliberately contains no injection runtime.

pub mod bundled_packages;
pub mod catalogue;
pub mod effects;
pub mod native;
pub mod service;
pub mod store;
pub mod trusted_keys;
pub mod types;
pub mod validate;

pub use service::PluginService;
