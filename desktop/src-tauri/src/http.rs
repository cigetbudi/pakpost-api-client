//! Explicit desktop-only HTTP transport. No server proxy, no cookies, no redirect
//! following, no filesystem paths, and bounded response buffering.
use base64::{Engine as _, engine::general_purpose::STANDARD};
use reqwest::{
    Client, Method, Url,
    header::{ACCEPT, ACCEPT_ENCODING, CONTENT_TYPE, RANGE, USER_AGENT, HeaderMap, HeaderName, HeaderValue},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

const MAX_UPLOAD_BYTES: usize = 16 * 1024 * 1024;
const MAX_RESPONSE_BYTES: usize = 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeCommand {
    method: String,
    url: String,
    #[serde(default)]
    headers: HashMap<String, String>,
    #[serde(default)]
    body: String,
    #[serde(default)]
    body_mode: String,
    content_type: Option<String>,
    #[serde(default)]
    form_fields: Vec<FormField>,
    file_base64: Option<String>,
    enable_alpn: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FormField {
    key: String,
    value: Option<String>,
    file_name: Option<String>,
    base64: Option<String>,
    content_type: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeResponse {
    status_code: u16,
    reason_phrase: String,
    elapsed_ms: u64,
    timing: NativeTiming,
    headers: HashMap<String, String>,
    set_cookies: Vec<String>,
    prepared_transport_headers: HashMap<String, String>,
    body: String,
    truncated: bool,
    is_binary: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeTiming { headers_ms: u64, body_ms: u64, total_ms: u64 }

// Reserve before dispatch: cancellation can arrive before the HTTP future starts.
struct CancelSlot {
    sender: Option<tokio::sync::oneshot::Sender<()>>,
    receiver: Option<tokio::sync::oneshot::Receiver<()>>,
    created: Instant,
}
#[derive(Default)]
pub struct NativeCancellation(std::sync::Mutex<HashMap<String, CancelSlot>>);

#[tauri::command]
pub fn reserve_native_http(state: tauri::State<'_, NativeCancellation>, request_id: String) -> Result<(), String> {
    if request_id.len()!=36 || !request_id.bytes().all(|c| c.is_ascii_hexdigit() || c==b'-') { return Err("Invalid execution ID".into()); }
    let mut slots=state.0.lock().map_err(|_| "Cancellation state unavailable")?;
    slots.retain(|_,slot| slot.receiver.is_none() || slot.created.elapsed()<Duration::from_secs(60));
    if slots.len()>=32 || slots.contains_key(&request_id) { return Err("Too many native requests".into()); }
    let (sender,receiver)=tokio::sync::oneshot::channel();
    slots.insert(request_id,CancelSlot{sender:Some(sender),receiver:Some(receiver),created:Instant::now()});
    Ok(())
}
#[tauri::command]
pub fn cancel_native_http(state: tauri::State<'_, NativeCancellation>, request_id: String) -> Result<(), String> {
    let mut slots=state.0.lock().map_err(|_| "Cancellation state unavailable")?;
    if let Some(slot)=slots.get_mut(&request_id) { if let Some(sender)=slot.sender.take(){let _=sender.send(());} }
    Ok(())
}
#[tauri::command]
pub async fn send_cancelable_native_http(app: tauri::AppHandle, state: tauri::State<'_, NativeCancellation>, request_id: String, command: NativeCommand) -> Result<NativeResponse,String> {
    let receiver={let mut slots=state.0.lock().map_err(|_| "Cancellation state unavailable")?;
        slots.get_mut(&request_id).and_then(|slot|slot.receiver.take()).ok_or("Unknown execution ID")?};
    // The cancellation future is polled first, so a prior cancellation cannot dispatch HTTP.
    let output=match futures_util::future::select(Box::pin(receiver),Box::pin(send_native_http(app, command))).await {
        futures_util::future::Either::Left((_cancelled,_http))=>Err("Native request cancelled".into()),
        futures_util::future::Either::Right((response,_cancel))=>response,
    };
    state.0.lock().map_err(|_| "Cancellation state unavailable")?.remove(&request_id);
    output
}

fn decoded_file(encoded: &str) -> Result<Vec<u8>, String> {
    // Reject excessive uploads before allocating decoded bytes.
    if encoded.len() > (MAX_UPLOAD_BYTES * 4 / 3 + 8) {
        return Err("Upload exceeds 16 MiB native request limit".into());
    }
    let decoded = STANDARD
        .decode(encoded)
        .map_err(|_| "Invalid base64 upload".to_string())?;
    if decoded.len() > MAX_UPLOAD_BYTES {
        return Err("Upload exceeds 16 MiB native request limit".into());
    }
    Ok(decoded)
}

// Inspect the request builder, not the wire. Do not copy arbitrary headers or
// user-supplied values into the response metadata (including custom auth keys).
fn prepared_transport_headers(
    prepared: &HeaderMap,
    explicit: &HashMap<String, String>,
) -> HashMap<String, String> {
    let mut result = HashMap::new();
    for key in ["content-type", "content-length", "accept", "accept-encoding", "user-agent"] {
        if explicit.keys().any(|name| name.eq_ignore_ascii_case(key)) {
            continue;
        }
        let all = prepared.get_all(key);
        let mut values = all.iter();
        let Some(value) = values.next().and_then(|v| v.to_str().ok()) else { continue; };
        if values.next().is_some() { continue; }
        let safe = match key {
            "content-length" => value.len() <= 12 && value.parse::<u64>().is_ok(),
            "content-type" => matches!(value,
                "application/json" | "application/ld+json" | "application/hal+json" |
                "application/vnd.api+json" | "application/xml" | "text/xml" |
                "text/html" | "text/plain" | "application/x-www-form-urlencoded" |
                "application/octet-stream") || value.strip_prefix("multipart/form-data; boundary=")
                    .is_some_and(|boundary| !boundary.is_empty() && boundary.len() <= 200 &&
                        boundary.bytes().all(|c| c.is_ascii_alphanumeric() || b"_.-".contains(&c))),
            _ => !value.is_empty() && value.len() <= 256 && value.bytes().all(|c| (32..=126).contains(&c)),
        };
        if safe { result.insert(key.to_string(), value.to_string()); }
    }
    result
}

// Defaults are inserted into the real request, never the saved collection.
// Preserve explicit/script values. Range requests must not negotiate compressed bytes by default.
fn apply_native_defaults(headers: &mut HeaderMap, version: &str) -> Result<(), String> {
    if !headers.contains_key(ACCEPT) {
        headers.insert(ACCEPT, HeaderValue::from_static("*/*"));
    }
    if !headers.contains_key(ACCEPT_ENCODING) && !headers.contains_key(RANGE) {
        headers.insert(ACCEPT_ENCODING, HeaderValue::from_static("gzip, deflate, br"));
    }
    if !headers.contains_key(USER_AGENT) {
        let value = HeaderValue::from_str(&format!("PakPost/{version}"))
            .map_err(|_| "Invalid application version".to_string())?;
        headers.insert(USER_AGENT, value);
    }
    Ok(())
}

fn native_client_builder() -> reqwest::ClientBuilder {
    Client::builder()
        .gzip(true)
        .brotli(true)
        .deflate(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(25))
}

#[tauri::command]
pub async fn send_native_http(app: tauri::AppHandle, command: NativeCommand) -> Result<NativeResponse, String> {
    let url = Url::parse(&command.url).map_err(|_| "Invalid HTTP URL".to_string())?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Only HTTP(S) URLs without embedded credentials are supported".into());
    }
    if url.host_str().is_none() {
        return Err("HTTP URL is missing a hostname".into());
    }
    let method = Method::from_bytes(command.method.as_bytes())
        .map_err(|_| "Invalid HTTP method".to_string())?;
    let mut headers = HeaderMap::new();
    for (key, value) in &command.headers {
        let name = HeaderName::from_bytes(key.as_bytes())
            .map_err(|_| "Invalid HTTP header name".to_string())?;
        // Do not permit manipulation of protocol framing or a forged Host header.
        if [
            "host",
            "content-length",
            "transfer-encoding",
            "connection",
            "proxy-authorization",
        ]
        .contains(&name.as_str())
        {
            return Err(format!("Native transport does not allow header: {key}"));
        }
        let val =
            HeaderValue::from_str(value).map_err(|_| format!("Invalid HTTP header: {key}"))?;
        headers.insert(name, val);
    }
    apply_native_defaults(&mut headers, &app.package_info().version.to_string())?;
    let mut builder = native_client_builder();
    if url.scheme() == "https" && command.enable_alpn == Some(false) {
        // reqwest 0.12 http1_only alone still advertises http/1.1 in ALPN.
        // Preserve native trust roots and normal certificate/hostname checks.
        let mut roots = rustls::RootCertStore::empty();
        let native = rustls_native_certs::load_native_certs();
        roots.add_parsable_certificates(native.certs);
        let mut tls = rustls::ClientConfig::builder_with_provider(std::sync::Arc::new(rustls::crypto::ring::default_provider()))
            .with_safe_default_protocol_versions()
            .map_err(|e| format!("Native TLS initialization failed: {e}"))?
            .with_root_certificates(roots)
            .with_no_client_auth();
        tls.alpn_protocols.clear();
        builder = builder.http1_only().use_preconfigured_tls(tls);
    }
    let client = builder.build()
        .map_err(|e| format!("Native HTTP initialization failed: {e}"))?;
    let explicit_content_type = headers.contains_key(CONTENT_TYPE);
    let mut request = client.request(method.clone(), url).headers(headers);
    if method != Method::GET && method != Method::HEAD {
        match command.body_mode.as_str() {
            "urlencoded" => {
                let pairs: Vec<(&str, &str)> = command
                    .form_fields
                    .iter()
                    .filter(|f| !f.key.is_empty())
                    .map(|f| (f.key.as_str(), f.value.as_deref().unwrap_or("")))
                    .collect();
                request = request.form(&pairs);
            }
            "multipart" => {
                let mut form = reqwest::multipart::Form::new();
                let mut total = 0usize;
                for field in &command.form_fields {
                    if field.key.is_empty() {
                        continue;
                    }
                    let mut part = if let Some(b64) = &field.base64 {
                        {
                            let data = decoded_file(b64)?;
                            total = total.saturating_add(data.len());
                            reqwest::multipart::Part::bytes(data)
                        }
                    } else {
                        let value = field.value.as_deref().unwrap_or("");
                        total = total.saturating_add(value.len());
                        reqwest::multipart::Part::text(value.to_string())
                    };
                    if total > MAX_UPLOAD_BYTES {
                        return Err("Multipart request exceeds 16 MiB".into());
                    }
                    if let Some(name) = &field.file_name {
                        part = part.file_name(name.clone());
                    }
                    if let Some(mime) = &field.content_type {
                        part = part
                            .mime_str(mime)
                            .map_err(|_| "Invalid upload content type".to_string())?;
                    }
                    form = form.part(field.key.clone(), part);
                }
                request = request.multipart(form);
            }
            "binary" => {
                let bytes = decoded_file(command.file_base64.as_deref().unwrap_or(""))?;
                request = request.body(bytes);
                if !explicit_content_type {
                    if let Some(mime) = &command.content_type {
                        request = request.header(CONTENT_TYPE, mime);
                    }
                }
            }
            "raw" | "" => {
                if command.body.len() > MAX_UPLOAD_BYTES {
                    return Err("Request body exceeds 16 MiB".into());
                }
                request = request.body(command.body);
                if !explicit_content_type {
                    if let Some(mime) = &command.content_type {
                        request = request.header(CONTENT_TYPE, mime);
                    }
                }
            }
            _ => return Err("Unsupported request body mode".into()),
        }
    }
    let start = Instant::now();
    let prepared = request.build()
        .map_err(|e| format!("Native request failed: {e}"))?;
    let prepared_transport_headers = prepared_transport_headers(prepared.headers(), &command.headers);
    let mut response = client
        .execute(prepared)
        .await
        .map_err(|e| format!("Native request failed: {e}"))?;
    let headers_ms = start.elapsed().as_millis().min(u64::MAX as u128) as u64;
    let status = response.status();
    if status.is_redirection() {
        return Err("Redirect blocked. Send request to the destination URL directly.".into());
    }
    // Each Set-Cookie field is independent, including Expires dates with commas.
    let set_cookies: Vec<String> = response.headers().get_all("set-cookie").iter()
        .filter_map(|value| value.to_str().ok())
        .filter(|value| value.len() <= 4096).take(100).map(str::to_owned).collect();
    let response_headers: HashMap<String, String> = response
        .headers()
        .iter()
        .map(|(name, value)| {
            (
                name.to_string(),
                value.to_str().unwrap_or("[binary header]").to_string(),
            )
        })
        .collect();
    let mut bytes = Vec::new();
    let mut truncated = false;
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("Response read failed: {e}"))?
    {
        let remaining = MAX_RESPONSE_BYTES - bytes.len();
        if chunk.len() > remaining {
            bytes.extend_from_slice(&chunk[..remaining]);
            truncated = true;
            break;
        }
        bytes.extend_from_slice(&chunk);
        if bytes.len() == MAX_RESPONSE_BYTES {
            // A further chunk would exceed the cap; avoid buffering unbounded data.
            truncated = response
                .content_length()
                .map(|n| n > MAX_RESPONSE_BYTES as u64)
                .unwrap_or(true);
            break;
        }
    }
    let (body, is_binary) = match String::from_utf8(bytes.clone()) {
        Ok(text) => (text, false),
        Err(_) => (STANDARD.encode(&bytes), true),
    };
    let total_ms=start.elapsed().as_millis().min(u64::MAX as u128) as u64;
    Ok(NativeResponse {
        status_code: status.as_u16(),
        reason_phrase: status.canonical_reason().unwrap_or("").to_string(),
        elapsed_ms: total_ms,
        timing: NativeTiming{headers_ms,body_ms:total_ms.saturating_sub(headers_ms),total_ms},
        headers: response_headers,
        set_cookies,
        prepared_transport_headers,
        body,
        truncated,
        is_binary,
    })
}

#[cfg(test)]
mod prepared_header_tests {
    use super::*;

    #[test]
    fn only_generated_allowlisted_headers_are_reported() {
        let mut prepared = HeaderMap::new();
        prepared.insert("content-type", HeaderValue::from_static("multipart/form-data; boundary=abc-123"));
        prepared.insert("content-length", HeaderValue::from_static("42"));
        prepared.insert("authorization", HeaderValue::from_static("Bearer secret"));
        prepared.insert("user-agent", HeaderValue::from_static("custom secret"));
        let explicit = HashMap::from([("User-Agent".to_string(), "custom secret".to_string())]);
        let result = prepared_transport_headers(&prepared, &explicit);
        assert_eq!(result.get("content-length").map(String::as_str), Some("42"));
        assert_eq!(result.get("content-type").map(String::as_str), Some("multipart/form-data; boundary=abc-123"));
        assert_eq!(result.len(), 2);
        prepared.append("content-type", HeaderValue::from_static("text/plain"));
        assert!(!prepared_transport_headers(&prepared, &explicit).contains_key("content-type"));
    }

    #[tokio::test(flavor = "current_thread")]
    async fn multipart_builder_exposes_generated_boundary_without_network() {
        let client = Client::builder().build().unwrap();
        let form = reqwest::multipart::Form::new().text("sample", "hello");
        let request = client.post("http://127.0.0.1:8080/anything")
            .multipart(form).build().unwrap();
        let metadata = prepared_transport_headers(request.headers(), &HashMap::new());
        let mime = metadata.get("content-type").expect("multipart boundary");
        assert!(mime.starts_with("multipart/form-data; boundary="));
        // Some serializers know the full length before dispatch; if available,
        // it must be a positive integer. No assumption about wire framing.
        if let Some(length) = metadata.get("content-length") {
            assert!(length.parse::<u64>().unwrap() > 5);
        }
    }

    #[test]
    fn native_defaults_are_observable_and_do_not_replace_explicit_values() {
        let mut headers = HeaderMap::new();
        apply_native_defaults(&mut headers, "0.1.4").unwrap();
        assert_eq!(headers[ACCEPT], "*/*");
        assert_eq!(headers[ACCEPT_ENCODING], "gzip, deflate, br");
        assert_eq!(headers[USER_AGENT], "PakPost/0.1.4");
        assert_eq!(prepared_transport_headers(&headers, &HashMap::new()).len(), 3);
        let mut custom = HeaderMap::new();
        custom.insert(ACCEPT, HeaderValue::from_static("application/json"));
        custom.insert(USER_AGENT, HeaderValue::from_static("Custom/1"));
        custom.insert(ACCEPT_ENCODING, HeaderValue::from_static("identity"));
        apply_native_defaults(&mut custom, "0.1.4").unwrap();
        assert_eq!(custom[ACCEPT], "application/json");
        assert_eq!(custom[USER_AGENT], "Custom/1");
        assert_eq!(custom[ACCEPT_ENCODING], "identity");
        let mut range = HeaderMap::new();
        range.insert(RANGE, HeaderValue::from_static("bytes=0-9"));
        apply_native_defaults(&mut range, "0.1.4").unwrap();
        assert!(!range.contains_key(ACCEPT_ENCODING));
    }

    #[tokio::test(flavor = "current_thread")]
    async fn native_client_decodes_gzip_deflate_and_brotli_over_loopback() {
        use std::io::{Read, Write};
        use std::net::TcpListener;
        let fixtures: [(&'static str, &'static [u8]); 3] = [
            ("gzip", &[31, 139, 8, 0, 0, 0, 0, 0, 2, 255, 171, 86, 202, 207, 86, 178, 42, 41, 42, 77, 213, 81, 202, 77, 45, 46, 78, 76, 79, 85, 178, 82, 10, 72, 204, 14, 200, 47, 46, 81, 72, 206, 207, 45, 40, 2, 138, 102, 230, 231, 41, 213, 2, 0, 114, 7, 107, 103, 43, 0, 0, 0]),
            ("deflate", &[120, 156, 171, 86, 202, 207, 86, 178, 42, 41, 42, 77, 213, 81, 202, 77, 45, 46, 78, 76, 79, 85, 178, 82, 10, 72, 204, 14, 200, 47, 46, 81, 72, 206, 207, 45, 40, 2, 138, 102, 230, 231, 41, 213, 2, 0, 72, 84, 15, 120]),
            ("br", &[27, 42, 0, 248, 157, 7, 118, 236, 196, 26, 195, 96, 249, 156, 97, 168, 69, 160, 232, 246, 22, 212, 91, 233, 244, 229, 90, 216, 92, 55, 34, 201, 44, 64, 73, 18, 118, 25, 40, 23, 9, 76, 72, 223, 35, 10][..])
        ];
        for (encoding, compressed) in fixtures {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let address = listener.local_addr().unwrap();
            let server = std::thread::spawn(move || {
                let (mut socket, _) = listener.accept().unwrap();
                socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
                socket.set_write_timeout(Some(Duration::from_secs(5))).unwrap();
                let mut request = Vec::new();
                let mut chunk = [0u8; 1024];
                while !request.ends_with(b"\r\n\r\n") {
                    let n = socket.read(&mut chunk).unwrap();
                    assert!(n > 0 && request.len() < 16 * 1024);
                    request.extend_from_slice(&chunk[..n]);
                }
                let text = String::from_utf8_lossy(&request).to_ascii_lowercase();
                assert!(text.contains("accept-encoding: gzip, deflate, br"));
                assert!(text.contains("user-agent: pakpost/0.1.4"));
                write!(socket, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Encoding: {encoding}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", compressed.len()).unwrap();
                socket.write_all(compressed).unwrap();
            });
            let mut headers = HeaderMap::new();
            apply_native_defaults(&mut headers, "0.1.4").unwrap();
            let client = native_client_builder().no_proxy().build().unwrap();
            let response = client.get(format!("http://{address}/")).headers(headers).send().await.unwrap();
            assert_eq!(response.bytes().await.unwrap().as_ref(), br#"{"ok":true,"message":"PakPost compression"}"#);
            server.join().unwrap();
        }
    }
}
