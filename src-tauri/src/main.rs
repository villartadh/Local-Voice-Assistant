#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod audio;
mod desktop;
mod diagnostic_counts;
mod runtime;
mod model_download;
mod hf_download;
#[cfg(any(windows, test))]
mod wake_detector;
fn main() {
    runtime::run();
}
