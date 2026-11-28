use anyhow::{bail, Context, Result};
use std::{
    io::Read,
    process::{Child, Command, Stdio},
    sync::mpsc,
    time::{Duration, Instant},
};

const TEXT_LIMIT: usize = 64 * 1024;
const SCREEN_LIMIT: usize = 12 * 1024 * 1024;
const TEXT_TIMEOUT: Duration = Duration::from_secs(12);
const SCREEN_TIMEOUT: Duration = Duration::from_secs(20);

struct ChildGuard {
    child: Child,
    finished: bool,
}
impl Drop for ChildGuard {
    fn drop(&mut self) {
        if !self.finished {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}

// Drain only a bounded amount of stdout concurrently with a deadline/consent
// poll; never store stderr, and never pass model text into command lines.
fn checked(mut cmd: Command, limit: usize, timeout: Duration, cancelled: &dyn Fn() -> bool) -> Result<Vec<u8>> {
    if cancelled() { bail!("Desktop action cancelled before launch"); }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut guard = ChildGuard { child: cmd.spawn().context("Desktop command not available")?, finished: false };
    let pipe = guard.child.stdout.take().context("Could not read desktop command output")?;
    let (tx, rx) = mpsc::channel();
    std::thread::Builder::new().name("desktop-output".into()).spawn(move || {
        let mut bytes = Vec::new();
        let result = pipe.take((limit + 1) as u64).read_to_end(&mut bytes).map(|_| bytes);
        let _ = tx.send(result);
    })?;
    let deadline = Instant::now() + timeout;
    let mut exit = None;
    let mut output = None;
    loop {
        if cancelled() { bail!("Desktop action cancelled"); }
        if Instant::now() >= deadline { bail!("Desktop command reached its time limit"); }
        if output.is_none() {
            match rx.try_recv() {
                Ok(result) => {
                    let bytes = result.context("Could not read desktop command output")?;
                    if bytes.len() > limit { bail!("Desktop output too large"); }
                    output = Some(bytes);
                }
                Err(mpsc::TryRecvError::Empty) => {},
                Err(mpsc::TryRecvError::Disconnected) => bail!("Desktop output reader stopped"),
            }
        }
        if exit.is_none() {
            exit = guard.child.try_wait()?;
            if let Some(status) = &exit {
                guard.finished = true;
                if !status.success() { bail!("Desktop command failed (check OS permissions)"); }
            }
        }
        if exit.is_some() {
            if let Some(bytes) = output.take() {
                return Ok(bytes);
            }
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[cfg(windows)]
fn powershell_command(script: &str) -> Result<Command> {
    // Resolve the trusted OS executable, not an arbitrary powershell.exe on PATH.
    let root = std::env::var_os("SystemRoot").context("Windows SystemRoot is missing")?;
    let exe = std::path::PathBuf::from(root).join("System32").join("WindowsPowerShell").join("v1.0").join("powershell.exe");
    if !exe.is_file() { bail!("Windows PowerShell not found"); }
    let mut cmd = Command::new(exe);
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", script]);
    Ok(cmd)
}
#[cfg(windows)]
fn powershell(script: &str, limit: usize, timeout: Duration, cancelled: &dyn Fn() -> bool) -> Result<String> {
    String::from_utf8(checked(powershell_command(script)?, limit, timeout, cancelled)?).context("Desktop command returned invalid UTF-8")
}
#[cfg(not(windows))]
fn text_cmd(program: &str, args: &[&str], cancelled: &dyn Fn() -> bool) -> Result<String> {
    let mut cmd = Command::new(program);
    cmd.args(args);
    String::from_utf8(checked(cmd, TEXT_LIMIT, TEXT_TIMEOUT, cancelled)?).context("Desktop command returned invalid UTF-8")
}
pub fn clipboard(cancelled: &dyn Fn() -> bool) -> Result<String> {
    #[cfg(windows)]
    let text = powershell(r#"$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $text=Get-Clipboard -Raw -Format Text; if($null -ne $text){[Console]::Write($text.Substring(0,[Math]::Min($text.Length,16000)))}"#, TEXT_LIMIT, TEXT_TIMEOUT, cancelled)?;
    #[cfg(target_os = "macos")]
    let text = text_cmd("pbpaste", &[], cancelled)?;
    #[cfg(target_os = "linux")]
    let text = text_cmd("wl-paste", &["--no-newline"], cancelled).or_else(|_| text_cmd("xclip", &["-selection", "clipboard", "-o"], cancelled))?;
    Ok(text.chars().take(16000).collect())
}
pub fn running_apps(cancelled: &dyn Fn() -> bool) -> Result<String> {
    #[cfg(windows)]
    let text = powershell(r#"$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $names=Get-Process | Where-Object {$_.MainWindowHandle -ne 0} | Select-Object -ExpandProperty ProcessName | Sort-Object -Unique | Select-Object -First 200; [Console]::Write(($names -join [Environment]::NewLine))"#, TEXT_LIMIT, TEXT_TIMEOUT, cancelled)?;
    #[cfg(target_os="macos")]
    let text = text_cmd("osascript", &["-e", "tell application \"System Events\" to get name of every application process whose background only is false"], cancelled)?;
    #[cfg(target_os = "linux")]
    let text = {
        // wmctrl includes window titles; return process names only.
        let windows = text_cmd("wmctrl", &["-lp"], cancelled)?;
        let mut names = std::collections::BTreeSet::new();
        for line in windows.lines().take(300) {
            if cancelled() { bail!("Application listing cancelled"); }
            if let Some(pid) = line.split_whitespace().nth(2).and_then(|s| s.parse::<u32>().ok()) {
                if let Ok(name) = std::fs::read_to_string(format!("/proc/{pid}/comm")) {
                    if !name.trim().is_empty() { names.insert(name.trim().to_owned()); }
                }
            }
        }
        names.into_iter().collect::<Vec<_>>().join("\n")
    };
    Ok(text.trim().chars().take(8000).collect())
}
#[cfg(windows)]
fn validate_windows_png(encoded: &str) -> Result<()> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(encoded).context("Invalid screenshot encoding")?;
    if bytes.len() < 33 || bytes.len() > 8 * 1024 * 1024 ||
        &bytes[..8] != b"\x89PNG\r\n\x1a\n" || &bytes[8..12] != &[0,0,0,13] || &bytes[12..16] != b"IHDR" {
        bail!("Invalid or oversized screenshot image");
    }
    let width = u32::from_be_bytes(bytes[16..20].try_into()?);
    let height = u32::from_be_bytes(bytes[20..24].try_into()?);
    if !(1..=1600).contains(&width) || !(1..=1600).contains(&height) {
        bail!("Screenshot dimensions exceed the vision input limit");
    }
    Ok(())
}
pub fn screenshot(cancelled: &dyn Fn() -> bool) -> Result<String> {
    #[cfg(windows)]
    {
        // Fixed script; primary display only, no files, no model-provided input.
        let script = r#"
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds
if($b.Width -le 0 -or $b.Height -le 0 -or $b.Width -gt 8192 -or $b.Height -gt 8192 -or ([long]$b.Width * $b.Height) -gt 33554432){throw 'Unsupported primary display dimensions'}
$bmp=$null; $g=$null; $small=$null; $resize=$null; $m=$null
try {
 $bmp=[System.Drawing.Bitmap]::new($b.Width,$b.Height)
 $g=[System.Drawing.Graphics]::FromImage($bmp)
 $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size)
 $scale=[Math]::Min(1.0,1600.0/[Math]::Max($b.Width,$b.Height))
 $w=[Math]::Max(1,[int][Math]::Floor($b.Width*$scale))
 $h=[Math]::Max(1,[int][Math]::Floor($b.Height*$scale))
 $small=[System.Drawing.Bitmap]::new($w,$h)
 $resize=[System.Drawing.Graphics]::FromImage($small)
 $resize.InterpolationMode=[System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
 $resize.DrawImage($bmp,0,0,$w,$h)
 $m=[System.IO.MemoryStream]::new()
 $small.Save($m,[System.Drawing.Imaging.ImageFormat]::Png)
 if($m.Length -gt 8MB){throw 'Image too large'}
 [Console]::Write([Convert]::ToBase64String($m.ToArray()))
} finally {
 if($resize){$resize.Dispose()}; if($small){$small.Dispose()}
 if($g){$g.Dispose()}; if($bmp){$bmp.Dispose()}; if($m){$m.Dispose()}
}
"#;
        let image = powershell(script, SCREEN_LIMIT, SCREEN_TIMEOUT, cancelled)?;
        validate_windows_png(&image)?;
        Ok(image)
    }
    #[cfg(target_os = "macos")]
    {
        use base64::Engine;
        let dir = tempfile::tempdir()?;
        let file = dir.path().join("screen.png");
        text_cmd("screencapture", &["-x", "-t", "png", file.to_str().context("Invalid temp path")?], cancelled)?;
        if cancelled() { bail!("Screen capture cancelled"); }
        let bytes = std::fs::read(file)?;
        if bytes.len() > 8 * 1024 * 1024 {
            bail!("Screenshot is too large");
        }
        Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
    }
    #[cfg(target_os = "linux")]
    {
        let _ = cancelled;
        bail!("Screen capture is not enabled on Linux in this candidate");
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    #[test]
    fn bounded_powershell_runner_handles_success_failure_limit_and_timeout() {
        let ok = || false;
        // A hosted Windows runner can take longer to initialize PowerShell
        // under parallel test load. This allowance is for fixtures only;
        // real clipboard/app/screenshot actions keep their bounded deadlines.
        let fixture_timeout = Duration::from_secs(60);
        assert_eq!(TEXT_TIMEOUT, Duration::from_secs(12));
        assert_eq!(SCREEN_TIMEOUT, Duration::from_secs(20));
        assert_eq!(powershell("[Console]::Write('test')", 32, fixture_timeout, &ok).unwrap(), "test");
        assert_eq!(powershell("exit 1", 32, fixture_timeout, &ok).unwrap_err().to_string(), "Desktop command failed (check OS permissions)");
        assert_eq!(powershell("[Console]::Write('x'*1024)", 32, fixture_timeout, &ok).unwrap_err().to_string(), "Desktop output too large");
        let start = Instant::now();
        assert_eq!(powershell("Start-Sleep -Seconds 120", 32, Duration::from_millis(150), &ok).unwrap_err().to_string(), "Desktop command reached its time limit");
        assert!(start.elapsed() < Duration::from_secs(30));
        assert_eq!(powershell("Start-Sleep -Seconds 120", 32, fixture_timeout, &|| true).unwrap_err().to_string(), "Desktop action cancelled before launch");
        let first_poll = std::cell::Cell::new(None::<Instant>);
        let cancelled = || match first_poll.get() {
            None => { first_poll.set(Some(Instant::now())); false }
            Some(started) => started.elapsed() >= Duration::from_millis(150),
        };
        let start = Instant::now();
        assert_eq!(powershell("Start-Sleep -Seconds 120", 32, fixture_timeout, &cancelled).unwrap_err().to_string(), "Desktop action cancelled");
        assert!(start.elapsed() < Duration::from_secs(30));
    }
    #[test]
    fn windows_png_boundary_checks() {
        use base64::Engine;
        let encode = |width: u32, height: u32| {
            let mut header = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
            header.extend(width.to_be_bytes());
            header.extend(height.to_be_bytes());
            header.resize(33, 0);
            base64::engine::general_purpose::STANDARD.encode(header)
        };
        assert!(validate_windows_png(&encode(1600, 900)).is_ok());
        assert!(validate_windows_png(&encode(1601, 900)).is_err());
        assert!(validate_windows_png(&encode(0, 900)).is_err());
        assert!(validate_windows_png("not an image").is_err());
    }
}
