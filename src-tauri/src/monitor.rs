//! Shared native telemetry sampler.
//!
//! One background thread samples Windows performance data and fans the same
//! snapshot out to every subscribed WebView. No JS polling and no sysinfo.

use std::collections::HashSet;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use tauri::{AppHandle, Emitter, EventTarget, Manager};
use windows::core::PCWSTR;
use windows::Win32::Foundation::{ERROR_SUCCESS, FILETIME};
use windows::Win32::NetworkManagement::IpHelper::{
    FreeMibTable, GetIfTable2, IF_TYPE_SOFTWARE_LOOPBACK, IF_TYPE_TUNNEL, MIB_IF_ROW2,
};
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
use windows::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW,
    PdhOpenQueryW, PDH_CSTATUS_NEW_DATA, PDH_CSTATUS_VALID_DATA, PDH_FMT_COUNTERVALUE_ITEM_W,
    PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY, PDH_MORE_DATA,
};
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::System::SystemInformation::{
    GetTickCount64, GlobalMemoryStatusEx, MEMORYSTATUSEX,
};
use windows::Win32::System::Threading::GetSystemTimes;
use wmi::WMIConnection;

use crate::models::{AppConfig, Metrics, PerformanceMode};

pub struct MetricsService {
    app: AppHandle,
    subscribers: Mutex<HashSet<String>>,
    snapshot: Mutex<Metrics>,
    interval_ms: AtomicU64,
    started: Mutex<bool>,
}

impl MetricsService {
    pub fn new(app: AppHandle, interval_ms: u64) -> Arc<Self> {
        Arc::new(Self {
            app,
            subscribers: Mutex::new(HashSet::new()),
            snapshot: Mutex::new(Metrics {
                interval_ms,
                ..Metrics::default()
            }),
            interval_ms: AtomicU64::new(interval_ms),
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
        let spawn = std::thread::Builder::new()
            .name("lucent-telemetry".into())
            .spawn(move || service.run());
        if let Err(error) = spawn {
            crate::diag::log(&self.app, &format!("telemetry thread failed: {error}"));
        }
    }

    pub fn subscribe(&self, label: String) {
        self.subscribers.lock().unwrap().insert(label);
    }

    pub fn unsubscribe(&self, label: &str) {
        self.subscribers.lock().unwrap().remove(label);
    }

    pub fn set_interval(&self, interval_ms: u64) {
        let interval_ms = interval_ms.clamp(500, 10_000);
        self.interval_ms.store(interval_ms, Ordering::Relaxed);
        if let Ok(mut snapshot) = self.snapshot.lock() {
            snapshot.interval_ms = interval_ms;
        }
    }

    pub fn current(&self) -> Metrics {
        self.snapshot.lock().map(|m| m.clone()).unwrap_or_default()
    }

    fn run(&self) {
        let mut sampler = Sampler::new(&self.app);
        loop {
            let active = !self.subscribers.lock().unwrap().is_empty();
            if !active {
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }
            let interval = self.interval_ms.load(Ordering::Relaxed).max(500);
            let metrics = sampler.sample(interval);
            if let Ok(mut snapshot) = self.snapshot.lock() {
                *snapshot = metrics.clone();
            }
            let labels: Vec<String> = self.subscribers.lock().unwrap().iter().cloned().collect();
            for label in labels {
                if self.app.get_webview_window(&label).is_some() {
                    let _ = self.app.emit_to(
                        EventTarget::webview_window(label),
                        "system-metrics",
                        metrics.clone(),
                    );
                }
            }
            // Sleep in slices so unsubscribing is observed promptly.
            let deadline = Instant::now() + Duration::from_millis(interval);
            while Instant::now() < deadline {
                if self.subscribers.lock().unwrap().is_empty() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(80));
            }
        }
    }
}

pub fn interval_for(config: &AppConfig) -> u64 {
    let base = match config.settings.performance_mode {
        PerformanceMode::Performance => 2500,
        PerformanceMode::Balanced | PerformanceMode::Visual => 1000,
        PerformanceMode::Work => 2000,
        PerformanceMode::Gaming => 5000,
    };
    if config.settings.battery_friendly && on_battery() {
        (base * 2).min(10_000)
    } else {
        base
    }
}

fn on_battery() -> bool {
    unsafe {
        let mut status = SYSTEM_POWER_STATUS::default();
        if GetSystemPowerStatus(&mut status).is_ok() {
            // 0 = offline (battery), 255 = unknown.
            status.ACLineStatus == 0
        } else {
            false
        }
    }
}

struct Sampler {
    prev_cpu: Option<(u64, u64, u64)>,
    prev_net: Option<(u64, u64, Instant)>,
    gpu: Option<GpuQuery>,
    gpu_failed: bool,
    cpu_temp: Option<f64>,
    last_temp_at: Option<Instant>,
    wmi: Option<WMIConnection>,
    wmi_failed: bool,
}

impl Sampler {
    fn new(app: &AppHandle) -> Self {
        // WMI initializes COM on this thread on first use. Failure is non-fatal.
        let wmi = WMIConnection::with_namespace_path("ROOT\\WMI").ok();
        let gpu = GpuQuery::new(app);
        Self {
            prev_cpu: None,
            prev_net: None,
            gpu,
            gpu_failed: false,
            cpu_temp: None,
            last_temp_at: None,
            wmi,
            wmi_failed: false,
        }
    }

