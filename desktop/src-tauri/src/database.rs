use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

const MAX_SNAPSHOT_BYTES: usize = 8 * 1024 * 1024;
fn db_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    Ok(base.join("pakpost-local.sqlite3"))
}
fn open_db(app: &tauri::AppHandle) -> Result<Connection, String> {
    let conn = Connection::open(db_path(app)?).map_err(|e| e.to_string())?;
    conn.execute_batch("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS local_state (key TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);")
        .map_err(|e| e.to_string())?;
    Ok(conn)
}

// Collections v2: one row per collection and request. Environment/history
// snapshots keep their original storage contract. No Cloud data enters here.
const MAX_LOCAL_COLLECTIONS: usize = 200;
const MAX_COLLECTION_BYTES: usize = 64 * 1024 * 1024;
const MAX_ENTITY_BYTES: usize = 8 * 1024 * 1024;
const MAX_DESKTOP_REQUESTS: usize = 10_000;
const COLLECTION_SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS local_collections_v2 (
  id TEXT PRIMARY KEY NOT NULL, ordinal INTEGER NOT NULL, json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS local_requests_v2 (
  collection_id TEXT NOT NULL REFERENCES local_collections_v2(id) ON DELETE CASCADE,
  id TEXT NOT NULL, ordinal INTEGER NOT NULL, json TEXT NOT NULL,
  PRIMARY KEY(collection_id,id)
);
CREATE INDEX IF NOT EXISTS local_requests_v2_order ON local_requests_v2(collection_id,ordinal);
";

fn ensure_collection_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(COLLECTION_SCHEMA).map_err(|e| e.to_string())
}

fn load_collections(conn: &mut Connection) -> Result<Option<Value>, String> {
    ensure_collection_schema(conn)?;
    // Read marker, metadata and requests from the same consistent snapshot.
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM local_state WHERE key='collections_v2')", [], |r| r.get(0)).map_err(|e| e.to_string())?;
    if !exists {
        // Legacy snapshots remain untouched until the first successful v2 save.
        return match tx.query_row("SELECT json FROM local_state WHERE key='collections'", [], |r| r.get::<_,String>(0)) {
            Ok(json) => serde_json::from_str(&json).map(Some).map_err(|e| e.to_string()),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        };
    }
    let mut collections = Vec::new();
    let mut index = std::collections::HashMap::new();
    {
        let mut stmt = tx.prepare("SELECT id,json FROM local_collections_v2 ORDER BY ordinal,id").map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).map_err(|e| e.to_string())?;
        for row in rows {
            let (id,json) = row.map_err(|e| e.to_string())?;
            let mut value: Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
            let obj = value.as_object_mut().ok_or("Invalid stored collection")?;
            if obj.get("id").and_then(Value::as_str) != Some(id.as_str()) { return Err("Stored collection ID mismatch".into()); }
            obj.insert("requests".into(), Value::Array(Vec::new()));
            index.insert(id,collections.len());
            collections.push(value);
        }
    }
    {
        let mut stmt = tx.prepare("SELECT collection_id,id,json FROM local_requests_v2 ORDER BY collection_id,ordinal,id").map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?))).map_err(|e| e.to_string())?;
        for row in rows {
            let (collection_id,id,json) = row.map_err(|e| e.to_string())?;
            let value: Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
            if value.get("id").and_then(Value::as_str) != Some(id.as_str()) { return Err("Stored request ID mismatch".into()); }
            let position = *index.get(&collection_id).ok_or("Orphan stored request")?;
            collections[position]["requests"].as_array_mut().ok_or("Invalid stored request list")?.push(value);
        }
    }
    Ok(Some(serde_json::json!({"version":1,"collections":collections})))
}

fn entity_id(value: &Value) -> Result<&str,String> {
    value.get("id").and_then(Value::as_str).filter(|id| !id.is_empty() && id.len() <= 1024)
        .ok_or_else(|| "Invalid local entity ID".into())
}
fn entity_json(value: &Value, bytes: &mut usize) -> Result<String,String> {
    let json = serde_json::to_string(value).map_err(|e| e.to_string())?;
    *bytes = bytes.checked_add(json.len()).ok_or("Local size overflow")?;
    if json.len() > MAX_ENTITY_BYTES || *bytes > MAX_COLLECTION_BYTES { return Err("Local collections exceed storage size limit (8 MiB/entity, 64 MiB total)".into()); }
    Ok(json)
}

