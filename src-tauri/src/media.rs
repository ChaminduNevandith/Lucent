//! Windows Global System Media Transport Controls integration.
//!
//! Lucent is not a player: it reads the current Windows session and forwards
//! transport commands. Polling only runs while a media widget is enabled.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use tauri::{AppHandle, Emitter};
use windows::Foundation::TimeSpan;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession, GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Storage::Streams::DataReader;
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};

use crate::models::{MediaInfo, PlaybackStatus};

const POLL_INTERVAL: Duration = Duration::from_millis(2000);
const MAX_ARTWORK_BYTES: u64 = 6 * 1024 * 1024;

pub struct MediaService {
    app: AppHandle,
    enabled: AtomicBool,
    cached: Mutex<MediaInfo>,
    started: Mutex<bool>,
}

impl MediaService {
    pub fn new(app: AppHandle) -> Arc<Self> {
        Arc::new(Self {
            app,
            enabled: AtomicBool::new(false),
            cached: Mutex::new(MediaInfo::default()),
            started: Mutex::new(false),
        })
    }

    pub fn start(self: &Arc<Self>) {
        let mut started = self.started.lock().unwrap();
        if *started {
            return;
        }
        *started = true;
        drop(started);
        let service = Arc::clone(self);
        let spawn = thread::Builder::new()
            .name("lucent-media".into())
            .spawn(move || service.run());
        if let Err(error) = spawn {
            crate::diag::log(&self.app, &format!("media thread failed: {error}"));
        }
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.enabled.store(enabled, Ordering::Relaxed);
    }

    pub fn current(&self) -> MediaInfo {
        self.cached.lock().map(|m| m.clone()).unwrap_or_default()
    }

    pub fn action(&self, action: &str) -> Result<MediaInfo, String> {
        init_winrt();
        let manager = request_manager()?;
        let session = manager
            .GetCurrentSession()
            .map_err(|_| "No active Windows media session.".to_string())?;
        let result = match action {
            "play_pause" => session
                .TryTogglePlayPauseAsync()
                .map_err(stringify)?
                .get()
                .map_err(stringify),
            "next" => session
                .TrySkipNextAsync()
                .map_err(stringify)?
                .get()
                .map_err(stringify),
            "previous" => session
                .TrySkipPreviousAsync()
                .map_err(stringify)?
                .get()
                .map_err(stringify),
            other => return Err(format!("Unknown media action: {other}")),
        };
        result.map_err(|_| "Windows rejected the media command.".to_string())?;
        // Give the session a moment to publish its new state; the polling
        // thread will emit the change to every listening widget.
        thread::sleep(Duration::from_millis(120));
        Ok(self.current())
    }

    fn run(&self) {
        init_winrt();
        let mut manager: Option<GlobalSystemMediaTransportControlsSessionManager> = None;
        let mut artwork: Option<String> = None;
        let mut artwork_key = String::new();

        loop {
            if !self.enabled.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(400));
                continue;
            }
            if manager.is_none() {
                manager = request_manager().ok();
            }
            let info = if let Some(manager) = &manager {
                match manager.GetCurrentSession() {
                    Ok(session) => read_session(&session, &mut artwork, &mut artwork_key),
                    Err(_) => {
                        artwork = None;
                        artwork_key.clear();
                        MediaInfo::default()
                    }
                }
            } else {
                MediaInfo::default()
            };

            let changed = {
                let mut cached = self.cached.lock().unwrap();
                if *cached != info {
                    *cached = info.clone();
                    true
                } else {
                    false
                }
            };
            if changed {
                let _ = self.app.emit("media-changed", &info);
            }

            let deadline = std::time::Instant::now() + POLL_INTERVAL;
            while std::time::Instant::now() < deadline {
                if !self.enabled.load(Ordering::Relaxed) {
                    break;
                }
                thread::sleep(Duration::from_millis(150));
            }
        }
    }
}

fn init_winrt() {
    unsafe {
        let _ = RoInitialize(RO_INIT_MULTITHREADED);
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

fn request_manager() -> Result<GlobalSystemMediaTransportControlsSessionManager, String> {
    GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(stringify)?
        .get()
        .map_err(stringify)
}

fn stringify(error: windows::core::Error) -> String {
    error.message().to_string()
}

fn read_session(
    session: &GlobalSystemMediaTransportControlsSession,
    artwork: &mut Option<String>,
    artwork_key: &mut String,
) -> MediaInfo {
    let app_id = session.SourceAppUserModelId().ok().map(|s| s.to_string());
    let media = match session.TryGetMediaPropertiesAsync() {
        Ok(op) => match op.get() {
            Ok(properties) => properties,
            Err(_) => return MediaInfo::default(),
        },
        Err(_) => return MediaInfo::default(),
    };

    let title = hstring(media.Title());
    let artist = hstring(media.Artist()).or_else(|| hstring(media.AlbumArtist()));
    let album = hstring(media.AlbumTitle());
    let status = session
        .GetPlaybackInfo()
        .ok()
        .and_then(|info| info.PlaybackStatus().ok())
        .map(map_status)
        .unwrap_or(PlaybackStatus::None);

    let (position_ms, duration_ms) = session
        .GetTimelineProperties()
        .map(|timeline| {
            let position = timeline.Position().map(span_ms).unwrap_or(0);
            let start = timeline.StartTime().map(span_ms).unwrap_or(0);
            let end = timeline.EndTime().map(span_ms).unwrap_or(0);
            let duration = end.saturating_sub(start);
            (
                Some(position as u64),
                if duration > 0 {
                    Some(duration as u64)
                } else {
                    None
                },
            )
        })
        .unwrap_or((None, None));

    let key = format!(
        "{}|{}|{}",
        app_id.clone().unwrap_or_default(),
        title.clone().unwrap_or_default(),
        album.clone().unwrap_or_default()
    );
    if key != *artwork_key {
        *artwork_key = key;
        *artwork = read_artwork(&media);
    }

    let available = title.is_some() || artist.is_some();
    MediaInfo {
        available,
        title,
        artist,
        album,
        status,
        artwork: artwork.clone(),
        app_id,
        position_ms,
        duration_ms,
    }
}

fn hstring(value: windows::core::Result<windows::core::HSTRING>) -> Option<String> {
    let text = value.ok()?.to_string();
    let trimmed = text.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn map_status(status: GlobalSystemMediaTransportControlsSessionPlaybackStatus) -> PlaybackStatus {
    if status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing {
        PlaybackStatus::Playing
    } else if status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused {
        PlaybackStatus::Paused
    } else if status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Stopped
        || status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed
    {
        PlaybackStatus::Stopped
    } else {
        PlaybackStatus::None
    }
}

fn span_ms(span: TimeSpan) -> i64 {
    span.Duration / 10_000
}

fn read_artwork(
    media: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
) -> Option<String> {
    let reference = media.Thumbnail().ok()?;
    let stream = reference.OpenReadAsync().ok()?.get().ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > MAX_ARTWORK_BYTES {
        return None;
    }
    let input = stream.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input).ok()?;
    reader.LoadAsync(size as u32).ok()?.get().ok()?;
    let mut bytes = vec![0u8; size as usize];
    reader.ReadBytes(&mut bytes).ok()?;
    if bytes.is_empty() {
        return None;
    }
    let content_type = stream
        .ContentType()
        .map(|value| value.to_string())
        .unwrap_or_else(|_| "image/jpeg".into());
    Some(format!(
        "data:{content_type};base64,{}",
        BASE64.encode(bytes)
    ))
}
