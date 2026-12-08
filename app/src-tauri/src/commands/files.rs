#![allow(unused_imports)]
use crate::commands::peers::FileCreateResult;
use base64::Engine;
use rusqlite::OptionalExtension;
use crate::tls_cert;
use crate::discovery::{self, DiscoveryHub, PeerBeacon};
use crate::db;
use crate::runtime;
use crate::state::AppState;
use crate::util;
use crate::peer_http::{self, SharedDb};
use crate::bundle;
use crate::folder_stream;
use parking_lot::Mutex;
use rusqlite::Connection;
use serde::Serialize;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;

use crate::util::*;
use crate::runtime::outbox::{kick_flush, kick_flush_for_peer, flush_outbox};
use crate::runtime::group_events::{enqueue_group_event, enqueue_group_event_extra};
use crate::runtime::bootstrap::{start_runtime_inner, show_main_window};

#[tauri::command]
pub fn abort_outgoing_file(state: State<AppState>, file_id: String) -> Result<(), String> {
    let conn = state.db.lock();
    let profile = with_local_avatar(&conn, db::get_profile(&conn)?.ok_or("no profile")?);
    let me = profile["id"].as_str().unwrap_or("");
    let file = db::get_file(&conn, &file_id)?.ok_or("file missing")?;
    if file["uploader_id"].as_str() != Some(me) {
        return Err("Only the uploader can abort this file".into());
    }
    db::delete_file_record(&conn, &file_id)
}

#[tauri::command]
pub fn create_outgoing_file(
    app: AppHandle,
    state: State<AppState>,
    conversation_id: String,
    enc_filename: String,
    filename_nonce: String,
    size_bytes: i64,
    chunk_count: i64,
    wrapped_keys: Value,
    original_path: Option<String>,
    content_sha256: Option<String>,
    file_crypto_v: Option<i64>,
) -> Result<FileCreateResult, String> {
    let profile = {
        let conn = state.db.lock();
        with_local_avatar(&conn, db::get_profile(&conn)?.ok_or("no profile")?)
    };
    if size_bytes <= 0 || size_bytes > MAX_FILE_BYTES {
        return Err(format!(
            "file too large (max {})",
            format_bytes(MAX_FILE_BYTES as u64)
        ));
    }
    if chunk_count <= 0 || chunk_count > MAX_CHUNKS {
        return Err(format!("chunk_count must be 1..{MAX_CHUNKS}"));
    }
    // 1–2 = legacy AES-GCM chunks; 3+ = plaintext staging (corp LAN / TLS only).
    let crypto_v = file_crypto_v
        .unwrap_or(crate::util::FILE_CRYPTO_PLAIN)
        .clamp(1, crate::util::FILE_CRYPTO_PLAIN);
    let file_id = uuid::Uuid::new_v4().to_string();
    let staging = resolve_staging_dir(&app, &file_id)?;
    std::fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    let meta = json!({
        "id": file_id,
        "conversation_id": conversation_id,
        "uploader_id": profile["id"],
        "enc_filename": enc_filename,
        "filename_nonce": filename_nonce,
        "size_bytes": size_bytes,
        "chunk_count": chunk_count,
        "wrapped_keys": wrapped_keys,
        "staging_dir": staging.display().to_string(),
        "local_path": original_path,
        "created_at": now(),
        "content_sha256": content_sha256,
        "file_crypto_v": crypto_v,
    });
    {
        let conn = state.db.lock();
        db::insert_file(&conn, &meta)?;
    }
    Ok(FileCreateResult {
        file_id,
        staging_dir: staging.display().to_string(),
    })
}

#[tauri::command]
pub fn set_file_content_hash(
    state: State<AppState>,
    file_id: String,
    content_sha256: String,
) -> Result<(), String> {
    let conn = state.db.lock();
    db::set_file_content_hash(&conn, &file_id, &content_sha256)
}

#[tauri::command]
pub fn write_file_chunk(
    app: AppHandle,
    state: State<AppState>,
    file_id: String,
    index: u32,
    data_b64: String,
    nonce: String,
) -> Result<(), String> {
    let data = base64::engine::general_purpose::STANDARD
        .decode(&data_b64)
        .map_err(|e| e.to_string())?;
    if data.len() > MAX_CHUNK_BYTES {
        return Err(format!(
            "chunk exceeds {}",
            format_bytes(MAX_CHUNK_BYTES as u64)
        ));
    }
    {
        let conn = state.db.lock();
        let profile = with_local_avatar(&conn, db::get_profile(&conn)?.ok_or("no profile")?);
        let me = profile["id"].as_str().unwrap_or("");
        let file = db::get_file(&conn, &file_id)?.ok_or("file missing")?;
        if file["uploader_id"].as_str() != Some(me) {
            return Err("only uploader may write staging chunks".into());
        }
    }
    let dir = resolve_staging_dir(&app, &file_id)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(format!("{index}.chunk")), data).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(format!("{index}.nonce")), nonce).map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Serialize)]
pub struct StageOutgoingResult {
    pub content_sha256: String,
    pub bytes_written: u64,
    pub chunk_count: u32,
}

/// Native path staging: read → plaintext chunks in staging dir (no AES).
/// `content_key_b64` is ignored (kept for IPC compatibility with older frontends).
/// Runs on a blocking pool so disk work cannot freeze the WebView.
#[tauri::command]
pub async fn stage_outgoing_from_path(
    app: AppHandle,
    state: State<'_, AppState>,
    file_id: String,
    path: String,
    content_key_b64: String,
) -> Result<StageOutgoingResult, String> {
    let _ = content_key_b64;

    let src = PathBuf::from(&path);
    if !src.is_file() {
        return Err("source file missing or not a regular file".into());
    }
    let meta = std::fs::metadata(&src).map_err(explain_io)?;
    let size = meta.len();
    if size == 0 || size > MAX_FILE_BYTES as u64 {
        return Err(format!(
            "file too large (max {})",
            format_bytes(MAX_FILE_BYTES as u64)
        ));
    }
    let expected_chunks = ((size + PLAIN_CHUNK_BYTES as u64 - 1) / PLAIN_CHUNK_BYTES as u64) as u32;
    if expected_chunks == 0 || expected_chunks as i64 > MAX_CHUNKS {
        return Err(format!("chunk_count must be 1..{MAX_CHUNKS}"));
    }

    {
        let conn = state.db.lock();
        let profile = with_local_avatar(&conn, db::get_profile(&conn)?.ok_or("no profile")?);
        let me = profile["id"].as_str().unwrap_or("");
        let file = db::get_file(&conn, &file_id)?.ok_or("file missing")?;
        if file["uploader_id"].as_str() != Some(me) {
            return Err("only uploader may stage outgoing file".into());
        }
        let declared = file["chunk_count"].as_i64().unwrap_or(0) as u32;
        if declared != expected_chunks {
            return Err(format!(
                "chunk_count mismatch (meta {declared}, path implies {expected_chunks})"
            ));
        }
    }

    let dir = resolve_staging_dir(&app, &file_id)?;
    std::fs::create_dir_all(&dir).map_err(explain_io)?;

    let db = state.db.clone();
    let app_progress = app.clone();
    let file_id_bg = file_id.clone();
    let path_bg = path.clone();

    let stage_result = tokio::task::spawn_blocking(move || {
        use sha2::{Digest, Sha256};
        use std::io::Read;
        use std::time::Instant;

        let (cancel_flag, pause_flag) = peer_http::register_stage_controls(&file_id_bg);
        let result = (|| {
            let mut file = std::fs::File::open(&src).map_err(explain_io)?;
            let mut hasher = Sha256::new();
            let mut buf = vec![0u8; PLAIN_CHUNK_BYTES];
            let mut index: u32 = 0;
            let mut bytes_written: u64 = 0;
            let mut last_emit = Instant::now();

            loop {
                // Cooperative pause — worker parks; WebView stays responsive.
                while pause_flag.load(std::sync::atomic::Ordering::SeqCst) {
                    if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
                        return Err("aborted".into());
                    }
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
                    return Err("aborted".into());
                }

                let mut filled = 0usize;
                while filled < PLAIN_CHUNK_BYTES {
                    let n = file.read(&mut buf[filled..]).map_err(explain_io)?;
                    if n == 0 {
                        break;
                    }
                    filled += n;
                }
                if filled == 0 {
                    break;
                }
                let plain = &buf[..filled];
                hasher.update(plain);
                if plain.len() > MAX_CHUNK_BYTES {
                    return Err(format!(
                        "chunk exceeds {}",
                        format_bytes(MAX_CHUNK_BYTES as u64)
                    ));
                }
                // Plaintext staging — avoids AV "unauthorized encryption" heuristics.
                std::fs::write(dir.join(format!("{index}.chunk")), plain).map_err(explain_io)?;
                std::fs::write(dir.join(format!("{index}.nonce")), b"plain").map_err(explain_io)?;
                bytes_written += filled as u64;
                index += 1;
                // Throttle UI events (~4 Hz) so large files don't flood the WebView.
                let last_chunk = filled < PLAIN_CHUNK_BYTES || index == expected_chunks;
                if last_chunk
                    || index == 1
                    || last_emit.elapsed() >= std::time::Duration::from_millis(250)
                {
                    last_emit = Instant::now();
                    let _ = app_progress.emit(
                        "file-stage-progress",
                        json!({
                            "file_id": file_id_bg,
                            "done": index,
                            "total": expected_chunks,
                            "bytes_done": bytes_written,
                        }),
                    );
                }
                if filled < PLAIN_CHUNK_BYTES {
                    break;
                }
            }

            if index == 0 {
                return Err("empty file after read".into());
            }
            if index != expected_chunks {
                return Err(format!(
                    "staged {index} chunks but expected {expected_chunks}"
                ));
            }

            let digest = hex::encode(hasher.finalize());
            {
                let conn = db.lock();
                db::set_file_content_hash(&conn, &file_id_bg, &digest)?;
                db::set_file_local_path(&conn, &file_id_bg, &path_bg)?;
            }

            Ok(StageOutgoingResult {
                content_sha256: digest,
                bytes_written,
                chunk_count: index,
            })
        })();
        peer_http::clear_stage_controls(&file_id_bg);
        result
    })
    .await
    .map_err(|e| e.to_string())?;

    stage_result
}

