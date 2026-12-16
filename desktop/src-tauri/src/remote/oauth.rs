use super::{bounded_body, client, valid_proof};
use serde::Deserialize;
use serde_json::json;
use std::{
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    sync::Arc,
    time::{Duration, Instant},
};

#[derive(Clone)]
pub(super) struct NativePending {
    listener: Arc<TcpListener>,
    port: u16,
    theme: &'static str,
}

pub(super) struct NativeStart {
    pub state: String,
    pub verifier: String,
    pub url: String,
    pub pending: NativePending,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartResponse { authorization_url: String, state: String, code_verifier: String }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExchangeResponse { desktop_token: String }

// Only static, allowlisted values may be rendered into the callback page.
fn callback_theme(theme: Option<&str>) -> &'static str {
    match theme {
        Some("light") => "light",
        Some("oled") => "oled",
        _ => "dark",
    }
}

pub(super) async fn begin(origin: &str, theme: Option<&str>) -> Result<Option<NativeStart>, String> {
    let listener = TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0))
        .map_err(|_| "Could not open the local OAuth callback listener")?;
    let port = listener.local_addr().map_err(|_| "Callback address unavailable")?.port();
    listener.set_nonblocking(true).map_err(|_| "Callback listener unavailable")?;
    let response = client()?.post(format!("{origin}/api/desktop-auth/oauth/start"))
        .json(&json!({"port": port})).send().await.map_err(|_| "Could not reach the selected server")?;
    if response.status() == reqwest::StatusCode::NOT_FOUND { return Ok(None); }
    if !response.status().is_success() { return Err(format!("OAuth start rejected (HTTP {})", response.status())); }
    let start: StartResponse = serde_json::from_slice(&bounded_body(response, 8192).await?)
        .map_err(|_| "Invalid OAuth start response")?;
    if !valid_proof(&start.state) || !valid_proof(&start.code_verifier) ||
        !valid_authorization_url(&start.authorization_url, &start.state, port) {
        return Err("Invalid OAuth start response".into());
    }
    Ok(Some(NativeStart { state: start.state, verifier: start.code_verifier, url: start.authorization_url,
        pending: NativePending { listener: Arc::new(listener), port, theme: callback_theme(theme) } }))
}

fn valid_authorization_url(raw: &str, state: &str, port: u16) -> bool {
    let Ok(url) = reqwest::Url::parse(raw) else { return false; };
    if url.scheme() != "https" || url.host_str() != Some("accounts.google.com") || url.port().is_some() ||
        !url.username().is_empty() || url.password().is_some() || url.fragment().is_some() ||
        url.path() != "/o/oauth2/v2/auth" { return false; }
    let params = url.query_pairs().collect::<Vec<_>>();
    let exactly = |key: &str, value: &str| {
        let mut values = params.iter().filter(|(k, _)| k.as_ref() == key);
        values.next().is_some_and(|(_, v)| v.as_ref() == value) && values.next().is_none()
    };
    exactly("state", state) && exactly("redirect_uri", &format!("http://127.0.0.1:{port}/oauth2redirect")) &&
        exactly("response_type", "code") && exactly("code_challenge_method", "S256") &&
        exactly("prompt", "select_account")
}

pub(super) struct Callback { pub code: String, stream: TcpStream, theme: &'static str }
impl Callback {
    pub(super) fn finish(self, success: bool) { reply(self.stream, success, self.theme); }
}

fn reply(mut stream: TcpStream, success: bool, theme: &str) {
    let (result, title, heading) = if success {
        ("success", "PakPost connected", "You're connected!")
    } else {
        ("failure", "PakPost sign-in", "Sign-in was not completed")
    };
    // Only fixed literals enter this page. Never interpolate callback parameters.
    let body = include_str!("oauth_callback.html")
        .replace("__THEME__", callback_theme(Some(theme)))
        .replace("__RESULT__", result)
        .replace("__TITLE__", title)
        .replace("__HEADING__", heading);
    let status = if success { "200 OK" } else { "400 Bad Request" };
    let _ = stream.set_write_timeout(Some(Duration::from_secs(1)));
    let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; style-src 'sha256-Cp18JHI+sQSl9AVGAbmXuCMHpt/crifpUgfnN65zs6Q='; script-src 'sha256-Ggvk6NItOuJJEucSx1bOaiPW0xIgVLmLyN5pHmpGKl4='; frame-ancestors 'none'; base-uri 'none'; form-action 'none'\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n{body}", body.len());
}

// Fixed-size HTTP parser. No request body, arbitrary path, token echo or remote bind.
fn read_request(stream: &mut TcpStream) -> Option<String> {
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_millis(500))).ok()?;
    let deadline = Instant::now() + Duration::from_secs(2);
    let mut bytes = Vec::new();
    let mut buffer = [0u8; 2048];
    while bytes.len() < 16 * 1024 && Instant::now() < deadline {
        let count = stream.read(&mut buffer).ok()?;
        if count == 0 { return None; }
        bytes.extend_from_slice(&buffer[..count]);
        if bytes.len() > 16 * 1024 { return None; }
        if let Some(end) = bytes.windows(4).position(|w| w == b"\r\n\r\n") {
            return String::from_utf8(bytes[..end].to_vec()).ok();
        }
    }
    None
}

