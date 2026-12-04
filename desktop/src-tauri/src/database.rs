use rusqlite::{Connection, params};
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
        .prepare("SELECT json FROM local_state WHERE key = 'history' LIMIT 1")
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
    if snapshot.get("version").and_then(Value::as_u64) != Some(1) {
        return Err("Unsupported history schema".into());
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
        {
            return Err("History can only store non-sensitive metadata".into());
        }
    }
    let json = serde_json::to_string(&snapshot).map_err(|e| e.to_string())?;
    if json.len() > 65536 {
        return Err("History snapshot too large".into());
    }
    let conn = open_db(&app)?;
    conn.execute("INSERT INTO local_state(key,json,updated_at) VALUES('history',?1,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET json=excluded.json,updated_at=CURRENT_TIMESTAMP", params![json]).map_err(|e|e.to_string())?;
    Ok(())
}