#[tauri::command]
pub async fn scan_folder_meta(app: AppHandle, path: String) -> Result<folder_stream::FolderMeta, String> {
    tokio::task::spawn_blocking(move || folder_stream::scan_folder_meta(Some(&app), &path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn stage_outgoing_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    file_id: String,
    folder_path: String,
    content_key_b64: String,
    total_files: Option<u64>,
    total_bytes: Option<u64>,
) -> Result<StageOutgoingResult, String> {
    // Key unused for plaintext folder staging (file_crypto_v >= 3).
    let _ = content_key_b64;
    let key_arr = [0u8; 32];

    let src = PathBuf::from(&folder_path);
    if !src.is_dir() {
        return Err("source folder missing or not a directory".into());
    }

    let expected_chunks = {
        let conn = state.db.lock();
        let profile = with_local_avatar(&conn, db::get_profile(&conn)?.ok_or("no profile")?);
        let me = profile["id"].as_str().unwrap_or("");
        let file = db::get_file(&conn, &file_id)?.ok_or("file missing")?;
        if file["uploader_id"].as_str() != Some(me) {
            return Err("only uploader may stage outgoing folder".into());
        }
        file["chunk_count"].as_i64().unwrap_or(0).max(1) as u32
    };

    let dir = resolve_staging_dir(&app, &file_id)?;
    std::fs::create_dir_all(&dir).map_err(explain_io)?;

    let db = state.db.clone();
    let app_progress = app.clone();
    let file_id_bg = file_id.clone();
    let path_bg = folder_path.clone();
    let total_files_hint = total_files.unwrap_or(0);
    let total_bytes_hint = total_bytes.unwrap_or(0);

    let stage_result = tokio::task::spawn_blocking(move || {
        let (cancel_flag, pause_flag) = peer_http::register_stage_controls(&file_id_bg);
        let result = folder_stream::stage_folder_raw(
            Some(&app_progress),
            &file_id_bg,
            &path_bg,
            &dir,
            key_arr,
            expected_chunks,
            total_files_hint,
            total_bytes_hint,
            cancel_flag,
            pause_flag,
        );
        peer_http::clear_stage_controls(&file_id_bg);

        let (digest, bytes_written, chunk_count) = result?;
        {
            let conn = db.lock();
            db::update_file_size_and_chunks(
                &conn,
                &file_id_bg,
                bytes_written as i64,
                chunk_count as i64,
                &digest,
            )?;
            db::set_file_local_path(&conn, &file_id_bg, &path_bg)?;
        }

        Ok(StageOutgoingResult {
            content_sha256: digest,
            bytes_written,
            chunk_count,
        })
    })
    .await
    .map_err(|e| e.to_string())?;

    stage_result
}

#[tauri::command]
pub fn request_stage_cancel(file_id: String) -> Result<(), String> {
    peer_http::request_stage_cancel(&file_id);
    Ok(())
}

#[tauri::command]
pub fn request_stage_pause(file_id: String) -> Result<(), String> {
    peer_http::request_stage_pause(&file_id);
    Ok(())
}

#[tauri::command]
pub fn clear_stage_pause(file_id: String) -> Result<(), String> {
    peer_http::clear_stage_pause(&file_id);
    Ok(())
}

#[tauri::command]
pub fn send_file_notice(
    state: State<AppState>,
    conversation_id: String,
    file_id: String,
    recipient_ids: Vec<String>,
) -> Result<Value, String> {
    let profile = {
        let conn = state.db.lock();
        with_local_avatar(&conn, db::get_profile(&conn)?.ok_or("no profile")?)
    };
    let file = {
        let conn = state.db.lock();
        db::get_file(&conn, &file_id)?.ok_or("file missing")?
    };
    let mut outbound_file = file.clone();
    outbound_file["staging_dir"] = Value::Null;
    outbound_file["local_path"] = Value::Null;
    let created = now();
    let msg = json!({
        "id": uuid::Uuid::new_v4().to_string(),
        "conversation_id": conversation_id,
        "sender_id": profile["id"],
        "kind": "file_notice",
        "ciphertext": "",
        "nonce": "",
        "wrapped_keys": {},
        "signature": "",
        "file_id": file_id,
        "created_at": created,
        "sort_at": created,
        "delivered": false,
    });
    {
        let conn = state.db.lock();
        db::insert_message(&conn, &msg)?;
        let from_peer = json!({
            "user_id": profile["id"],
            "display_name": profile["display_name"],
            "x25519_public": profile["x25519_public"],
            "ed25519_public": profile["ed25519_public"],
            "last_port": profile["listen_port"],
            "tls_fingerprint": state.fingerprint.lock().clone(),
            "last_ip": discovery::lan_ip(),
        });
        for rid in recipient_ids {
            if rid == profile["id"].as_str().unwrap_or("") {
                continue;
            }
            let oid = format!("{}:{}", msg["id"].as_str().unwrap_or(""), rid);
            let payload = json!({
                "message": msg,
                "file": outbound_file,
                "from_peer": from_peer,
            });
            db::enqueue_outbox(&conn, &oid, &rid, &conversation_id, &payload.to_string())?;
        }
        // sender has local copy — ack self
        let _ = db::ack_file(&conn, &file_id, profile["id"].as_str().unwrap_or(""));
    }
    let db = state.db.clone();
    tauri::async_runtime::spawn(async move {
        flush_outbox(&db).await;
    });
    Ok(msg)
}

#[tauri::command]
pub async fn fetch_file_chunk(
    state: State<'_, AppState>,
    file_id: String,
    index: u32,
    uploader_id: String,
) -> Result<Value, String> {
    let batch = fetch_file_chunks(state, file_id, index, 1, uploader_id).await?;
    batch
        .into_iter()
        .next()
        .ok_or_else(|| "missing chunk".to_string())
}

fn peer_endpoint_from_db(
    state: &AppState,
    uploader_id: &str,
) -> Result<(String, u16, Option<String>), String> {
    let conn = state.db.lock();
    let peer = db::get_peer(&conn, uploader_id)?.ok_or("uploader offline/unknown")?;
    let ip = peer["last_ip"]
        .as_str()
        .filter(|s| discovery::is_usable_lan_ip(s))
        .ok_or("no ip")?
        .to_string();
    let port = peer["last_port"]
        .as_u64()
        .or_else(|| peer["last_port"].as_i64().map(|p| p as u64))
        .ok_or("no port")? as u16;
    let fp = peer["tls_fingerprint"].as_str().map(|s| s.to_string());
    Ok((ip, port, fp))
}

fn is_reachability_error(err: &str) -> bool {
    let s = err.to_ascii_lowercase();
    s.contains("timeout")
        || s.contains("connect")
        || s.contains("refused")
        || s.contains("reset")
        || s.contains("unreachable")
        || s.contains("resolve")
        || s.contains("broken pipe")
        || s.contains("network")
        || s.contains("no route")
        || s.contains("os error 10060")
        || s.contains("os error 10061")
        || s.contains("os error 110")
        || s.contains("os error 111")
        || s.contains("tls")
}

/// Who-scan + hub refresh so we pick up the sender again after lock/Wi‑Fi blips.
async fn refresh_uploader_reachability(state: &AppState, uploader_id: &str) {
    let self_id = {
        let conn = state.db.lock();
        db::get_profile(&conn)
            .ok()
            .flatten()
            .and_then(|p| p["id"].as_str().map(|s| s.to_string()))
            .unwrap_or_default()
    };
    let scanned = discovery::scan(41234, &self_id).await.unwrap_or_default();
    for p in scanned {
        state.discovery.upsert(p.clone()).await;
        if p.user_id == uploader_id && discovery::is_usable_lan_ip(&p.ip) {
            let conn = state.db.lock();
            let _ = db::upsert_peer_with_team(
                &conn,
                &p.user_id,
                &p.display_name,
                &p.x25519_public,
                &p.ed25519_public,
                Some(&p.ip),
                Some(p.port as i64),
                Some(&p.fingerprint),
                true,
                Some(p.team.as_str()),
            );
        }
    }
    if let Some(p) = state.discovery.fresh_peers().await.get(uploader_id).cloned() {
        if discovery::is_usable_lan_ip(&p.ip) {
            let conn = state.db.lock();
            let _ = db::upsert_peer_with_team(
                &conn,
                &p.user_id,
                &p.display_name,
                &p.x25519_public,
                &p.ed25519_public,
                Some(&p.ip),
                Some(p.port as i64),
                Some(&p.fingerprint),
                true,
                Some(p.team.as_str()),
            );
        }
    }
}

/// IPMsg-style binary stream download: decrypt on the wire path, append to receive temp.
/// Falls back is handled by the frontend when this errors (old peers).
#[tauri::command]
pub async fn download_file_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    file_id: String,
    uploader_id: String,
    content_key_b64: String,
    from_index: u32,
    folder_name: Option<String>,
) -> Result<Value, String> {
    let (temp_path, total_chunks, crypto_v, expected) = {
        let conn = state.db.lock();
        let prog = db::get_receive_progress(&conn, &file_id)?.ok_or("receive not started")?;
        let expected = prog.0;
        let temp = prog.1.ok_or("missing temp path")?;
        let meta = db::get_file(&conn, &file_id)?.ok_or("file missing")?;
        let total = meta["chunk_count"].as_i64().unwrap_or(0).max(0) as u32;
        let crypto_v = meta["file_crypto_v"].as_i64().unwrap_or(1);
        (PathBuf::from(temp), total, crypto_v, expected)
    };
    let content_key = if crypto_v >= crate::util::FILE_CRYPTO_PLAIN {
        let _ = &content_key_b64;
        vec![0u8; 32]
    } else {
        let key = base64::engine::general_purpose::STANDARD
            .decode(content_key_b64.trim())
            .map_err(|e| e.to_string())?;
        if key.len() != 32 {
            return Err("invalid content key".into());
        }
        key
    };
    if folder_name.is_none() && from_index as i64 != expected {
        return Err(format!("expected chunk {expected}, got {from_index}"));
    }
    let db = state.db.clone();
    let fid = file_id.clone();
    let temp_s = temp_path.display().to_string();
    let cancel = peer_http::register_stream_cancel(&file_id);

    let folder_dest = if let Some(name) = folder_name.as_ref().filter(|s| !s.trim().is_empty()) {
        let dir = resolve_download_dir(&app, &state)?;
        let dest = folder_stream::prepare_folder_dest(&dir, name)?;
        if dest.exists() {
            let _ = std::fs::remove_dir_all(&dest);
        }
        Some(dest)
    } else {
        None
    };
    let mut resume_from = if folder_dest.is_some() { 0 } else { from_index };
    let mut attempt = 0;
    let next = loop {
        attempt += 1;
        let (ip, port, fp) = match peer_endpoint_from_db(&state, &uploader_id) {
            Ok(ep) => ep,
            Err(e) if attempt == 1 => {
                refresh_uploader_reachability(&state, &uploader_id).await;
                peer_endpoint_from_db(&state, &uploader_id).map_err(|_| e)?
            }
            Err(e) => {
                peer_http::clear_stream_cancel(&file_id);
                return Err(e);
            }
        };
        let result = if let Some(dest) = folder_dest.clone() {
            if dest.exists() {
                let _ = std::fs::remove_dir_all(&dest);
            }
            let extractor = match folder_stream::FolderExtractor::create(
                dest.clone(),
                Some(app.clone()),
                &file_id,
            ) {
                Ok(ext) => std::sync::Arc::new(std::sync::Mutex::new(ext)),
                Err(e) => {
                    peer_http::clear_stream_cancel(&file_id);
                    return Err(e);
                }
            };
            let dest_s = dest.display().to_string();
            if temp_path.is_file() {
                let _ = std::fs::remove_file(&temp_path);
            }
            {
                let conn = db.lock();
                let _ = db::upsert_receive_progress(&conn, &fid, 0, Some(&dest_s));
            }
            let ext_plain = extractor.clone();
            let db_prog = db.clone();
            let fid_prog = fid.clone();
            let streamed = peer_http::stream_download_and_append(
                &ip,
                port,
                fp,
                &file_id,
                0,
                &content_key,
                crypto_v,
                total_chunks,
                &app,
                cancel.clone(),
                move |plain| {
                    ext_plain
                        .lock()
                        .map_err(|_| "folder extractor lock".to_string())?
                        .push(plain)
                        .map_err(|e| e.to_string())
                },
                move |done| {
                    let conn = db_prog.lock();
                    db::upsert_receive_progress(&conn, &fid_prog, done as i64, Some(&dest_s))
                },
            )
            .await;
            match streamed {
                Ok(n) => {
                    let ext = std::sync::Arc::try_unwrap(extractor)
                        .map_err(|_| "folder extractor still shared".to_string())?
                        .into_inner()
                        .map_err(|_| "folder extractor lock".to_string())?;
                    ext.finish().map(|_| n).map_err(|e| e.to_string())
                }
                Err(e) => Err(e),
            }
        } else {
            use std::io::{BufWriter, Write};
            let raw = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&temp_path)
                .map_err(|e| e.to_string())?;
            let file = std::sync::Arc::new(std::sync::Mutex::new(BufWriter::with_capacity(
                4 * 1024 * 1024,
                raw,
            )));
            let file_plain = file.clone();
            let file_prog = file.clone();
            let db_prog = db.clone();
            let fid_prog = fid.clone();
            let temp_prog = temp_s.clone();
            let streamed = peer_http::stream_download_and_append(
                &ip,
                port,
                fp,
                &file_id,
                resume_from,
                &content_key,
                crypto_v,
                total_chunks,
                &app,
                cancel.clone(),
                move |plain| {
                    file_plain
                        .lock()
                        .map_err(|_| "receive file lock".to_string())?
                        .write_all(plain)
                        .map_err(|e| e.to_string())
                },
                move |done| {
                    file_prog
                        .lock()
                        .map_err(|_| "receive file lock".to_string())?
                        .flush()
                        .map_err(|e| e.to_string())?;
                    let conn = db_prog.lock();
                    db::upsert_receive_progress(&conn, &fid_prog, done as i64, Some(&temp_prog))
                },
            )
            .await;
            if let Ok(mut guard) = file.lock() {
                let _ = guard.flush();
            }
            streamed
        };
        match result {
            Ok(n) => break n,
            Err(e)
                if attempt == 1
                    && is_reachability_error(&e)
                    && !e.to_ascii_lowercase().contains("cancelled") =>
            {
                // Pick up any chunks already persisted, then rediscover sender.
                if let Ok(Some((expected, _))) = {
                    let conn = state.db.lock();
                    db::get_receive_progress(&conn, &file_id)
                } {
                    resume_from = expected.max(0) as u32;
                }
                refresh_uploader_reachability(&state, &uploader_id).await;
                continue;
            }
            Err(e) => {
                peer_http::clear_stream_cancel(&file_id);
                if let Some(dest) = folder_dest.as_ref() {
                    if dest.join(".pcdir-partial").is_file() {
                        let _ = std::fs::remove_dir_all(dest);
                    }
                    let conn = state.db.lock();
                    let _ = db::clear_receive_progress(&conn, &file_id);
                }
                return Err(format!("stream download failed: {e}"));
            }
        }
    };
    peer_http::clear_stream_cancel(&file_id);
    let saved = folder_dest
        .as_ref()
        .map(|p| p.display().to_string())
        .filter(|p| PathBuf::from(p).is_dir());
    if let Some(ref path) = saved {
        let conn = state.db.lock();
        db::set_file_local_path(&conn, &file_id, path)?;
        let _ = db::clear_receive_progress(&conn, &file_id);
    }
    Ok(json!({ "next_index": next, "total": total_chunks, "path": saved }))
}

