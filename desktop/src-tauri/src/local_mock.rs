//! Explicit, loopback-only static response fixtures. Not a general HTTP server.
//! No scripts, proxies, cookie handling, body logging or filesystem access.
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    io::{Read, Write},
    net::{Ipv4Addr, SocketAddrV4, TcpListener, TcpStream},
    sync::{Arc, Mutex, atomic::{AtomicBool, AtomicU64, Ordering}},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

const MAX_ROUTES: usize = 32;
const MAX_BODY: usize = 64_000;
const MAX_HEADERS: usize = 16_384;
const MAX_INPUT_BODY: usize = 1_048_576;
const IO_LIMIT: Duration = Duration::from_secs(3);
const MAX_DELAY_MS: u64 = 2_000;
const LIFETIME: Duration = Duration::from_secs(60 * 60);
const METHODS: &[&str] = &["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MockRoute {
    method: String,
    path: String,
    status_code: u16,
    content_type: String,
    body: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MockConfig {
    port: u16,
    allowed_origin: String,
    delay_ms: u64,
    routes: Vec<MockRoute>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RouteSummary { method: String, path: String, status_code: u16 }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MockStatus {
    base_url: String,
    requests: u64,
    matched: u64,
    allowed_origin: String,
    delay_ms: u64,
    routes: Vec<RouteSummary>,
}

struct Running {
    base_url: String,
    allowed_origin: String,
    delay_ms: u64,
    routes: Vec<RouteSummary>,
    stop: Arc<AtomicBool>,
    requests: Arc<AtomicU64>,
    matched: Arc<AtomicU64>,
    worker: JoinHandle<()>,
}

impl Running {
    fn status(&self) -> MockStatus {
        MockStatus {
            base_url: self.base_url.clone(), allowed_origin: self.allowed_origin.clone(),
            delay_ms: self.delay_ms, routes: self.routes.clone(),
            requests: self.requests.load(Ordering::Relaxed), matched: self.matched.load(Ordering::Relaxed),
        }
    }
    fn shutdown(self) { self.stop.store(true, Ordering::Relaxed); let _ = self.worker.join(); }
}

#[derive(Default)]
pub struct LocalMockState(Mutex<Option<Running>>);
impl Drop for LocalMockState {
    fn drop(&mut self) {
        if let Ok(slot) = self.0.get_mut() { if let Some(running) = slot.take() { running.shutdown(); } }
    }
}

fn valid_path(path: &str) -> bool {
    path.starts_with('/') && !path.starts_with("//") && path.len() <= 512
        && path.bytes().all(|b| b.is_ascii_alphanumeric() || b"/-._~%!$&'()+,;=:@".contains(&b))
}
fn valid_content_type(value: &str) -> bool {
    matches!(value, "application/json" | "application/problem+json" | "text/plain; charset=utf-8")
}
fn validate(config: &MockConfig) -> Result<(), String> {
    if config.port != 0 && config.port < 1024 { return Err("Use port 0 (automatic) or 1024–65535".into()); }
    if config.delay_ms > MAX_DELAY_MS || config.routes.is_empty() || config.routes.len() > MAX_ROUTES {
        return Err("Choose 1–32 routes and a delay of 0–2000 ms".into());
    }
    if !config.allowed_origin.is_empty() {
        let u = reqwest::Url::parse(&config.allowed_origin).map_err(|_| "Invalid CORS origin")?;
        // Only a single canonical http(s) origin, no paths, credentials, wildcards or null.
        if !matches!(u.scheme(), "http" | "https") || u.host_str().is_none()
            || !u.username().is_empty() || u.password().is_some()
            || u.origin().ascii_serialization() != config.allowed_origin
            || config.allowed_origin.len() > 512 { return Err("Use one exact HTTP(S) origin without a trailing slash".into()); }
    }
    let mut seen = std::collections::HashSet::new();
    for r in &config.routes {
        if !METHODS.contains(&r.method.as_str()) || !valid_path(&r.path)
            || !(200..=599).contains(&r.status_code) || !valid_content_type(&r.content_type)
            || r.body.len() > MAX_BODY || !seen.insert((&r.method, &r.path)) {
            return Err("Invalid or duplicate mock route (maximum 64 KB UTF-8 per body)".into());
        }
    }
    Ok(())
}

fn clean_finished(slot: &mut Option<Running>) {
    if slot.as_ref().is_some_and(|r| r.worker.is_finished()) {
        if let Some(r) = slot.take() { r.shutdown(); }
    }
}

#[tauri::command]
pub fn start_local_mock(state: tauri::State<'_, LocalMockState>, config: MockConfig) -> Result<MockStatus, String> {
    validate(&config)?;
    let mut slot = state.0.lock().map_err(|_| "Mock server state unavailable")?;
    clean_finished(&mut slot);
    if slot.is_some() { return Err("Stop the running mock server before starting another".into()); }
    let listener = TcpListener::bind(SocketAddrV4::new(Ipv4Addr::LOCALHOST, config.port))
        .map_err(|_| "Cannot bind mock server to localhost; choose another port")?;
    listener.set_nonblocking(true).map_err(|_| "Cannot initialize mock listener")?;
    let port = listener.local_addr().map_err(|_| "Cannot read mock address")?.port();
    let host = format!("127.0.0.1:{port}");
    let base_url = format!("http://{host}");
    let stop = Arc::new(AtomicBool::new(false));
    let requests = Arc::new(AtomicU64::new(0));
    let matched = Arc::new(AtomicU64::new(0));
    let route_summaries = config.routes.iter().map(|r| RouteSummary {
        method: r.method.clone(), path: r.path.clone(), status_code: r.status_code,
    }).collect();
    let allowed_origin = config.allowed_origin.clone();
    let delay_ms = config.delay_ms;
    let (s, count, hits) = (stop.clone(), requests.clone(), matched.clone());
    let worker = thread::Builder::new().name("pakpost-local-mock".into()).spawn(move || {
        let start = Instant::now();
        while !s.load(Ordering::Relaxed) && start.elapsed() < LIFETIME {
            match listener.accept() {
                Ok((mut socket, peer)) => {
                    if peer.ip().is_loopback() { serve(&mut socket, &config, &host, &s, &count, &hits); }
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => thread::sleep(Duration::from_millis(20)),
                Err(_) => break,
            }
        }
    }).map_err(|_| "Cannot start mock server")?;
    let running = Running { base_url, allowed_origin, delay_ms, routes: route_summaries, stop, requests, matched, worker };
    let status = running.status();
    *slot = Some(running);
    Ok(status)
}

#[tauri::command]
pub fn local_mock_status(state: tauri::State<'_, LocalMockState>) -> Result<Option<MockStatus>, String> {
    let mut slot = state.0.lock().map_err(|_| "Mock server state unavailable")?;
    clean_finished(&mut slot);
    Ok(slot.as_ref().map(Running::status))
}

#[tauri::command]
pub async fn stop_local_mock(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    // Join off the UI thread. Hold the state lock until listener shutdown, so a
    // concurrent Start cannot race the old port or start a second worker.
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<LocalMockState>();
        let mut slot = state.0.lock().map_err(|_| "Mock server state unavailable".to_string())?;
        if let Some(running) = slot.take() { running.shutdown(); }
        Ok::<(), String>(())
    }).await.map_err(|_| "Cannot stop mock server".to_string())?
}

struct RequestHead {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    content_length: usize,
}

fn token(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b))
}