    fn sample(&mut self, interval: u64) -> Metrics {
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        let cpu = self.cpu_percent().unwrap_or(0.0);
        let (ram_used, ram_total, ram_percent) = memory();
        let (download_bps, upload_bps) = self.network_rates();
        let (disk_used, disk_total) = disk_usage();
        let gpu = if self.gpu.is_some() && !self.gpu_failed {
            let value = self.gpu.as_ref().and_then(|q| q.sample());
            if value.is_none() {
                self.gpu_failed = true;
            }
            value
        } else {
            None
        };
        let cpu_temp = self.cpu_temperature();
        let uptime_secs = unsafe { GetTickCount64() / 1000 };

        Metrics {
            timestamp: now_ms,
            cpu,
            ram_used,
            ram_total,
            ram_percent,
            gpu,
            cpu_temp,
            gpu_temp: None,
            download_bps,
            upload_bps,
            disk_used,
            disk_total,
            uptime_secs,
            interval_ms: interval,
        }
    }

    fn cpu_percent(&mut self) -> Option<f64> {
        unsafe {
            let mut idle = FILETIME::default();
            let mut kernel = FILETIME::default();
            let mut user = FILETIME::default();
            GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)).ok()?;
            let idle = filetime(idle);
            let kernel = filetime(kernel);
            let user = filetime(user);
            let total = kernel.saturating_add(user);
            let result = if let Some((prev_idle, prev_kernel, prev_user)) = self.prev_cpu {
                let total_delta = total.saturating_sub(prev_kernel.saturating_add(prev_user));
                let idle_delta = idle.saturating_sub(prev_idle);
                if total_delta > 0 {
                    let busy = total_delta.saturating_sub(idle_delta) as f64;
                    Some((busy / total_delta as f64) * 100.0)
                } else {
                    Some(0.0)
                }
            } else {
                Some(0.0)
            };
            self.prev_cpu = Some((idle, kernel, user));
            result.map(|v| v.clamp(0.0, 100.0))
        }
    }

    fn network_rates(&mut self) -> (f64, f64) {
        unsafe {
            let mut table: *mut windows::Win32::NetworkManagement::IpHelper::MIB_IF_TABLE2 =
                std::ptr::null_mut();
            if GetIfTable2(&mut table) != ERROR_SUCCESS || table.is_null() {
                return (0.0, 0.0);
            }
            let mut down = 0u64;
            let mut up = 0u64;
            {
                let table_ref = &*table;
                let rows = std::slice::from_raw_parts(
                    table_ref.Table.as_ptr(),
                    table_ref.NumEntries as usize,
                );
                for row in rows {
                    let row: &MIB_IF_ROW2 = row;
                    if row.Type == IF_TYPE_SOFTWARE_LOOPBACK
                        || row.Type == IF_TYPE_TUNNEL
                        || row.OperStatus != IfOperStatusUp
                    {
                        continue;
                    }
                    down = down.saturating_add(row.InOctets);
                    up = up.saturating_add(row.OutOctets);
                }
            }
            FreeMibTable(table as *const _);

            let now = Instant::now();
            let rates = if let Some((prev_down, prev_up, prev_at)) = self.prev_net {
                let elapsed = now.duration_since(prev_at).as_secs_f64().max(0.05);
                (
                    down.saturating_sub(prev_down) as f64 / elapsed,
                    up.saturating_sub(prev_up) as f64 / elapsed,
                )
            } else {
                (0.0, 0.0)
            };
            self.prev_net = Some((down, up, now));
            rates
        }
    }

    fn cpu_temperature(&mut self) -> Option<f64> {
        if self.wmi_failed {
            return self.cpu_temp;
        }
        let now = Instant::now();
        if let Some(last) = self.last_temp_at {
            if now.duration_since(last) < Duration::from_secs(30) {
                return self.cpu_temp;
            }
        }
        self.last_temp_at = Some(now);
        if self.wmi.is_none() {
            self.wmi = WMIConnection::with_namespace_path("ROOT\\WMI").ok();
        }
        let Some(wmi) = &self.wmi else {
            self.wmi_failed = true;
            return None;
        };
        let rows: Vec<ThermalZone> =
            match wmi.raw_query("SELECT CurrentTemperature FROM MSAcpi_ThermalZoneTemperature") {
                Ok(rows) => rows,
                Err(_) => {
                    self.cpu_temp = None;
                    return None;
                }
            };
        let value = rows
            .iter()
            .filter_map(|zone| zone.CurrentTemperature)
            .map(|tenths_kelvin| tenths_kelvin as f64 / 10.0 - 273.15)
            .find(|celsius| *celsius > 0.0 && *celsius < 125.0);
        self.cpu_temp = value;
        value
    }
}