#[tauri::command]
pub fn cancel_file_stream(file_id: String) -> Result<(), String> {
    peer_http::request_stream_cancel(&file_id);
    Ok(())
}

/// Pull `count` encrypted chunks (from `from_index`) over one TLS keep-alive session.
#[tauri::command]
pub async fn fetch_file_chunks(
    state: State<'_, AppState>,
    file_id: String,
    from_index: u32,
    count: u32,
    uploader_id: String,
) -> Result<Vec<Value>, String> {
    let count = count.min(64).max(1);
    // Prefer local staging when we are the uploader / already have chunks on disk.
    let local = {
        let conn = state.db.lock();
        db::get_file(&conn, &file_id).ok().flatten()
    };
    if let Some(meta) = local {
        if let Some(dir) = meta["staging_dir"].as_str() {
            let dir = PathBuf::from(dir);
            let mut out = Vec::new();
            let mut all_local = true;
            for i in 0..count {
                let index = from_index + i;
                let path = dir.join(format!("{index}.chunk"));
                let nonce_path = dir.join(format!("{index}.nonce"));
                if !path.is_file() {
                    all_local = false;
                    break;
                }
                let data = std::fs::read(&path).map_err(|e| e.to_string())?;
                let nonce = std::fs::read_to_string(&nonce_path).unwrap_or_default();
                out.push(json!({
                    "index": index,
                    "nonce": nonce,
                    "data_b64": base64::engine::general_purpose::STANDARD.encode(data),
                }));
            }
            if all_local && out.len() == count as usize {
                return Ok(out);
            }
        }
    }
    let mut attempt = 0;
    loop {
        attempt += 1;
        let (ip, port, fp) = match peer_endpoint_from_db(&state, &uploader_id) {
            Ok(ep) => ep,
            Err(e) if attempt == 1 => {
                refresh_uploader_reachability(&state, &uploader_id).await;
                peer_endpoint_from_db(&state, &uploader_id).map_err(|_| e)?
            }
            Err(e) => return Err(e),
        };
        match peer_http::fetch_chunks_keep_alive(&ip, port, fp, &file_id, from_index, count).await {
            Ok(chunks) => return Ok(chunks),
            Err(e) if attempt == 1 && is_reachability_error(&e) => {
                refresh_uploader_reachability(&state, &uploader_id).await;
                continue;
            }
            Err(e) => return Err(format!("connect to sender failed: {e}")),
        }
    }
}