fn parse_head(raw: &[u8]) -> Result<RequestHead, u16> {
    let text = std::str::from_utf8(raw).map_err(|_| 400u16)?;
    let mut lines = text.split("\r\n");
    let first = lines.next().ok_or(400u16)?;
    let parts: Vec<&str> = first.split(' ').collect();
    if parts.len() != 3 || parts[2] != "HTTP/1.1" || !token(parts[0]) { return Err(400); }
    if !METHODS.contains(&parts[0]) { return Err(405); }
    let path = parts[1].split('?').next().unwrap_or("");
    if !valid_path(path) || parts[1].len() > 4096 || !parts[1].bytes().all(|b| (33..=126).contains(&b)) || parts[1].contains('#') { return Err(400); }
    let mut headers = HashMap::new();
    for line in lines {
        if line.is_empty() { continue; }
        let (name, value) = line.split_once(':').ok_or(400u16)?;
        let value = value.trim_matches([' ', '\t']);
        if !token(name) || !value.bytes().all(|b| b == b'\t' || (32..=126).contains(&b)) { return Err(400); }
        let name = name.to_ascii_lowercase();
        // Retain only routing/framing/CORS metadata. Never retain credentials.
        if matches!(name.as_str(), "host" | "origin" | "content-length" | "transfer-encoding" | "expect" | "access-control-request-method" | "access-control-request-headers") {
            if headers.insert(name, value.to_string()).is_some() { return Err(400); }
        }
    }
    if headers.contains_key("transfer-encoding") { return Err(501); }
    if headers.contains_key("expect") { return Err(417); }
    let content_length = match headers.get("content-length") {
        Some(v) if !v.is_empty() && v.bytes().all(|b| b.is_ascii_digit()) => v.parse::<usize>().map_err(|_| 413u16)?,
        Some(_) => return Err(400),
        None => 0,
    };
    if content_length > MAX_INPUT_BODY { return Err(413); }
    Ok(RequestHead { method: parts[0].to_owned(), path: path.to_owned(), headers, content_length })
}

