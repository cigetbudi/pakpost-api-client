use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderingInfo {
    engine: &'static str,
    policy: &'static str,
    can_change: bool,
}

// Graphics policy is not a measurement of GPU utilization. Never claim that
// hardware acceleration is active just because the engine accepted a policy.
#[tauri::command]
pub async fn desktop_rendering_policy(
    window: tauri::WebviewWindow,
    mode: Option<String>,
) -> Result<RenderingInfo, String> {
    if !matches!(mode.as_deref(), None | Some("auto" | "prefer" | "compatibility")) {
        return Err("Unknown rendering policy".into());
    }
    #[cfg(target_os = "linux")]
    {
        use std::sync::OnceLock;
        use webkit2gtk::{HardwareAccelerationPolicy, SettingsExt, WebViewExt};
        // One desktop workbench window. Capture the native default before the
        // first change; restarting PakPost also restores the system default.
        static INITIAL_POLICY: OnceLock<HardwareAccelerationPolicy> = OnceLock::new();
        let (tx, rx) = tokio::sync::oneshot::channel();
        window.with_webview(move |platform| {
            let result = (|| {
                let settings = WebViewExt::settings(&platform.inner())
                    .ok_or_else(|| "WebKitGTK settings unavailable".to_string())?;
                let initial = INITIAL_POLICY.get_or_init(|| settings.hardware_acceleration_policy());
                let requested = match mode.as_deref() {
                    Some("auto") => Some(initial.clone()),
                    Some("prefer") => Some(HardwareAccelerationPolicy::Always),
                    Some("compatibility") => Some(HardwareAccelerationPolicy::Never),
                    _ => None,
                };
                if let Some(policy) = requested {
                    if settings.hardware_acceleration_policy() != policy {
                        settings.set_hardware_acceleration_policy(policy);
                    }
                }
                let policy = match settings.hardware_acceleration_policy() {
                    HardwareAccelerationPolicy::Always => "Always",
                    HardwareAccelerationPolicy::Never => "Never",
                    HardwareAccelerationPolicy::OnDemand => "On demand",
                    _ => "Unknown",
                };
                Ok(RenderingInfo { engine: "WebKitGTK", policy, can_change: true })
            })();
            let _ = tx.send(result);
        }).map_err(|err| err.to_string())?;
        rx.await.map_err(|_| "WebView rendering query interrupted".to_string())?
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = window;
        if matches!(mode.as_deref(), Some("prefer" | "compatibility")) {
            return Err("Graphics policy is managed by this platform".into());
        }
        let engine = if cfg!(target_os = "windows") { "WebView2" }
            else if cfg!(target_os = "macos") { "WKWebView" } else { "System WebView" };
        Ok(RenderingInfo { engine, policy: "System managed", can_change: false })
    }
}