fn save_collections(conn: &mut Connection, snapshot: Value) -> Result<(),String> {
    let collections = snapshot.get("collections").and_then(Value::as_array).ok_or("Invalid collections snapshot")?;
    if snapshot.get("version").and_then(Value::as_u64) != Some(1) || collections.len() > MAX_LOCAL_COLLECTIONS {
        return Err("Invalid snapshot version or collection count".into());
    }
    let mut count = 0usize;
    let mut bytes = 0usize;
    let mut collection_rows = Vec::new();
    let mut request_rows = Vec::new();
    let mut collection_ids = std::collections::HashSet::new();
    // Validate before opening the write transaction. A malformed snapshot cannot
    // delete existing records, even when the incoming library is empty.
    for (ordinal, collection) in collections.iter().enumerate() {
        let id = entity_id(collection)?;
        if !collection_ids.insert(id) { return Err("Duplicate collection ID".into()); }
        let requests = collection.get("requests").and_then(Value::as_array).ok_or("Invalid requests")?;
        count = count.checked_add(requests.len()).ok_or("Local request count overflow")?;
        if count > MAX_DESKTOP_REQUESTS { return Err("Maximum 10000 local requests".into()); }
        let mut metadata = collection.as_object().ok_or("Invalid collection")?.clone();
        metadata.remove("requests");
        collection_rows.push((id,ordinal as i64,entity_json(&Value::Object(metadata),&mut bytes)?));
        let mut request_ids = std::collections::HashSet::new();
        for (position,request) in requests.iter().enumerate() {
            let request_id = entity_id(request)?;
            if !request_ids.insert(request_id) { return Err("Duplicate request ID within collection".into()); }
            request_rows.push((id,request_id,position as i64,entity_json(request,&mut bytes)?));
        }
    }
    ensure_collection_schema(conn)?;
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(|e| e.to_string())?;
    tx.execute_batch("CREATE TEMP TABLE IF NOT EXISTS seen_collections(id TEXT PRIMARY KEY); CREATE TEMP TABLE IF NOT EXISTS seen_requests(collection_id TEXT,id TEXT,PRIMARY KEY(collection_id,id)); DELETE FROM seen_collections; DELETE FROM seen_requests;").map_err(|e| e.to_string())?;
    {
        let mut seen = tx.prepare("INSERT INTO seen_collections(id) VALUES(?1)").map_err(|e| e.to_string())?;
        let mut upsert = tx.prepare("INSERT INTO local_collections_v2(id,ordinal,json) VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET ordinal=excluded.ordinal,json=excluded.json WHERE ordinal<>excluded.ordinal OR json<>excluded.json").map_err(|e| e.to_string())?;
        for (id,ordinal,json) in collection_rows {
            seen.execute(params![id]).map_err(|e| e.to_string())?;
            upsert.execute(params![id,ordinal,json]).map_err(|e| e.to_string())?;
        }
    }
    {
        let mut seen = tx.prepare("INSERT INTO seen_requests(collection_id,id) VALUES(?1,?2)").map_err(|e| e.to_string())?;
        let mut upsert = tx.prepare("INSERT INTO local_requests_v2(collection_id,id,ordinal,json) VALUES(?1,?2,?3,?4) ON CONFLICT(collection_id,id) DO UPDATE SET ordinal=excluded.ordinal,json=excluded.json WHERE ordinal<>excluded.ordinal OR json<>excluded.json").map_err(|e| e.to_string())?;
        for (collection_id,id,ordinal,json) in request_rows {
            seen.execute(params![collection_id,id]).map_err(|e| e.to_string())?;
            upsert.execute(params![collection_id,id,ordinal,json]).map_err(|e| e.to_string())?;
        }
    }
    tx.execute_batch("DELETE FROM local_requests_v2 WHERE NOT EXISTS(SELECT 1 FROM seen_requests s WHERE s.collection_id=local_requests_v2.collection_id AND s.id=local_requests_v2.id); DELETE FROM local_collections_v2 WHERE NOT EXISTS(SELECT 1 FROM seen_collections s WHERE s.id=local_collections_v2.id); INSERT OR IGNORE INTO local_state(key,json) VALUES('collections_v2','true'); DELETE FROM local_state WHERE key='collections';").map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn load_local_collections(app: tauri::AppHandle) -> Result<Option<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || load_collections(&mut open_db(&app)?)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_local_collections(app: tauri::AppHandle, snapshot: Value) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_collections(&mut open_db(&app)?, snapshot)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod collection_tests {
    use super::*;
    use serde_json::json;
    fn memory() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys=ON; CREATE TABLE local_state(key TEXT PRIMARY KEY,json TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);").unwrap();
        conn
    }
    #[test]
    fn legacy_migration_and_empty_state_are_atomic() {
        let mut conn=memory();
        let old=json!({"version":1,"collections":[{"id":"c","requests":[{"id":"r","name":"Old"}]}]});
        conn.execute("INSERT INTO local_state(key,json) VALUES('collections',?1)",params![old.to_string()]).unwrap();
        assert_eq!(load_collections(&mut conn).unwrap(),Some(old.clone()));
        let invalid=json!({"version":1,"collections":[{"id":"c","requests":[{"id":"r"},{"id":"r"}]}]});
        assert!(save_collections(&mut conn,invalid).is_err());
        assert_eq!(load_collections(&mut conn).unwrap(),Some(old.clone()));
        save_collections(&mut conn,old.clone()).unwrap();
        assert_eq!(load_collections(&mut conn).unwrap(),Some(old));
        let empty=json!({"version":1,"collections":[]});
        save_collections(&mut conn,empty.clone()).unwrap();
        assert_eq!(load_collections(&mut conn).unwrap(),Some(empty));
    }
    #[test]
    fn two_hundred_collections_roundtrip_and_reject_201_atomically() {
        let mut conn=memory();
        let mut collections:Vec<_>=(0..200).map(|i|json!({"id":format!("c{i}"),"requests":[]})).collect();
        let snapshot=json!({"version":1,"collections":collections.clone()});
        save_collections(&mut conn,snapshot.clone()).unwrap();
        assert_eq!(load_collections(&mut conn).unwrap(),Some(snapshot.clone()));
        collections.push(json!({"id":"overflow","requests":[]}));
        assert!(save_collections(&mut conn,json!({"version":1,"collections":collections})).is_err());
        assert_eq!(load_collections(&mut conn).unwrap(),Some(snapshot));
    }
    #[test]
    fn ten_thousand_rows_roundtrip_and_only_changed_payload_is_updated() {
        let mut conn=memory();
        let requests:Vec<_>=(0..10000).map(|i|json!({"id":format!("r{i}"),"name":"Request"})).collect();
        let mut snapshot=json!({"version":1,"collections":[{"id":"c","requests":requests},{"id":"d","requests":[]}]});
        save_collections(&mut conn,snapshot.clone()).unwrap();
        assert_eq!(load_collections(&mut conn).unwrap(),Some(snapshot.clone()));
        conn.execute_batch("CREATE TABLE changed(id TEXT); CREATE TRIGGER changed_request AFTER UPDATE ON local_requests_v2 BEGIN INSERT INTO changed VALUES(new.id); END;").unwrap();
        snapshot["collections"][0]["requests"][9999]["name"]=json!("Changed");
        save_collections(&mut conn,snapshot.clone()).unwrap();
        let changes:i64=conn.query_row("SELECT count(*) FROM changed",[],|r|r.get(0)).unwrap();
        assert_eq!(changes,1);
        let moved=snapshot["collections"][0]["requests"].as_array_mut().unwrap().remove(9999);
        snapshot["collections"][1]["requests"].as_array_mut().unwrap().push(moved);
        save_collections(&mut conn,snapshot.clone()).unwrap();
        assert_eq!(load_collections(&mut conn).unwrap(),Some(snapshot));
    }
}