#[tauri::command]
pub async fn ack_file_download(
    state: State<'_, AppState>,
    file_id: String,
    uploader_id: String,
) -> Result<(), String> {
    let me = {
        let conn = state.db.lock();
        let id = db::get_profile(&conn)?
            .ok_or("no profile")?
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        db::ack_file(&conn, &file_id, &id)?;
        id
    };
    let peer = {
        let conn = state.db.lock();
        db::get_peer(&conn, &uploader_id)?
    };
    if let Some(peer) = peer {
        if let (Some(ip), Some(port)) = (peer["last_ip"].as_str(), peer["last_port"].as_u64()) {
            let fp = peer["tls_fingerprint"].as_str().map(|s| s.to_string());
            let body = json!({"file_id": file_id, "user_id": me});
            let _ = peer_http::peer_request(ip, port as u16, "/v1/file/ack", Some(body), fp).await;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn get_file(state: State<AppState>, file_id: String) -> Result<Option<Value>, String> {
    let conn = state.db.lock();
    db::get_file(&conn, &file_id)
}

fn stamp_local_path_presence(conn: &rusqlite::Connection, f: &mut Value) {
    // Folders store local_path as a directory (sender source / received extract).
    // is_file()-only checks wrongly cleared those and forced a re-download UI.
    let fid = f["id"].as_str().unwrap_or("").to_string();
    let path = f["local_path"].as_str().unwrap_or("").trim().to_string();
    let p = std::path::Path::new(&path);
    let present = !path.is_empty() && (p.is_file() || p.is_dir());
    if !path.is_empty() && !present {
        let _ = db::set_file_local_path(conn, &fid, "");
        f["local_path"] = Value::Null;
        f["local_cleared"] = json!(true);
    }
    f["local_path_present"] = json!(present);
}

#[tauri::command]
pub fn get_files(state: State<AppState>, file_ids: Vec<String>) -> Result<Vec<Value>, String> {
    let conn = state.db.lock();
    let mut out = Vec::with_capacity(file_ids.len());
    for fid in file_ids {
        if let Some(mut f) = db::get_file(&conn, &fid)? {
            stamp_local_path_presence(&conn, &mut f);
            out.push(f);
        }
    }
    Ok(out)
}

fn files_allowed_roots(app: &AppHandle, state: &AppState) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Ok(dir) = resolve_download_dir(app, state) {
        roots.push(dir);
    }
    if let Ok(data) = app.path().app_data_dir() {
        roots.push(data.clone());
        roots.push(data.join("staging"));
        roots.push(data.join("outgoing"));
        roots.push(data.join("captures"));
    }
    roots
}

#[tauri::command]
pub async fn list_files(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let _ = app;
    // Lock DB only long enough to fetch rows — never hold the mutex across disk I/O.
    let files = {
        let conn = state.db.lock();
        db::list_files(&conn)?
    };

    // Inspect local paths and compute disk usage on a blocking worker thread
    // so the Tauri UI thread and other IPC commands stay responsive.
    let (files, on_disk_count, bytes_on_disk, missing_ids) =
        tauri::async_runtime::spawn_blocking(move || {
            let mut files = files;
            let mut on_disk_count = 0u64;
            let mut bytes_on_disk = 0u64;
            let mut missing_ids: Vec<String> = Vec::new();
            for f in &mut files {
                let fid = f["id"].as_str().unwrap_or("").to_string();
                let path = f["local_path"].as_str().unwrap_or("").trim().to_string();
                let p = std::path::Path::new(&path);
                let present = !path.is_empty() && (p.is_file() || p.is_dir());
                if !path.is_empty() && !present {
                    if !fid.is_empty() {
                        missing_ids.push(fid);
                    }
                    f["local_path"] = Value::Null;
                    f["local_cleared"] = json!(true);
                }
                f["local_path_present"] = json!(present);
                if present {
                    on_disk_count += 1;
                    let size = f["size_bytes"].as_i64().unwrap_or(0);
                    bytes_on_disk =
                        bytes_on_disk.saturating_add(db::local_disk_bytes(p, size));
                }
            }
            (files, on_disk_count, bytes_on_disk, missing_ids)
        })
        .await
        .map_err(|e| e.to_string())?;

    if !missing_ids.is_empty() {
        let conn = state.db.lock();
        for fid in missing_ids {
            let _ = db::set_file_local_path(&conn, &fid, "");
        }
    }

    let file_count = files.len() as u64;
    Ok(json!({
        "files": files,
        "storage": {
            "file_count": file_count,
            "on_disk_count": on_disk_count,
            "bytes_on_disk": bytes_on_disk,
        }
    }))
}

fn my_user_id(conn: &rusqlite::Connection) -> String {
    db::get_profile(conn)
        .ok()
        .flatten()
        .and_then(|p| p["id"].as_str().map(|s| s.to_string()))
        .unwrap_or_default()
}

/// Sent files often point at the user's original source (e.g. `.m2`, `node_modules`).
/// Never delete those from the Files hub — only received downloads.
fn is_sent_by_me(file: &Value, me: &str) -> bool {
    !me.is_empty() && file["uploader_id"].as_str() == Some(me)
}

#[tauri::command]
pub fn delete_local_files(
    app: AppHandle,
    state: State<AppState>,
    file_ids: Vec<String>,
) -> Result<Value, String> {
    let roots = files_allowed_roots(&app, &state);
    let conn = state.db.lock();
    let me = my_user_id(&conn);
    let mut deleted = 0u64;
    let mut cleared_only = 0u64;
    let mut missing = 0u64;
    let mut skipped_sent = 0u64;
    let mut errors: Vec<Value> = Vec::new();
    for fid in file_ids {
        let Some(file) = db::get_file(&conn, &fid)? else {
            missing += 1;
            continue;
        };
        if is_sent_by_me(&file, &me) {
            skipped_sent += 1;
            continue;
        }
        match db::delete_local_file_copy(&conn, &fid, &roots) {
            Ok("deleted") => deleted += 1,
            Ok("cleared_only") => cleared_only += 1,
            Ok(_) => missing += 1,
            Err(e) => errors.push(json!({ "file_id": fid, "error": e })),
        }
    }
    Ok(json!({
        "deleted": deleted,
        "cleared_only": cleared_only,
        "missing": missing,
        "skipped_sent": skipped_sent,
        "errors": errors,
    }))
}

#[tauri::command]
pub fn clear_local_files(app: AppHandle, state: State<AppState>) -> Result<Value, String> {
    let roots = files_allowed_roots(&app, &state);
    let conn = state.db.lock();
    let me = my_user_id(&conn);
    let files = db::list_files(&conn)?;
    let mut deleted = 0u64;
    let mut cleared_only = 0u64;
    let mut missing = 0u64;
    let mut skipped_sent = 0u64;
    let mut errors: Vec<Value> = Vec::new();
    for f in files {
        let fid = f["id"].as_str().unwrap_or("").to_string();
        if fid.is_empty() {
            continue;
        }
        let path = f["local_path"].as_str().unwrap_or("").trim();
        if path.is_empty() {
            continue;
        }
        if is_sent_by_me(&f, &me) {
            skipped_sent += 1;
            continue;
        }
        match db::delete_local_file_copy(&conn, &fid, &roots) {
            Ok("deleted") => deleted += 1,
            Ok("cleared_only") => cleared_only += 1,
            Ok(_) => missing += 1,
            Err(e) => errors.push(json!({ "file_id": fid, "error": e })),
        }
    }
    Ok(json!({
        "deleted": deleted,
        "cleared_only": cleared_only,
        "missing": missing,
        "skipped_sent": skipped_sent,
        "errors": errors,
    }))
}

#[tauri::command]
pub async fn save_downloaded_file(
    app: AppHandle,
    state: State<'_, AppState>,
    file_id: Option<String>,
    filename: String,
    data_b64: String,
) -> Result<String, String> {
    let data = base64::engine::general_purpose::STANDARD
        .decode(data_b64)
        .map_err(|e| e.to_string())?;
    if data.len() > MAX_FILE_BYTES as usize {
        return Err(format!(
            "file too large (max {})",
            format_bytes(MAX_FILE_BYTES as u64)
        ));
    }
    let name = safe_download_name(&filename);
    let dir = resolve_download_dir(&app, &state)?;
    std::fs::create_dir_all(&dir).map_err(explain_io)?;
    let mut path = dir.join(&name);
    if path.exists() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|e| format!(".{e}"))
            .unwrap_or_default();
        path = dir.join(format!("{stem}-{stamp}{ext}"));
    }
    // Reject path escape even after join.
    if !path.starts_with(&dir) {
        return Err("invalid destination".into());
    }
    std::fs::write(&path, &data).map_err(explain_io)?;
    if let Some(file_id) = file_id {
        let conn = state.db.lock();
        db::set_file_local_path(&conn, &file_id, &path.display().to_string())?;
        let _ = db::clear_receive_progress(&conn, &file_id);
    }
    Ok(path.display().to_string())
}

