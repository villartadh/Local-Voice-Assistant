use anyhow::{bail, Context, Result};
use std::process::{Command, Output};

fn checked(mut cmd: Command) -> Result<Output> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let output = cmd.output().context("Desktop command not available")?;
    if !output.status.success() {
        bail!("Desktop command failed (check OS permissions)");
    }
    if output.stdout.len() > 12 * 1024 * 1024 {
        bail!("Desktop output too large");
    }
    Ok(output)
}
#[cfg(windows)]
fn powershell(script: &str) -> Result<String> {
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", script]);
    Ok(String::from_utf8_lossy(&checked(cmd)?.stdout).trim().into())
}
#[cfg(not(windows))]
fn text_cmd(program: &str, args: &[&str]) -> Result<String> {
    let mut cmd = Command::new(program);
    cmd.args(args);
    Ok(String::from_utf8_lossy(&checked(cmd)?.stdout).trim().into())
}
pub fn clipboard() -> Result<String> {
    #[cfg(windows)]
    let text =
        powershell("[Console]::OutputEncoding=[Text.UTF8Encoding]::new(); Get-Clipboard -Raw")?;
    #[cfg(target_os = "macos")]
    let text = text_cmd("pbpaste", &[])?;
    #[cfg(target_os = "linux")]
    let text = text_cmd("wl-paste", &["--no-newline"])
        .or_else(|_| text_cmd("xclip", &["-selection", "clipboard", "-o"]))?;
    Ok(text.chars().take(16000).collect())
}
pub fn running_apps() -> Result<String> {
    #[cfg(windows)]let text=powershell("[Console]::OutputEncoding=[Text.UTF8Encoding]::new(); Get-Process | Where-Object {$_.MainWindowHandle -ne 0} | Select-Object -ExpandProperty ProcessName | Sort-Object -Unique")?;
    #[cfg(target_os="macos")]let text=text_cmd("osascript",&["-e","tell application \"System Events\" to get name of every application process whose background only is false"])?;
    #[cfg(target_os = "linux")]
    let text = text_cmd("wmctrl", &["-l"])?;
    Ok(text.chars().take(8000).collect())
}
pub fn screenshot() -> Result<String> {
    #[cfg(windows)]
    {
        // Fixed script, never include model-provided input in commands.
        powershell("Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp=New-Object System.Drawing.Bitmap($b.Width,$b.Height); $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m=New-Object IO.MemoryStream; $bmp.Save($m,[System.Drawing.Imaging.ImageFormat]::Png); [Convert]::ToBase64String($m.ToArray()); $g.Dispose(); $bmp.Dispose(); $m.Dispose()")
    }
    #[cfg(target_os = "macos")]
    {
        use base64::Engine;
        let dir = tempfile::tempdir()?;
        let file = dir.path().join("screen.png");
        text_cmd(
            "screencapture",
            &[
                "-x",
                "-t",
                "png",
                file.to_str().context("Invalid temp path")?,
            ],
        )?;
        let bytes = std::fs::read(file)?;
        if bytes.len() > 8 * 1024 * 1024 {
            bail!("Screenshot is too large");
        }
        Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
    }
    #[cfg(target_os = "linux")]
    {
        bail!("Screen capture is not enabled on Linux in this candidate");
    }
}