// Desktop-only non-secret environment snapshot. Sensitive variable values are
// never written to this database; users must re-enter secrets each session.
#[tauri::command]
pub fn load_local_environments(app: tauri::AppHandle) -> Result<Option<Value>, String> {
    let conn = open_db(&app)?;
    let mut stmt = conn
        .prepare("SELECT json FROM local_state WHERE key = 'environments' LIMIT 1")
        .map_err(|e| e.to_string())?;
    match stmt.query_row([], |row| row.get::<_, String>(0)) {
        Ok(json) => serde_json::from_str(&json)
            .map(Some)
            .map_err(|e| e.to_string()),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(err) => Err(err.to_string()),
    }
}

#[tauri::command]
pub fn save_local_environments(app: tauri::AppHandle, snapshot: Value) -> Result<(), String> {
    if snapshot.get("version").and_then(Value::as_u64) != Some(1) {
        return Err("Unsupported environment schema".into());
    }
    let envs = snapshot
        .get("environments")
        .and_then(Value::as_array)
        .ok_or("Invalid environments")?;
    if envs.len() > 100 {
        return Err("Too many environments".into());
    }
    for env in envs {
        let vars = env
            .get("variables")
            .and_then(Value::as_array)
            .ok_or("Invalid variables")?;
        if vars.len() > 300 {
            return Err("Too many variables".into());
        }
        for var in vars {
            if var.get("isSecret").and_then(Value::as_bool) == Some(true)
                && var.get("value").and_then(Value::as_str).unwrap_or("") != ""
            {
                return Err("Secret environment values cannot be saved to disk".into());
            }
        }
    }
    let json = serde_json::to_string(&snapshot).map_err(|e| e.to_string())?;
    if json.len() > MAX_SNAPSHOT_BYTES {
        return Err("Environment snapshot too large".into());
    }
    let conn = open_db(&app)?;
    conn.execute("INSERT INTO local_state(key,json,updated_at) VALUES('environments',?1,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET json=excluded.json,updated_at=CURRENT_TIMESTAMP", params![json]).map_err(|e|e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn load_local_history(app: tauri::AppHandle) -> Result<Option<Value>, String> {
    let conn = open_db(&app)?;
    let mut stmt = conn
        .prepare("SELECT json FROM local_state WHERE key = 'history-local-v2' LIMIT 1")
        .map_err(|e| e.to_string())?;
    match stmt.query_row([], |row| row.get::<_, String>(0)) {
        Ok(json) => serde_json::from_str(&json)
            .map(Some)
            .map_err(|e| e.to_string()),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(err) => Err(err.to_string()),
    }
}

#[tauri::command]
pub fn save_local_history(app: tauri::AppHandle, snapshot: Value) -> Result<(), String> {
    if snapshot.get("version").and_then(Value::as_u64) != Some(2) {
        return Err("Unsupported history schema".into());
    }
    if snapshot.as_object().is_none_or(|obj| obj.len() != 2 || !obj.contains_key("entries")) {
        return Err("Invalid history snapshot fields".into());
    }
    let entries = snapshot
        .get("entries")
        .and_then(Value::as_array)
        .ok_or("Invalid history")?;
    if entries.len() > 100 {
        return Err("History limit exceeded".into());
    }
    for entry in entries {
        let obj = entry.as_object().ok_or("Invalid history entry")?;
        if obj
            .keys()
            .any(|key| !matches!(key.as_str(), "method" | "url" | "status" | "elapsed"))
            || obj.len() != 4
            || obj.get("method").and_then(Value::as_str).is_none_or(|v| !matches!(v, "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS"))
            || obj.get("url").and_then(Value::as_str).is_none_or(|v| v.len() > 16384)
            || obj.get("status").and_then(Value::as_u64).is_none_or(|v| v > 599)
            || obj.get("elapsed").and_then(Value::as_f64).is_none_or(|v| !v.is_finite() || v < 0.0)
        {
            return Err("History can only store bounded HTTP metadata".into());
        }
    }
    let json = serde_json::to_string(&snapshot).map_err(|e| e.to_string())?;
    if json.len() > 65536 {
        return Err("History snapshot too large".into());
    }
    let conn = open_db(&app)?;
    conn.execute("INSERT INTO local_state(key,json,updated_at) VALUES('history-local-v2',?1,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET json=excluded.json,updated_at=CURRENT_TIMESTAMP", params![json]).map_err(|e|e.to_string())?;
    Ok(())
}

// Protocol templates use a separate bounded library per local account/protocol.
// The legacy WebView copy is retained by the client as a recovery backup.
const MAX_PROTOCOL_LIBRARY: usize = 1024 * 1024;
fn protocol_scope(account: &str, protocol: &str) -> Result<(), String> {
    if !matches!(protocol, "graphql" | "websocket" | "grpc" | "sse") || account.is_empty() || account.len() > 128 || !account.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return Err("Invalid local protocol scope".into());
    }
    Ok(())
}
fn protocol_ref(value: &str) -> bool {
    value.strip_prefix("{{").and_then(|s| s.strip_suffix("}}"))
        .is_some_and(|s| { let s = s.trim(); !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-')) })
}
fn validate_protocol_settings(protocol: &str, mode: &str, raw: &str) -> Result<(), String> {
    let settings: Value = serde_json::from_str(raw).map_err(|_| "Invalid protocol settings")?;
    let s = settings.as_object().ok_or("Invalid protocol settings")?;
    if s.len()!=4 { return Err("Invalid protocol settings".into()); }
    for key in ["preScript", "postScript"] {
        if s.get(key).and_then(Value::as_str).map_or(true, |v| v.encode_utf16().count()>32768) { return Err("Invalid protocol script".into()); }
    }
    let rows=s.get("rows").and_then(Value::as_array).ok_or("Invalid headers")?;
    if rows.len()>64 || (protocol=="websocket" && !rows.is_empty()) { return Err("Invalid headers".into()); }
    let header_name=|v: &str| v.bytes().all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+.^_`|~-".contains(&b));
    for row in rows {
        let r=row.as_object().ok_or("Invalid header row")?;
        let key=r.get("key").and_then(Value::as_str).ok_or("Invalid header key")?;
        let value=r.get("value").and_then(Value::as_str).ok_or("Invalid header value")?;
        let reference=if let Some((scheme, tail))=value.split_once(' ') { if ["bearer","basic","token"].contains(&scheme.to_ascii_lowercase().as_str()) { tail.trim_start() } else { value } } else { value };
        if r.len()!=4 || key.len()>200 || !header_name(key) || value.encode_utf16().count()>8192 || (!value.is_empty()&&!protocol_ref(reference)) || r.get("enabled").and_then(Value::as_bool).is_none() || r.get("description").and_then(Value::as_str).map_or(true, |v| v.encode_utf16().count()>512) { return Err("Invalid header row".into()); }
    }
    let auth=s.get("auth").and_then(Value::as_object).ok_or("Invalid authorization")?;
    let kind=auth.get("authType").and_then(Value::as_str).ok_or("Invalid authorization")?;
    let location=auth.get("apiKeyIn").and_then(Value::as_str).ok_or("Invalid authorization")?;
    let name=auth.get("apiKeyName").and_then(Value::as_str).ok_or("Invalid authorization")?;
    if auth.len()!=7 || !matches!(kind,"none"|"bearer"|"basic"|"apiKey") || !matches!(location,"header"|"query") || name.len()>120 || !header_name(name) || (protocol=="websocket"&&kind!="none") || (mode=="subscription"&&kind=="apiKey"&&location=="query") { return Err("Invalid authorization".into()); }
    for key in ["bearerToken","basicUsername","basicPassword","apiKeyValue"] {
        let v=auth.get(key).and_then(Value::as_str).ok_or("Invalid credential")?;
        if v.encode_utf16().count()>8192 || (!v.is_empty()&&!protocol_ref(v)) { return Err("Literal credentials cannot be saved".into()); }
    }
    Ok(())
}
fn validate_protocol_document(protocol: &str, document: &str) -> Result<(), String> {
    if document.len() > MAX_PROTOCOL_LIBRARY { return Err("Protocol library exceeds 1 MiB".into()); }
    let value: Value = serde_json::from_str(document).map_err(|_| "Invalid protocol document")?;
    let version = value.get("version").and_then(Value::as_u64);
    if !matches!(version, Some(1) | Some(2) | Some(3) | Some(4) | Some(6)) || value.get("protocol").and_then(Value::as_str) != Some(protocol) || value.as_object().map_or(true, |o| o.len() != 4) { return Err("Invalid protocol document".into()); }
    let requests = value.get("requests").and_then(Value::as_array).ok_or("Invalid protocol requests")?;
    let collections = value.get("collections").and_then(Value::as_array).ok_or("Invalid protocol collections")?;
    if requests.len() > 200 || collections.len() > 200 { return Err("Protocol collection limit exceeded".into()); }
    let common = ["id", "name", "collection", "folder", "url"];
    let extras: &[&str] = match protocol { "graphql" => &["headers", "query", "variables", "operation", "mode", "token"], "websocket" => &["message"], "sse" => &["headers", "token"], "grpc" => &["headers", "token", "method", "protobuf"], _ => return Err("Invalid protocol".into()) };
    for record in requests {
        let obj = record.as_object().ok_or("Invalid protocol request")?;
        let has_examples = matches!(version, Some(2) | Some(3) | Some(4) | Some(6));
        let has_settings = matches!(version, Some(3) | Some(4) | Some(6));
        let has_docs = version == Some(6);
        if obj.len() != common.len() + extras.len() + (if has_examples { 1 } else { 0 }) + (if has_settings { 1 } else { 0 }) + (if has_docs { 1 } else { 0 }) || obj.iter().any(|(key,v)| if has_examples && key == "responseExamples" { !v.is_array() } else if has_settings && key == "settings" { !v.is_string() } else if has_docs && key == "documentation" { v.as_str().map_or(true, |s| s.encode_utf16().count()>16000) } else { (!common.contains(&key.as_str()) && !extras.contains(&key.as_str())) || !v.is_string() }) { return Err("Unsupported protocol request fields".into()); }
        if has_settings { validate_protocol_settings(protocol, record.get("mode").and_then(Value::as_str).unwrap_or(""), record.get("settings").and_then(Value::as_str).ok_or("Invalid protocol settings")?)?; }
        if has_examples {
            let examples = record.get("responseExamples").and_then(Value::as_array).ok_or("Invalid response examples")?;
            if examples.len() > 15 { return Err("Too many response examples".into()); }
            let mut ids = std::collections::HashSet::new(); let mut names = std::collections::HashSet::new();
            for ex in examples {
                let fields = ex.as_object().ok_or("Invalid response example")?;
                let id = ex.get("id").and_then(Value::as_str).ok_or("Invalid example id")?;
                let name = ex.get("name").and_then(Value::as_str).ok_or("Invalid example name")?;
                let label = ex.get("label").and_then(Value::as_str).ok_or("Invalid example label")?;
                let body = ex.get("body").and_then(Value::as_str).ok_or("Invalid example body")?;
                let status = ex.get("statusCode").and_then(Value::as_u64).ok_or("Invalid example status")?;
                let snapshot = ex.get("requestSnapshot");
                if let Some(value) = snapshot {
                    if !has_settings || protocol!="graphql" { return Err("Unsupported request snapshot".into()); }
                    let v=value.as_object().ok_or("Invalid request snapshot")?;
                    let url=v.get("url").and_then(Value::as_str).ok_or("Invalid snapshot URL")?;
                    let headers=v.get("headerNames").and_then(Value::as_array).ok_or("Invalid snapshot headers")?;
                    if v.len()!=3 || url.len()>8192 || !(url.starts_with("http://")||url.starts_with("https://")) || url.contains(['?','#','\\']) || url.split_once("://").is_some_and(|(_,rest)|rest.split('/').next().unwrap_or("").contains('@')) || v.get("body").and_then(Value::as_str).map_or(true,|b|b.encode_utf16().count()>64000) || headers.len()>64 || headers.iter().any(|h| h.as_str().map_or(true,|k|k.is_empty()||k.len()>200||!k.bytes().all(|b| b.is_ascii_alphanumeric()||b"!#$%&'*+.^_`|~-".contains(&b)))) {return Err("Invalid request snapshot".into());}
                }
                if fields.len()!=5+(if snapshot.is_some() {1} else {0}) || id.is_empty() || id.len()>80 || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b==b'-' || b==b'_') || !ids.insert(id) || name.is_empty() || name.trim()!=name || name.encode_utf16().count()>140 || name.chars().any(char::is_control) || !names.insert(name.to_lowercase()) || label.is_empty() || label.trim()!=label || label.encode_utf16().count()>128 || label.chars().any(char::is_control) || body.encode_utf16().count()>64000 || (status!=0 && !(100..=599).contains(&status)) {return Err("Invalid response example".into());}
            }
        }
        if let Some(token) = record.get("token").and_then(Value::as_str) { if !token.is_empty() && !protocol_ref(token) { return Err("Literal credentials cannot be saved".into()); } }
        if let Some(raw) = record.get("headers").and_then(Value::as_str) {
            let h: Value = serde_json::from_str(raw).map_err(|_| "Invalid headers")?;
            let headers = h.as_object().ok_or("Invalid headers")?;
            if headers.len() > 64 { return Err("Too many headers".into()); }
            for v in headers.values() {
                let text = v.as_str().ok_or("Invalid header")?;
                let reference = if let Some((scheme, tail)) = text.split_once(' ') { if ["bearer", "basic", "token"].contains(&scheme.to_ascii_lowercase().as_str()) { tail.trim_start() } else { text } } else { text };
                if !protocol_ref(reference) { return Err("Literal headers cannot be saved".into()); }
            }
        }
        // Do not store literal credentials in the authority or query. The JS
        // template validator also checks hierarchy, URL schemes and all fields.
        let raw = record.get("url").and_then(Value::as_str).ok_or("Invalid URL")?;
        if raw.contains('#') || raw.contains('\\') || raw.chars().any(char::is_control) { return Err("Invalid URL".into()); }
        if let Some((_, rest)) = raw.split_once("://") { if rest.split(['/', '?']).next().unwrap_or("").contains('@') { return Err("Embedded URL credentials cannot be saved".into()); } }
        if let Some((_, query)) = raw.split_once('?') { for pair in query.split('&') { if let Some((_, v)) = pair.split_once('=') { if !v.is_empty() && !protocol_ref(v) { return Err("Literal URL query values cannot be saved".into()); } } } }
    }
    for col in collections {
        let obj = col.as_object().ok_or("Invalid protocol collection")?;
        if obj.len() != (if version == Some(6) {8} else if version == Some(4) {6} else {5}) || obj.keys().any(|k| !matches!(k.as_str(), "id" | "name" | "parentCollectionId" | "sortOrder" | "folders") && !(matches!(version, Some(4) | Some(6)) && k == "variables") && !(version == Some(6) && matches!(k.as_str(), "documentation" | "folderDocumentation"))) || col.get("id").and_then(Value::as_str).is_none() || col.get("name").and_then(Value::as_str).is_none() || col.get("folders").and_then(Value::as_array).is_none() { return Err("Invalid protocol collection".into()); }
        if version == Some(6) {
            let notes = col.get("folderDocumentation").and_then(Value::as_array).ok_or("Invalid folder documentation")?;
            let paths = col.get("folders").and_then(Value::as_array).ok_or("Invalid folders")?;
            let mut seen = std::collections::HashSet::new();
            if notes.len()>200 || col.get("documentation").and_then(Value::as_str).map_or(true, |s| s.encode_utf16().count()>16000) { return Err("Invalid documentation".into()); }
            for note in notes {
                let path = note.get("path").and_then(Value::as_array).ok_or("Invalid documentation path")?;
                let serialized = serde_json::to_string(path).map_err(|_| "Invalid documentation path")?;
                if path.is_empty() || path.len()>12 || !paths.iter().any(|p| p.as_array()==Some(path)) || !seen.insert(serialized) || note.as_object().map_or(true, |o| o.len()!=2) || note.get("text").and_then(Value::as_str).map_or(true, |s| s.encode_utf16().count()>16000) { return Err("Invalid folder documentation".into()); }
            }
        }
        if matches!(version, Some(4) | Some(6)) {
            let vars = col.get("variables").and_then(Value::as_array).ok_or("Invalid collection variables")?;
            if vars.len() > 100 { return Err("Too many collection variables".into()); }
            let mut keys = std::collections::HashSet::new();
            for row in vars {
                let key = row.get("key").and_then(Value::as_str).ok_or("Invalid variable key")?;
                let val = row.get("value").and_then(Value::as_str).ok_or("Invalid variable value")?;
                let secret = row.get("isSecret").and_then(Value::as_bool).ok_or("Invalid variable secret flag")?;
                let lowered = key.to_ascii_lowercase();
                let sensitive = ["token","passwd","password","secret","authorization","credential","bearer","jwt","apikey","api_key","privatekey","private_key"].iter().any(|part| lowered.contains(*part));
                if row.as_object().map_or(true, |o| o.len()!=3) || key.is_empty() || key.len()>120 || !key.as_bytes().first().is_some_and(|b| b.is_ascii_alphabetic() || *b==b'_') || !key.bytes().all(|b| b.is_ascii_alphanumeric() || b==b'_') || !keys.insert(key.to_ascii_lowercase()) || val.encode_utf16().count()>8192 || ((secret || sensitive) && !val.is_empty()) { return Err("Invalid collection variable".into()); }
            }
        }
    }
    Ok(())
}
fn ensure_protocol_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch("CREATE TABLE IF NOT EXISTS local_protocol_libraries (account TEXT NOT NULL, protocol TEXT NOT NULL, revision INTEGER NOT NULL, document TEXT NOT NULL, PRIMARY KEY(account,protocol));").map_err(|e| e.to_string())
}
fn read_protocol_library(conn: &Connection, account: &str, protocol: &str) -> Result<Option<Value>, String> {
    protocol_scope(account, protocol)?;
    ensure_protocol_schema(conn)?;
    match conn.query_row("SELECT revision,document FROM local_protocol_libraries WHERE account=?1 AND protocol=?2", params![account,protocol], |r| Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?))) {
        Ok((revision,document)) => { validate_protocol_document(protocol,&document)?; Ok(Some(serde_json::json!({"revision":revision,"document":document}))) },
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}
fn write_protocol_library(conn: &mut Connection, account: &str, protocol: &str, revision: i64, document: &str) -> Result<Value, String> {
    protocol_scope(account, protocol)?;
    validate_protocol_document(protocol, document)?;
    if !(0..2147483647).contains(&revision) { return Err("Invalid protocol revision".into()); }
    ensure_protocol_schema(conn)?;
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(|e| e.to_string())?;
    if revision != 0 {
        let previous: Option<String> = tx.query_row("SELECT document FROM local_protocol_libraries WHERE account=?1 AND protocol=?2 AND revision=?3", params![account,protocol,revision], |row| row.get(0)).optional().map_err(|e| e.to_string())?;
        if previous.as_ref().and_then(|s| serde_json::from_str::<Value>(s).ok()).and_then(|v| v.get("version").and_then(Value::as_u64)) == Some(6) && serde_json::from_str::<Value>(document).ok().and_then(|v| v.get("version").and_then(Value::as_u64)) != Some(6) { return Err("Update PakPost before saving this library".into()); }
    }
    let changed = if revision == 0 {
        tx.execute("INSERT INTO local_protocol_libraries(account,protocol,revision,document) VALUES(?1,?2,1,?3) ON CONFLICT(account,protocol) DO NOTHING",params![account,protocol,document])
    } else {
        tx.execute("UPDATE local_protocol_libraries SET revision=revision+1,document=?3 WHERE account=?1 AND protocol=?2 AND revision=?4",params![account,protocol,document,revision])
    }.map_err(|e| e.to_string())?;
    if changed != 1 { return Err("Local protocol revision changed; reload before saving".into()); }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(serde_json::json!({"revision":revision+1,"document":document}))
}
#[tauri::command]
pub async fn load_local_protocol_library(app: tauri::AppHandle, account: String, protocol: String) -> Result<Option<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || read_protocol_library(&open_db(&app)?,&account,&protocol)).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn save_local_protocol_library(app: tauri::AppHandle, account: String, protocol: String, revision: i64, document: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || write_protocol_library(&mut open_db(&app)?,&account,&protocol,revision,&document)).await.map_err(|e| e.to_string())?
}
#[cfg(test)]
mod protocol_library_tests {
    #[test]
    fn version_six_documentation_is_bounded_and_local_secrets_stay_session_only() {
        let doc = r##"{"version":6,"protocol":"sse","requests":[],"collections":[{"id":"c1","name":"Demo","parentCollectionId":null,"sortOrder":1,"folders":[["Users"]],"variables":[{"key":"api_token","value":"","isSecret":true}],"documentation":"# Collection notes","folderDocumentation":[{"path":["Users"],"text":"# Folder notes"}]}]}"##;
        let mut db=Connection::open_in_memory().unwrap();
        assert_eq!(write_protocol_library(&mut db,"guest","sse",0,doc).unwrap()["revision"],1);
        assert_eq!(read_protocol_library(&db,"guest","sse").unwrap().unwrap()["document"],doc);
        assert!(validate_protocol_document("sse",&doc.replace("\"value\":\"\"","\"value\":\"literal-secret\"")).is_err());
        assert!(validate_protocol_document("sse",&doc.replace("# Folder notes",&"x".repeat(16001))).is_err());
        assert!(validate_protocol_document("sse",&doc.replace("\"path\":[\"Users\"]","\"path\":[\"Missing\"]")).is_err());
        let old=r#"{"version":1,"protocol":"sse","requests":[],"collections":[]}"#;
        assert!(write_protocol_library(&mut db,"guest","sse",1,old).is_err());
    }