#[tauri::command]
pub fn begin_file_receive(app: AppHandle, state: State<AppState>, file_id: String) -> Result<Value, String> {
    let (size_bytes, existing) = {
        let conn = state.db.lock();
        let meta = db::get_file(&conn, &file_id)?.ok_or("file missing")?;
        let size = meta["size_bytes"].as_i64().unwrap_or(0).max(0) as u64;
        let existing = db::get_receive_progress(&conn, &file_id)?;
        (size, existing)
    };

    if let Some((next, temp)) = existing {
        // Resume: only need space for the remaining payload.
        if let Some(ref temp_s) = temp {
            let written = std::fs::metadata(temp_s).map(|m| m.len()).unwrap_or(0);
            let remaining = size_bytes.saturating_sub(written);
            let temp_path = std::path::Path::new(temp_s);
            ensure_disk_space(temp_path, remaining)?;
            let download_dir = resolve_download_dir(&app, &state)?;
            // Cross-volume finalize copies instead of rename — need room on the destination too.
            if !paths_same_volume(temp_path, &download_dir) {
                ensure_disk_space(&download_dir, remaining)?;
            }
        }
        return Ok(json!({ "next_index": next, "temp_path": temp }));
    }

    let tmp_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("incoming");
    crate::util::ensure_transfer_purpose_marker(&tmp_dir);
    std::fs::create_dir_all(&tmp_dir).map_err(|e| e.to_string())?;
    ensure_disk_space(&tmp_dir, size_bytes)?;
    let download_dir = resolve_download_dir(&app, &state)?;
    if !paths_same_volume(&tmp_dir, &download_dir) {
        ensure_disk_space(&download_dir, size_bytes)?;
    }
    // Prefer branded extension (AV/SOC clarity). Clear leftover legacy `.part` if present.
    let legacy = tmp_dir.join(format!("{file_id}.part"));
    if legacy.exists() {
        let _ = std::fs::remove_file(&legacy);
    }
    let temp = tmp_dir.join(format!("{file_id}.peerchat-download"));
    if temp.exists() {
        let _ = std::fs::remove_file(&temp);
    }
    std::fs::File::create(&temp).map_err(|e| e.to_string())?;
    {
        let conn = state.db.lock();
        db::upsert_receive_progress(&conn, &file_id, 0, Some(&temp.display().to_string()))?;
    }
    Ok(json!({ "next_index": 0, "temp_path": temp.display().to_string() }))
}

fn paths_same_volume(a: &std::path::Path, b: &std::path::Path) -> bool {
    #[cfg(windows)]
    {
        fn root_of(p: &std::path::Path) -> Option<String> {
            let s = p.components().next()?.as_os_str().to_string_lossy().to_string();
            Some(s.to_ascii_uppercase())
        }
        match (root_of(a), root_of(b)) {
            (Some(ra), Some(rb)) => ra == rb,
            _ => true,
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (a, b);
        true
    }
}

#[tauri::command]
pub fn append_file_receive(
    state: State<AppState>,
    file_id: String,
    index: u32,
    data_b64: String,
) -> Result<(), String> {
    let data = base64::engine::general_purpose::STANDARD
        .decode(data_b64)
        .map_err(|e| e.to_string())?;
    if data.len() > MAX_CHUNK_BYTES {
        return Err("chunk too large".into());
    }
    let (expected, temp) = {
        let conn = state.db.lock();
        let prog = db::get_receive_progress(&conn, &file_id)?.ok_or("receive not started")?;
        prog
    };
    if index as i64 != expected {
        return Err(format!("expected chunk {expected}, got {index}"));
    }
    let path = PathBuf::from(temp.ok_or("missing temp path")?);
    use std::io::Write;
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    f.write_all(&data).map_err(|e| e.to_string())?;
    let conn = state.db.lock();
    db::upsert_receive_progress(
        &conn,
        &file_id,
        expected + 1,
        Some(&path.display().to_string()),
    )?;
    Ok(())
}

#[tauri::command]
pub fn finalize_file_receive(
    app: AppHandle,
    state: State<AppState>,
    file_id: String,
    filename: String,
) -> Result<String, String> {
    let lower = filename.to_ascii_lowercase();
    if lower.ends_with(".pcdir") || lower.ends_with(".pcfolder") {
        return Err(
            "folder transfers must be unpacked (refusing to save a .pcdir/.pcfolder blob)".into(),
        );
    }
    let temp = {
        let conn = state.db.lock();
        let prog = db::get_receive_progress(&conn, &file_id)?.ok_or("receive not started")?;
        PathBuf::from(prog.1.ok_or("missing temp path")?)
    };
    if !temp.is_file() {
        return Err("temp file missing".into());
    }
    let name = safe_download_name(&filename);
    let dir = resolve_download_dir(&app, &state)?;
    std::fs::create_dir_all(&dir).map_err(explain_io)?;
    let mut path = dir.join(&name);
    if path.exists() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|e| format!(".{e}"))
            .unwrap_or_default();
        path = dir.join(format!("{stem}-{stamp}{ext}"));
    }
    if !path.starts_with(&dir) {
        return Err("invalid download path".into());
    }
    std::fs::rename(&temp, &path)
        .or_else(|_| {
            std::fs::copy(&temp, &path)
                .map(|_| ())
                .and_then(|_| std::fs::remove_file(&temp))
        })
        .map_err(explain_io)?;
    let conn = state.db.lock();
    db::set_file_local_path(&conn, &file_id, &path.display().to_string())?;
    let _ = db::clear_receive_progress(&conn, &file_id);
    Ok(path.display().to_string())
}