fn read_some(socket: &mut TcpStream, buffer: &mut [u8], start: Instant, stop: &AtomicBool) -> Result<usize, u16> {
    loop {
        if stop.load(Ordering::Relaxed) || start.elapsed() >= IO_LIMIT { return Err(408); }
        match socket.read(buffer) {
            Ok(0) => return Err(400),
            Ok(n) => return Ok(n),
            Err(e) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut | std::io::ErrorKind::Interrupted) => continue,
            Err(_) => return Err(400),
        }
    }
}

fn respond(socket: &mut TcpStream, status: u16, mime: &str, body: &str, head: bool, cors: Option<&str>, preflight: Option<(&str, &str)>) {
    let reason = reqwest::StatusCode::from_u16(status).ok().and_then(|s| s.canonical_reason()).unwrap_or("Mock Response");
    let no_body = matches!(status, 204 | 205 | 304);
    let content_length = if no_body { 0 } else { body.len() };
    let mut response = format!("HTTP/1.1 {status} {reason}\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Type: {mime}\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox\r\nCross-Origin-Resource-Policy: same-origin\r\nReferrer-Policy: no-referrer\r\nVary: Origin\r\n");
    if !matches!(status, 204 | 304) { response.push_str(&format!("Content-Length: {content_length}\r\n")); }
    if let Some(origin) = cors { response.push_str(&format!("Access-Control-Allow-Origin: {origin}\r\n")); }
    if let Some((method, headers)) = preflight {
        response.push_str(&format!("Access-Control-Allow-Methods: {method}\r\nAccess-Control-Allow-Headers: {headers}\r\n"));
    }
    response.push_str("\r\n");
    if socket.write_all(response.as_bytes()).is_ok() && !head && !no_body { let _ = socket.write_all(body.as_bytes()); }
    let _ = socket.flush();
}