#[derive(Debug, PartialEq, Eq)]
enum Outcome { Ignore, Cancelled, Code(String) }
fn parse_callback(request: &str, expected_state: &str, port: u16) -> Outcome {
    let mut lines = request.split("\r\n");
    let Some(first) = lines.next() else { return Outcome::Ignore; };
    let mut words = first.split_ascii_whitespace();
    if words.next() != Some("GET") { return Outcome::Ignore; }
    let Some(target) = words.next() else { return Outcome::Ignore; };
    if !target.starts_with("/oauth2redirect?") ||
        !matches!(words.next(), Some("HTTP/1.1" | "HTTP/1.0")) || words.next().is_some() {
        return Outcome::Ignore;
    }
    let expected_host = format!("127.0.0.1:{port}");
    let hosts = lines.filter_map(|line| line.split_once(':'))
        .filter(|(name, _)| name.eq_ignore_ascii_case("host")).map(|(_, value)| value.trim()).collect::<Vec<_>>();
    if hosts.len() != 1 || hosts[0] != expected_host { return Outcome::Ignore; }
    let Ok(url) = reqwest::Url::parse(&format!("http://{expected_host}{target}")) else { return Outcome::Ignore; };
    if url.path() != "/oauth2redirect" || url.fragment().is_some() { return Outcome::Ignore; }
    let params = url.query_pairs().collect::<Vec<_>>();
    let values = |key: &str| params.iter().filter(|(k, _)| k.as_ref() == key).map(|(_, v)| v.to_string()).collect::<Vec<_>>();
    let states = values("state");
    if states.len() != 1 || states[0] != expected_state { return Outcome::Ignore; }
    let errors = values("error");
    let codes = values("code");
    if errors.len() == 1 && codes.is_empty() { return Outcome::Cancelled; }
    if errors.is_empty() && codes.len() == 1 && !codes[0].is_empty() && codes[0].len() <= 4096 &&
        !codes[0].chars().any(char::is_control) { return Outcome::Code(codes[0].clone()); }
    Outcome::Ignore
}

pub(super) async fn poll(pending: &NativePending, state: &str) -> Result<Option<Callback>, String> {
    let listener = pending.listener.clone();
    let expected = state.to_owned();
    let port = pending.port;
    let theme = pending.theme;
    tauri::async_runtime::spawn_blocking(move || {
        let mut stream = match listener.accept() {
            Ok((stream, peer)) if peer.ip().is_loopback() => stream,
            Ok(_) => return Ok(None),
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => return Ok(None),
            Err(_) => return Err("OAuth callback listener failed".into()),
        };
        let outcome = read_request(&mut stream).map(|r| parse_callback(&r, &expected, port)).unwrap_or(Outcome::Ignore);
        match outcome {
            Outcome::Code(code) => Ok(Some(Callback { code, stream, theme })),
            Outcome::Ignore => { reply(stream, false, theme); Ok(None) },
            Outcome::Cancelled => { reply(stream, false, theme); Err("Google sign-in cancelled or denied".into()) },
        }
    }).await.map_err(|_| "OAuth callback task failed".to_string())?
}

pub(super) async fn exchange(origin: &str, pending: &NativePending, code: &str, verifier: &str) -> Result<String, String> {
    let response = client()?.post(format!("{origin}/api/desktop-auth/oauth/exchange"))
        .timeout(Duration::from_secs(35))
        .json(&json!({"port":pending.port,"code":code,"codeVerifier":verifier})).send().await
        .map_err(|_| "Google callback exchange unavailable")?;
    if !response.status().is_success() { return Err(format!("Google callback exchange rejected (HTTP {})", response.status())); }
    let result: ExchangeResponse = serde_json::from_slice(&bounded_body(response, 8192).await?)
        .map_err(|_| "Invalid OAuth session response")?;
    if !valid_proof(&result.desktop_token) { return Err("Invalid session token".into()); }
    Ok(result.desktop_token)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn callback_theme_is_allowlisted() {
        assert_eq!(callback_theme(Some("light")), "light");
        assert_eq!(callback_theme(Some("dark")), "dark");
        assert_eq!(callback_theme(Some("oled")), "oled");
        assert_eq!(callback_theme(None), "dark");
        assert_eq!(callback_theme(Some("<script>")), "dark");
    }
    fn request(query: &str, host: &str) -> String {
        format!("GET /oauth2redirect?{query} HTTP/1.1\r\nHost: {host}")
    }
    #[test]
    fn callback_validates_state_and_host() {
        let host = "127.0.0.1:12345";
        assert_eq!(parse_callback(&request("code=a%2Fb&state=abc", host), "abc", 12345), Outcome::Code("a/b".into()));
        for q in ["code=a&state=wrong", "code=a", "code=a&state=abc&state=abc", "code=a&code=b&state=abc", "code=a&error=denied&state=abc"] {
            assert_eq!(parse_callback(&request(q, host), "abc", 12345), Outcome::Ignore);
        }
        assert_eq!(parse_callback(&request("code=a&state=abc", "evil.example"), "abc", 12345), Outcome::Ignore);
        assert_eq!(parse_callback(&request("error=access_denied&state=abc", host), "abc", 12345), Outcome::Cancelled);
    }
    #[test]
    fn rejects_non_google_authorization_target() {
        let query = "state=abc&redirect_uri=http%3A%2F%2F127.0.0.1%3A12345%2Foauth2redirect&response_type=code&code_challenge_method=S256&prompt=select_account";
        assert!(valid_authorization_url(&format!("https://accounts.google.com/o/oauth2/v2/auth?{query}"), "abc", 12345));
        assert!(!valid_authorization_url(&format!("https://evil.example/o/oauth2/v2/auth?{query}"), "abc", 12345));
        assert!(!valid_authorization_url(&format!("https://accounts.google.com/o/oauth2/v2/auth?{query}&state=abc"), "abc", 12345));
    }
}