#[tauri::command]
pub async fn finalize_folder_receive(
    app: AppHandle,
    state: State<'_, AppState>,
    file_id: String,
    folder_name: String,
    destination_dir: Option<String>,
) -> Result<String, String> {
    let temp = {
        let conn = state.db.lock();
        let prog = db::get_receive_progress(&conn, &file_id)?.ok_or("receive not started")?;
        PathBuf::from(prog.1.ok_or("missing temp path")?)
    };
    if !temp.is_file() {
        return Err("temp file missing".into());
    }
    let dir = if let Some(d) = destination_dir.filter(|s| !s.trim().is_empty()) {
        PathBuf::from(d)
    } else {
        resolve_download_dir(&app, &state)?
    };

    let app_clone = app.clone();
    let file_id_bg = file_id.clone();
    let folder_name_bg = folder_name.clone();

    let target_path = tokio::task::spawn_blocking(move || {
        folder_stream::finalize_folder_receive_inner(
            Some(&app_clone),
            &temp,
            &dir,
            &folder_name_bg,
            &file_id_bg,
        )
    })
    .await
    .map_err(|e| e.to_string())??;

    let target_str = target_path.display().to_string();
    {
        let conn = state.db.lock();
        db::set_file_local_path(&conn, &file_id, &target_str)?;
        let _ = db::clear_receive_progress(&conn, &file_id);
    }
    Ok(target_str)
}

#[tauri::command]
pub fn get_receive_progress(state: State<AppState>, file_id: String) -> Result<Value, String> {
    let conn = state.db.lock();
    match db::get_receive_progress(&conn, &file_id)? {
        Some((next, temp)) => Ok(json!({ "next_index": next, "temp_path": temp })),
        None => Ok(json!({ "next_index": 0, "temp_path": Value::Null })),
    }
}

/// Copy an existing plaintext file into the durable outgoing cache and pin
/// `local_path` there. Used for annotated screenshots (temp `captures/`) so
/// thumbs survive chat switches after the staging capture is discarded.
#[tauri::command]
pub fn persist_outgoing_from_path(
    app: AppHandle,
    state: State<AppState>,
    file_id: String,
    source_path: String,
    filename: Option<String>,
) -> Result<String, String> {
    if file_id.is_empty()
        || file_id.contains("..")
        || file_id.contains('/')
        || file_id.contains('\\')
    {
        return Err("invalid file id".into());
    }
    let src = PathBuf::from(source_path.trim());
    if !src.is_file() {
        return Err("source file missing".into());
    }
    let filename = {
        let conn = state.db.lock();
        let profile = with_local_avatar(&conn, db::get_profile(&conn)?.ok_or("no profile")?);
        let me = profile["id"].as_str().unwrap_or("");
        let file = db::get_file(&conn, &file_id)?.ok_or("file missing")?;
        if file["uploader_id"].as_str() != Some(me) {
            return Err("only uploader may persist outgoing plaintext".into());
        }
        // Already durable and present — keep it (do not re-copy from a temp path).
        if let Some(p) = file["local_path"].as_str().filter(|p| !p.is_empty()) {
            let existing = PathBuf::from(p);
            if existing.is_file() {
                let under_outgoing = existing
                    .components()
                    .any(|c| c.as_os_str() == std::ffi::OsStr::new("outgoing"));
                if under_outgoing && existing != src {
                    return Ok(p.to_string());
                }
            }
        }
        filename
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .or_else(|| {
                src.file_name()
                    .and_then(|s| s.to_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| "file.bin".into())
    };
    let name = safe_download_name(&filename);
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("outgoing")
        .join(&file_id);
    std::fs::create_dir_all(&dir).map_err(explain_io)?;
    let dest = dir.join(&name);
    if !dest.starts_with(&dir) {
        return Err("invalid destination".into());
    }
    if src != dest {
        std::fs::copy(&src, &dest).map_err(explain_io)?;
    }
    let path_str = dest.display().to_string();
    {
        let conn = state.db.lock();
        db::set_file_local_path(&conn, &file_id, &path_str)?;
    }
    Ok(path_str)
}

/// Persist a plaintext copy of an outgoing file when the WebView picker did not
/// expose a real disk path (common on Windows). Enables reopen + thumbs later.
#[tauri::command]
pub fn cache_outgoing_plain(
    app: AppHandle,
    state: State<AppState>,
    file_id: String,
    filename: String,
    data_b64: String,
) -> Result<String, String> {
    if file_id.is_empty()
        || file_id.contains("..")
        || file_id.contains('/')
        || file_id.contains('\\')
    {
        return Err("invalid file id".into());
    }
    {
        let conn = state.db.lock();
        let profile = with_local_avatar(&conn, db::get_profile(&conn)?.ok_or("no profile")?);
        let me = profile["id"].as_str().unwrap_or("");
        let file = db::get_file(&conn, &file_id)?.ok_or("file missing")?;
        if file["uploader_id"].as_str() != Some(me) {
            return Err("only uploader may cache outgoing plaintext".into());
        }
        // Already have a usable path — keep it.
        if let Some(p) = file["local_path"].as_str().filter(|p| !p.is_empty()) {
            if PathBuf::from(p).is_file() {
                return Ok(p.to_string());
            }
        }
    }
    let data = base64::engine::general_purpose::STANDARD
        .decode(data_b64)
        .map_err(|e| e.to_string())?;
    if data.len() > MAX_FILE_BYTES as usize {
        return Err(format!(
            "file too large (max {})",
            format_bytes(MAX_FILE_BYTES as u64)
        ));
    }
    let name = safe_download_name(&filename);
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("outgoing")
        .join(&file_id);
    std::fs::create_dir_all(&dir).map_err(explain_io)?;
    let path = dir.join(&name);
    if !path.starts_with(&dir) {
        return Err("invalid destination".into());
    }
    std::fs::write(&path, &data).map_err(explain_io)?;
    let path_str = path.display().to_string();
    {
        let conn = state.db.lock();
        db::set_file_local_path(&conn, &file_id, &path_str)?;
    }
    Ok(path_str)
}

fn is_executable_or_installer(path: &std::path::Path) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    matches!(
        ext.as_str(),
        "exe"
            | "msi"
            | "bat"
            | "cmd"
            | "ps1"
            | "psm1"
            | "psd1"
            | "vbs"
            | "vbe"
            | "js"
            | "jse"
            | "wsf"
            | "wsh"
            | "scr"
            | "com"
            | "pif"
            | "cpl"
            | "jar"
            | "appx"
            | "msix"
            | "appxbundle"
            | "msixbundle"
            | "reg"
            | "lnk"
            | "iso"
            | "img"
            | "vhd"
            | "vhdx"
    )
}

#[tauri::command]
pub fn open_local_file(state: State<AppState>, file_id: String) -> Result<bool, String> {
    let path = {
        let conn = state.db.lock();
        let file = db::get_file(&conn, &file_id)?.ok_or("file metadata missing")?;
        file["local_path"]
            .as_str()
            .filter(|p| !p.is_empty())
            .map(PathBuf::from)
            .ok_or("No local copy is available yet")?
    };
    if !path.exists() {
        let conn = state.db.lock();
        let _ = db::set_file_local_path(&conn, &file_id, "");
        return Err("The local file has been moved or deleted".into());
    }

    if path.is_dir() {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            std::process::Command::new("explorer")
                .arg(&path)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        #[cfg(target_os = "macos")]
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        #[cfg(all(unix, not(target_os = "macos")))]
        std::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(true);
    }

    if is_executable_or_installer(&path) {
        // Security: Never directly launch or execute installer/binary files on tap/click.
        // Instead, open the file location in File Explorer with the file highlighted.
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            std::process::Command::new("explorer")
                .arg(format!("/select,{}", path.display()))
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        #[cfg(target_os = "macos")]
        std::process::Command::new("open")
            .args(["-R", &path.display().to_string()])
            .spawn()
            .map_err(|e| e.to_string())?;
        #[cfg(all(unix, not(target_os = "macos")))]
        if let Some(parent) = path.parent() {
            std::process::Command::new("xdg-open")
                .arg(parent)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        return Ok(true);
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        // `start` opens the file with the default app (explorer alone often fails on files).
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path.display().to_string()])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    std::process::Command::new("open")
        .arg(&path)
        .spawn()
        .map_err(|e| e.to_string())?;
    #[cfg(all(unix, not(target_os = "macos")))]
    std::process::Command::new("xdg-open")
        .arg(&path)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(false)
}

#[tauri::command]
pub fn read_local_file(state: State<AppState>, file_id: String) -> Result<String, String> {
    let path = {
        let conn = state.db.lock();
        let file = db::get_file(&conn, &file_id)?.ok_or("file metadata missing")?;
        file["local_path"]
            .as_str()
            .filter(|p| !p.is_empty())
            .map(PathBuf::from)
            .ok_or("No local copy is available")?
    };
    let data = match std::fs::read(&path) {
        Ok(d) => d,
        Err(e) => {
            let conn = state.db.lock();
            let _ = db::set_file_local_path(&conn, &file_id, "");
            return Err(e.to_string());
        }
    };
    Ok(base64::engine::general_purpose::STANDARD.encode(data))
}

/// Generate or reuse a ~256px JPEG thumb under app_data/thumbs/{file_id}.jpg.
#[tauri::command]
pub fn ensure_file_thumbnail(
    app: AppHandle,
    state: State<AppState>,
    file_id: String,
) -> Result<Value, String> {
    let path = {
        let conn = state.db.lock();
        let file = db::get_file(&conn, &file_id)?.ok_or("file metadata missing")?;
        let p = file["local_path"]
            .as_str()
            .filter(|p| !p.is_empty())
            .map(PathBuf::from)
            .ok_or("No local copy is available")?;
        if !p.is_file() {
            let _ = db::set_file_local_path(&conn, &file_id, "");
            return Err("The local file has been moved or deleted".into());
        }
        p
    };
    let thumbs = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("thumbs");
    std::fs::create_dir_all(&thumbs).map_err(|e| e.to_string())?;
    let thumb_path = thumbs.join(format!("{file_id}.jpg"));

    let src_meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    let src_len = src_meta.len();
    // Skip absurd sources for chat thumbs.
    if src_len > 40 * 1024 * 1024 {
        return Err("source too large for thumbnail".into());
    }
    let need_regen = match std::fs::metadata(&thumb_path) {
        Ok(tm) => {
            let src_mtime = src_meta.modified().ok();
            let tm_mtime = tm.modified().ok();
            match (src_mtime, tm_mtime) {
                (Some(s), Some(t)) => s > t || tm.len() < 32,
                _ => tm.len() < 32,
            }
        }
        Err(_) => true,
    };
    if need_regen {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if matches!(ext.as_str(), "mp4" | "webm" | "mov" | "mkv" | "avi") {
            return Err("video thumbnail not available".into());
        }
        let img = image::open(&path).map_err(|e| format!("thumb decode: {e}"))?;
        let thumb = img.thumbnail(256, 256);
        let rgb = thumb.to_rgb8();
        let mut out = std::fs::File::create(&thumb_path).map_err(|e| e.to_string())?;
        let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 72);
        enc.encode(
            rgb.as_raw(),
            rgb.width(),
            rgb.height(),
            image::ExtendedColorType::Rgb8,
        )
        .map_err(|e| format!("thumb encode: {e}"))?;
    }
    let bytes = std::fs::read(&thumb_path).map_err(|e| e.to_string())?;
    Ok(json!({
        "file_id": file_id,
        "mime": "image/jpeg",
        "data_b64": base64::engine::general_purpose::STANDARD.encode(bytes),
    }))
}