fn serve(socket: &mut TcpStream, config: &MockConfig, host: &str, stop: &AtomicBool, requests: &AtomicU64, matched: &AtomicU64) {
    if socket.set_nonblocking(false).is_err() || socket.set_read_timeout(Some(Duration::from_millis(150))).is_err() || socket.set_write_timeout(Some(Duration::from_secs(1))).is_err() { return; }
    let start = Instant::now();
    let mut raw = Vec::new();
    let mut buffer = [0u8; 2048];
    let result = (|| -> Result<_, u16> {
        let end = loop {
            if let Some(i) = raw.windows(4).position(|w| w == b"\r\n\r\n") { break i; }
            if raw.len() >= MAX_HEADERS { return Err(431); }
            let n = read_some(socket, &mut buffer, start, stop)?;
            raw.extend_from_slice(&buffer[..n]);
        };
        if end > MAX_HEADERS { return Err(431); }
        let request = parse_head(&raw[..end])?;
        if request.headers.get("host").map(String::as_str) != Some(host) { return Err(403); }
        let own_origin = format!("http://{host}");
        if let Some(origin) = request.headers.get("origin") {
            if origin != &own_origin && (config.allowed_origin.is_empty() || origin != &config.allowed_origin) { return Err(403); }
        }
        // Consume bounded request bytes without using, storing or logging them.
        // Reject pipelining/extra bytes rather than reinterpret them as requests.
        let mut remaining = request.content_length.checked_sub(raw.len() - end - 4).ok_or(400u16)?;
        raw.clear();
        while remaining > 0 {
            let length = remaining.min(buffer.len());
            remaining -= read_some(socket, &mut buffer[..length], start, stop)?;
        }
        Ok(request)
    })();
    if stop.load(Ordering::Relaxed) { return; }
    let r = match result {
        Ok(r) => r,
        Err(status) => { respond(socket, status, "text/plain; charset=utf-8", "Mock request rejected", false, None, None); return; }
    };
    requests.fetch_add(1, Ordering::Relaxed);
    let cors = r.headers.get("origin").filter(|o| !config.allowed_origin.is_empty() && *o == &config.allowed_origin).map(String::as_str);
    if r.method == "OPTIONS" && r.headers.contains_key("access-control-request-method") {
        let method = r.headers.get("access-control-request-method").map(String::as_str).unwrap_or("");
        let requested_headers = r.headers.get("access-control-request-headers").map(String::as_str).unwrap_or("");
        if cors.is_some() && config.routes.iter().any(|route| route.method == method && route.path == r.path)
            && requested_headers.len() <= 512 && (requested_headers.is_empty() || requested_headers.split(',').all(|h| token(h.trim()))) {
            respond(socket, 204, "text/plain; charset=utf-8", "", false, cors, Some((method, requested_headers)));
        } else { respond(socket, 403, "text/plain; charset=utf-8", "Mock preflight rejected", false, None, None); }
        return;
    }
    let Some(route) = config.routes.iter().find(|route| route.method == r.method && route.path == r.path) else {
        respond(socket, 404, "application/json", r#"{"error":"No matching mock route"}"#, r.method == "HEAD", cors, None); return;
    };
    matched.fetch_add(1, Ordering::Relaxed);
    let delay = Instant::now();
    while delay.elapsed() < Duration::from_millis(config.delay_ms) {
        if stop.load(Ordering::Relaxed) { return; }
        thread::sleep(Duration::from_millis(10));
    }
    if !stop.load(Ordering::Relaxed) { respond(socket, route.status_code, &route.content_type, &route.body, r.method == "HEAD", cors, None); }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn config() -> MockConfig { MockConfig { port: 0, allowed_origin: "http://localhost:3000".into(), delay_ms: 0,
        routes: vec![MockRoute { method: "POST".into(), path: "/api/test".into(), status_code: 201, content_type: "application/json".into(), body: "{\"ok\":true}".into() }] } }
    #[test]
    fn validation_rejects_duplicate_routes_and_unsafe_config() {
        let mut c = config(); assert!(validate(&c).is_ok());
        c.routes.push(c.routes[0].clone()); assert!(validate(&c).is_err()); c.routes.pop();
        c.allowed_origin = "*".into(); assert!(validate(&c).is_err()); c.allowed_origin.clear();
        c.routes[0].content_type = "text/html".into(); assert!(validate(&c).is_err());
        c.routes[0].content_type = "application/json".into(); c.routes[0].path = "/{{id}}".into(); assert!(validate(&c).is_err());
    }
    #[test]
    fn rejects_ambiguous_framing_and_absolute_targets() {
        for raw in ["POST /api/test HTTP/1.1\r\nContent-Length: 1\r\nContent-Length: 2", "POST /api/test HTTP/1.1\r\nTransfer-Encoding: chunked", "GET http://evil.test/ HTTP/1.1", "GET / HTTP/1.1\r\nHost: a\r\nHost: b"] {
            assert!(parse_head(raw.as_bytes()).is_err());
        }
        let r = parse_head(b"POST /api/test?x=1 HTTP/1.1\r\nHost: 127.0.0.1:9999\r\nAuthorization: secret\r\nContent-Length: 2").unwrap();
        assert_eq!(r.path, "/api/test"); assert_eq!(r.content_length, 2); assert!(!r.headers.contains_key("authorization"));
    }
    fn roundtrip(request: impl FnOnce(String) -> String) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let host = listener.local_addr().unwrap().to_string();
        let address = host.clone();
        let worker = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            serve(&mut stream, &config(), &host, &AtomicBool::new(false), &AtomicU64::new(0), &AtomicU64::new(0));
        });
        let mut client = TcpStream::connect(&address).unwrap();
        client.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        client.write_all(request(address).as_bytes()).unwrap();
        let mut text = String::new(); client.read_to_string(&mut text).unwrap(); worker.join().unwrap(); text
    }
    #[test]
    fn serves_exact_method_path_and_explicit_cors() {
        let result = roundtrip(|host| format!("POST /api/test?foo=bar HTTP/1.1\r\nHost: {host}\r\nOrigin: http://localhost:3000\r\nContent-Length: 2\r\n\r\n{{}}"));
        assert!(result.starts_with("HTTP/1.1 201")); assert!(result.contains("Access-Control-Allow-Origin: http://localhost:3000")); assert!(result.ends_with("{\"ok\":true}"));
        assert!(roundtrip(|host| format!("GET /api/test HTTP/1.1\r\nHost: {host}\r\n\r\n")).starts_with("HTTP/1.1 404"));
    }
    #[test]
    fn rejects_untrusted_host_and_origin() {
        assert!(roundtrip(|_| "GET / HTTP/1.1\r\nHost: evil.test\r\n\r\n".into()).starts_with("HTTP/1.1 403"));
        assert!(roundtrip(|host| format!("GET / HTTP/1.1\r\nHost: {host}\r\nOrigin: https://evil.test\r\n\r\n")).starts_with("HTTP/1.1 403"));
    }
    #[test]
    fn preflight_allows_only_configured_route_and_origin() {
        let result = roundtrip(|host| format!("OPTIONS /api/test HTTP/1.1\r\nHost: {host}\r\nOrigin: http://localhost:3000\r\nAccess-Control-Request-Method: POST\r\nAccess-Control-Request-Headers: content-type, x-api-key\r\n\r\n"));
        assert!(result.starts_with("HTTP/1.1 204")); assert!(result.contains("Access-Control-Allow-Headers: content-type, x-api-key")); assert!(!result.contains("Access-Control-Allow-Credentials"));
    }
}