    use super::*;
    #[test]
    fn explicit_response_examples_use_version_two_and_persist() {
        let mut db = Connection::open_in_memory().unwrap();
        let doc = r#"{"version":2,"protocol":"sse","requests":[{"id":"a","name":"Demo","collection":"Demo","folder":"","url":"https://example.test/events","headers":"{}","token":"","responseExamples":[{"id":"e","name":"Example","label":"Received event","body":"pong","statusCode":0}]}],"collections":[{"id":"c","name":"Demo","parentCollectionId":null,"sortOrder":1,"folders":[]}]}"#;
        assert_eq!(write_protocol_library(&mut db,"guest","sse",0,doc).unwrap()["revision"],1);
        assert_eq!(read_protocol_library(&db,"guest","sse").unwrap().unwrap()["document"],doc);
        assert!(validate_protocol_document("sse",&doc.replace("\"version\":2","\"version\":1")).is_err());
        assert!(validate_protocol_document("sse",&doc.replace("\"statusCode\":0","\"statusCode\":700")).is_err());
    }
    #[test]
    fn collection_defaults_v4_persist_but_secrets_are_rejected() {
        let mut db = Connection::open_in_memory().unwrap();
        let doc = r#"{"version":4,"protocol":"sse","requests":[],"collections":[{"id":"c","name":"Demo","parentCollectionId":null,"sortOrder":1,"folders":[],"variables":[{"key":"base_url","value":"https://example.test","isSecret":false},{"key":"api_token","value":"","isSecret":true}]}]}"#;
        assert_eq!(write_protocol_library(&mut db,"guest","sse",0,doc).unwrap()["revision"],1);
        assert_eq!(read_protocol_library(&db,"guest","sse").unwrap().unwrap()["document"],doc);
        assert!(validate_protocol_document("sse", &doc.replace("\"value\":\"\"", "\"value\":\"literal\"")).is_err());
        assert!(validate_protocol_document("sse", &doc.replace("\"version\":4", "\"version\":3")).is_err());
    }
    #[test]
    fn local_protocol_scope_and_revision_are_isolated() {
        let mut db = Connection::open_in_memory().unwrap();
        let doc = r#"{"version":1,"protocol":"sse","requests":[],"collections":[]}"#;
        assert!(read_protocol_library(&db,"guest","sse").unwrap().is_none());
        assert_eq!(write_protocol_library(&mut db,"guest","sse",0,doc).unwrap()["revision"],1);
        assert!(write_protocol_library(&mut db,"guest","sse",0,doc).is_err());
        assert!(read_protocol_library(&db,"other","sse").unwrap().is_none());
        assert!(read_protocol_library(&db,"guest","grpc").unwrap().is_none());
        assert!(write_protocol_library(&mut db,"guest","grpc",0,doc).is_err());
    }
}