#[tauri::command]
pub fn verify_downloaded_file(state: State<AppState>, file_id: String) -> Result<Value, String> {
    let conn = state.db.lock();
    let file = db::get_file(&conn, &file_id)?.ok_or("file metadata missing")?;
    let path = file["local_path"]
        .as_str()
        .filter(|p| !p.is_empty())
        .map(std::path::PathBuf::from)
        .ok_or("no local file to verify")?;
    drop(conn);
    if path.is_dir() {
        let expected = file["content_sha256"].as_str().unwrap_or("").trim().to_string();
        if path.join(".pcdir-ok").is_file() {
            return Ok(json!({
                "verified": true,
                "sha256": expected,
            }));
        }
        return Ok(json!({
            "verified": false,
            "sha256": "",
            "reason": "folder integrity marker missing"
        }));
    }
    if !path.is_file() {
        return Err("local file missing before integrity check".into());
    }
    let actual = sha256_file(&path)?;
    let expected = file["content_sha256"].as_str().unwrap_or("").trim().to_string();
    if expected.is_empty() {
        return Ok(json!({
            "verified": false,
            "sha256": actual,
            "reason": "sender did not attach an integrity hash (older peer)"
        }));
    }
    if !expected.eq_ignore_ascii_case(&actual) {
        let _ = std::fs::remove_file(&path);
        let conn = state.db.lock();
        let _ = db::set_file_local_path(&conn, &file_id, "");
        return Err(format!(
            "integrity check failed for this file (expected {expected}, got {actual})"
        ));
    }
    Ok(json!({ "verified": true, "sha256": actual }))
}

#[tauri::command]
pub fn discard_file_receive(state: State<AppState>, file_id: String) -> Result<(), String> {
    let conn = state.db.lock();
    if let Ok(Some((_, temp))) = db::get_receive_progress(&conn, &file_id) {
        if let Some(temp) = temp {
            let path = PathBuf::from(temp);
            let fname = path.file_name().and_then(|s| s.to_str()).unwrap_or("");
            let is_our_partial = fname == format!("{file_id}.peerchat-download")
                || fname == format!("{file_id}.part");
            if is_our_partial {
                let _ = std::fs::remove_file(&path);
            } else if path.is_dir() && path.join(".pcdir-partial").is_file() {
                let _ = std::fs::remove_dir_all(&path);
            }
        }
    }
    db::clear_receive_progress(&conn, &file_id)
}

#[tauri::command]
pub fn list_directory_files(root: String) -> Result<Vec<Value>, String> {
    bundle::list_tree(std::path::Path::new(&root))
}

#[tauri::command]
pub async fn pack_bundle(app: AppHandle, entries: Vec<bundle::BundleEntry>) -> Result<Value, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("bundles");
    std::fs::create_dir_all(&dir).map_err(explain_io)?;
    let id = uuid::Uuid::new_v4().to_string();
    let path = dir.join(format!("{id}.zip"));
    let path_str = path.display().to_string();
    let name = format!("bundle-{}.zip", &id[..8]);
    let app_progress = app.clone();
    // Off the async runtime so Deflate/disk work cannot freeze the WebView.
    let result = tokio::task::spawn_blocking(move || {
        bundle::pack_with_progress(&path, &entries, |done, total, bytes| {
            // Throttle UI events a bit for huge trees.
            if done == total || done == 1 || done % 5 == 0 {
                let _ = app_progress.emit(
                    "bundle-pack-progress",
                    json!({
                        "done_files": done,
                        "total_files": total,
                        "bytes": bytes,
                    }),
                );
            }
        })
    })
    .await
    .map_err(|e| e.to_string())??;
    let (size, count) = result;
    Ok(json!({
        "path": path_str,
        "size": size,
        "count": count,
        "name": name,
    }))
}

#[tauri::command]
pub fn read_bundle_chunk(app: AppHandle, path: String, offset: u64, len: u32) -> Result<String, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("bundles");
    let bytes = bundle::read_under(base.as_path(), std::path::Path::new(&path), offset, len as usize)?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

/// Read a chunk from any regular local file (drag-drop / share paths outside bundles/).
#[tauri::command]
pub fn read_file_chunk(path: String, offset: u64, len: u32) -> Result<String, String> {
    use std::io::{Read, Seek, SeekFrom};
    if len == 0 || (len as usize) > MAX_CHUNK_BYTES {
        return Err(format!(
            "invalid read length (max {})",
            format_bytes(MAX_CHUNK_BYTES as u64)
        ));
    }
    let p = std::path::PathBuf::from(&path);
    let meta = std::fs::symlink_metadata(&p).map_err(|e| e.to_string())?;
    if meta.file_type().is_symlink() {
        return Err("refusing symbolic link".into());
    }
    if !meta.is_file() {
        return Err("not a file".into());
    }
    let mut file = std::fs::File::open(&p).map_err(|e| e.to_string())?;
    file.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; len as usize];
    let n = file.read(&mut buf).map_err(|e| e.to_string())?;
    buf.truncate(n);
    Ok(base64::engine::general_purpose::STANDARD.encode(buf))
}

#[tauri::command]
pub fn delete_bundle_file(app: AppHandle, path: String) -> Result<(), String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("bundles");
    let base = base.canonicalize().map_err(|e| e.to_string())?;
    let path = std::path::PathBuf::from(path);
    let path = path.canonicalize().map_err(|e| e.to_string())?;
    if !path.starts_with(&base) {
        return Err("refusing to delete a file outside the bundle directory".into());
    }
    std::fs::remove_file(path).map_err(explain_io)
}

// ─── Virus scanning ──────────────────────────────────────────────────────────

#[derive(Serialize, Clone)]
pub struct ScanResult {
    pub clean: bool,
    pub engine: String,
    pub detail: String,
    pub skipped: bool,
}

#[derive(Serialize)]
pub struct LocalPathMeta {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub is_dir: bool,
}