#[derive(Debug, Deserialize)]
#[allow(non_snake_case)]
struct ThermalZone {
    #[serde(default)]
    CurrentTemperature: Option<u32>,
}

fn filetime(value: FILETIME) -> u64 {
    ((value.dwHighDateTime as u64) << 32) | value.dwLowDateTime as u64
}

fn memory() -> (u64, u64, f64) {
    unsafe {
        let mut status = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        if GlobalMemoryStatusEx(&mut status).is_err() {
            return (0, 0, 0.0);
        }
        let total = status.ullTotalPhys;
        let used = total.saturating_sub(status.ullAvailPhys);
        let percent = if total > 0 {
            (used as f64 / total as f64) * 100.0
        } else {
            0.0
        };
        (used, total, percent)
    }
}

fn disk_usage() -> (u64, u64) {
    let root = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    let root = windows::core::HSTRING::from(format!("{root}\\"));
    unsafe {
        let mut free = 0u64;
        let mut total = 0u64;
        if GetDiskFreeSpaceExW(
            PCWSTR(root.as_ptr()),
            None,
            Some(&mut total),
            Some(&mut free),
        )
        .is_err()
        {
            return (0, 0);
        }
        (total.saturating_sub(free), total)
    }
}

struct GpuQuery {
    query: PDH_HQUERY,
    counter: PDH_HCOUNTER,
}

impl GpuQuery {
    fn new(app: &AppHandle) -> Option<Self> {
        unsafe {
            let mut query = PDH_HQUERY::default();
            let status = PdhOpenQueryW(PCWSTR::null(), 0, &mut query);
            if status != 0 {
                return None;
            }
            let mut counter = PDH_HCOUNTER::default();
            let path = windows::core::HSTRING::from("\\GPU Engine(*)\\Utilization Percentage");
            let status = PdhAddEnglishCounterW(query, PCWSTR(path.as_ptr()), 0, &mut counter);
            if status != 0 {
                PdhCloseQuery(query);
                crate::diag::log(
                    app,
                    "GPU PDH counter unavailable; GPU load will be reported as unknown",
                );
                return None;
            }
            let _ = PdhCollectQueryData(query);
            Some(Self { query, counter })
        }
    }

    fn sample(&self) -> Option<f64> {
        unsafe {
            if PdhCollectQueryData(self.query) != 0 {
                return None;
            }
            let mut size = 0u32;
            let mut count = 0u32;
            let status = PdhGetFormattedCounterArrayW(
                self.counter,
                PDH_FMT_DOUBLE,
                &mut size,
                &mut count,
                None,
            );
            if status != PDH_MORE_DATA && status != 0 {
                return None;
            }
            if size == 0 || count == 0 {
                return None;
            }
            let mut buffer = vec![0u8; size as usize];
            let items_ptr = buffer.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
            let status = PdhGetFormattedCounterArrayW(
                self.counter,
                PDH_FMT_DOUBLE,
                &mut size,
                &mut count,
                Some(items_ptr),
            );
            if status != 0 {
                return None;
            }
            let items = std::slice::from_raw_parts(items_ptr, count as usize);
            let mut sum = 0.0f64;
            let mut valid = false;
            for item in items {
                let status = item.FmtValue.CStatus;
                if status == PDH_CSTATUS_VALID_DATA || status == PDH_CSTATUS_NEW_DATA {
                    let value = item.FmtValue.Anonymous.doubleValue;
                    if value.is_finite() {
                        sum += value.max(0.0);
                        valid = true;
                    }
                }
            }
            if valid {
                Some(sum.clamp(0.0, 100.0))
            } else {
                None
            }
        }
    }
}

impl Drop for GpuQuery {
    fn drop(&mut self) {
        unsafe {
            let _ = PdhCloseQuery(self.query);
        }
    }
}