/// Stat a local path for drag-drop / share staging (size + basename).
#[tauri::command]
pub fn local_path_meta(path: String) -> Result<LocalPathMeta, String> {
    let p = std::path::Path::new(&path);
    let meta = std::fs::metadata(p).map_err(|e| e.to_string())?;
    let name = p
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("file")
        .to_string();
    Ok(LocalPathMeta {
        path,
        name,
        size: meta.len(),
        is_dir: meta.is_dir(),
    })
}

/// Common media / document types that rarely carry executable payloads.
/// Skipping Defender preflight avoids false alarms on screenshots & photos.
fn is_low_risk_attachment(path: &str) -> bool {
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        ext.as_str(),
        "png"
            | "jpg"
            | "jpeg"
            | "gif"
            | "webp"
            | "bmp"
            | "ico"
            | "svg"
            | "heic"
            | "heif"
            | "mp4"
            | "webm"
            | "mov"
            | "mkv"
            | "avi"
            | "mp3"
            | "wav"
            | "ogg"
            | "flac"
            | "m4a"
            | "txt"
            | "md"
            | "csv"
            | "json"
    )
}

#[cfg(target_os = "windows")]
fn defender_output_looks_like_threat(stdout: &str, stderr: &str) -> bool {
    let blob = format!("{stdout}\n{stderr}").to_ascii_lowercase();
    if blob.trim().is_empty() {
        return false;
    }
    // Require concrete threat language — MpCmdRun exit 2 is also used for generic failures.
    let has_threat_word = [
        "threat detected",
        "threat found",
        "malware",
        "trojan",
        "virus",
        "worm",
        "spyware",
        "ransomware",
        "found a threat",
        "detection name",
    ]
    .iter()
    .any(|k| blob.contains(k));
    has_threat_word
}

/// Scan a file path with the system AV (Windows Defender on Windows).
/// Returns {clean, engine, detail, skipped}. Never returns Err — on failure
/// the result is skipped=true so the caller can decide how to proceed.
/// Offloaded so multi‑GB Defender scans cannot freeze the WebView.
#[tauri::command]
pub async fn scan_file(path: String) -> ScanResult {
    tokio::task::spawn_blocking(move || scan_file_inner(&path))
        .await
        .unwrap_or_else(|e| ScanResult {
            clean: true,
            engine: "none".to_string(),
            detail: format!("Scan task failed: {e}"),
            skipped: true,
        })
}

pub fn scan_file_inner(path: &str) -> ScanResult {
    if std::path::Path::new(path).is_dir() {
        return ScanResult {
            clean: true,
            engine: "none".to_string(),
            detail: "Skipped — directory transfer".to_string(),
            skipped: true,
        };
    }
    if is_low_risk_attachment(path) {
        return ScanResult {
            clean: true,
            engine: "none".to_string(),
            detail: "Skipped — common media/document type".to_string(),
            skipped: true,
        };
    }
    #[cfg(target_os = "windows")]
    {
        windows_defender_scan(path)
    }
    #[cfg(not(target_os = "windows"))]
    {
        ScanResult {
            clean: true,
            engine: "none".to_string(),
            detail: "Virus scanning requires Windows (Windows Defender). Not available on this platform.".to_string(),
            skipped: true,
        }
    }
}

#[cfg(target_os = "windows")]
pub fn windows_defender_scan(path: &str) -> ScanResult {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into());
    let pf86 = std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".into());
    let candidates = [
        format!(r"{pf}\Windows Defender\MpCmdRun.exe"),
        format!(r"{pf86}\Windows Defender\MpCmdRun.exe"),
    ];
    let exe = match candidates.iter().find(|p| std::path::Path::new(p.as_str()).exists()) {
        Some(e) => e,
        None => {
            return ScanResult {
                clean: true,
                engine: "none".to_string(),
                detail: "Windows Defender (MpCmdRun.exe) not found — scan skipped".to_string(),
                skipped: true,
            };
        }
    };

    match std::process::Command::new(exe)
        .args(["-Scan", "-ScanType", "3", "-File", path])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        Ok(out) => {
            let code = out.status.code().unwrap_or(-1);
            let stdout = String::from_utf8_lossy(&out.stdout);
            let stderr = String::from_utf8_lossy(&out.stderr);
            let snippet = {
                let s = format!("{stdout}{stderr}").trim().to_string();
                if s.is_empty() {
                    String::new()
                } else {
                    s.chars().take(280).collect()
                }
            };
            match code {
                0 => ScanResult {
                    clean: true,
                    engine: "Windows Defender".to_string(),
                    detail: "No threats detected".to_string(),
                    skipped: false,
                },
                2 if defender_output_looks_like_threat(&stdout, &stderr) => ScanResult {
                    clean: false,
                    engine: "Windows Defender".to_string(),
                    detail: if snippet.is_empty() {
                        "Windows Defender reported a threat in this file".to_string()
                    } else {
                        format!("Windows Defender: {snippet}")
                    },
                    skipped: false,
                },
                2 => ScanResult {
                    // Exit 2 without threat text is usually a scan/tool failure, not malware.
                    clean: true,
                    engine: "Windows Defender".to_string(),
                    detail: if snippet.is_empty() {
                        "Scan inconclusive (exit 2, no threat details) — treating file as safe"
                            .to_string()
                    } else {
                        format!("Scan inconclusive (exit 2): {snippet} — treating file as safe")
                    },
                    skipped: true,
                },
                c => ScanResult {
                    clean: true,
                    engine: "Windows Defender".to_string(),
                    detail: format!("Scan inconclusive (exit {c}) — treating file as safe"),
                    skipped: true,
                },
            }
        }
        Err(e) => ScanResult {
            clean: true,
            engine: "Windows Defender".to_string(),
            detail: format!("Scan error: {e} — treating file as safe"),
            skipped: true,
        },
    }
}

// ─── Autostart (login → tray): Windows Run key / Linux XDG autostart ───────────

#[cfg(windows)]
const AUTOSTART_VALUE: &str = "PeerChat";

#[cfg(target_os = "linux")]
const LINUX_AUTOSTART_DESKTOP: &str = "peerchat.desktop";

#[cfg(windows)]
fn windows_autostart_command_line() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe = exe.to_string_lossy();
    Ok(format!("\"{exe}\" --tray"))
}

#[cfg(windows)]
fn set_windows_autostart(enabled: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    if enabled {
        let cmd = windows_autostart_command_line()?;
        let out = std::process::Command::new("reg")
            .args(["add", key, "/v", AUTOSTART_VALUE, "/t", "REG_SZ", "/d", &cmd, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
    } else {
        let _ = std::process::Command::new("reg")
            .args(["delete", key, "/v", AUTOSTART_VALUE, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
    Ok(())
}

#[cfg(windows)]
fn windows_autostart_enabled() -> bool {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    let out = std::process::Command::new("reg")
        .args(["query", key, "/v", AUTOSTART_VALUE])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    matches!(out, Ok(o) if o.status.success())
}

#[cfg(target_os = "linux")]
fn linux_autostart_path() -> Result<std::path::PathBuf, String> {
    let config = std::env::var_os("XDG_CONFIG_HOME")
        .map(std::path::PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|h| {
                let mut p = std::path::PathBuf::from(h);
                p.push(".config");
                p
            })
        })
        .ok_or_else(|| "Could not resolve XDG config directory".to_string())?;
    Ok(config.join("autostart").join(LINUX_AUTOSTART_DESKTOP))
}

#[cfg(target_os = "linux")]
fn set_linux_autostart(enabled: bool) -> Result<(), String> {
    let path = linux_autostart_path()?;
    if enabled {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let exe = exe.to_string_lossy();
        // Quote + escape for Desktop Entry Exec keys.
        let escaped = exe.replace('\\', "\\\\").replace('"', "\\\"");
        let body = format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Version=1.0\n\
             Name=PeerChat\n\
             Comment=PeerChat secure P2P messenger\n\
             Exec=\"{escaped}\" --tray\n\
             Terminal=false\n\
             X-GNOME-Autostart-enabled=true\n\
             Hidden=false\n"
        );
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::write(&path, body).map_err(|e| e.to_string())?;
    } else if path.exists() {
        std::fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
fn linux_autostart_enabled() -> bool {
    match linux_autostart_path() {
        Ok(path) => path.is_file(),
        Err(_) => false,
    }
}

/// Enable/disable login autostart (launches with `--tray`).
pub fn set_autostart(enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        return set_windows_autostart(enabled);
    }
    #[cfg(target_os = "linux")]
    {
        return set_linux_autostart(enabled);
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        let _ = enabled;
        Err("Autostart is not supported on this platform".into())
    }
}

pub fn autostart_enabled() -> bool {
    #[cfg(windows)]
    {
        return windows_autostart_enabled();
    }
    #[cfg(target_os = "linux")]
    {
        return linux_autostart_enabled();
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        false
    }
}

