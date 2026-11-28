#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::{engine::general_purpose, Engine as _};
use percent_encoding::percent_decode_str;
use serde::Serialize;
use std::collections::HashSet;
use serde_json::{json, Value};
use std::{
    fs,
    net::{SocketAddr, TcpStream},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::Mutex,
    time::Duration,
};
use tauri::{Manager, State};
use reqwest::redirect::Policy;
use url::Url;

const HTTP_PORT: u16 = 10809;
const MAX_SUBSCRIPTION_BYTES: usize = 100 * 1024 * 1024;

#[derive(Serialize)]
struct SubscriptionProfile {
    name: String,
    link: String,
}

#[derive(Serialize)]
struct SubscriptionResponse {
    profiles: Vec<SubscriptionProfile>,
}

fn parse_subscription_data(data: &str) -> Result<SubscriptionResponse, String> {
    let cleaned = data.trim_start_matches('\u{feff}').trim();
    let content = if cleaned.lines().any(|line| line.trim().starts_with("vless://")) {
        cleaned.to_string()
    } else {
        let compact: String = cleaned.chars().filter(|c| !c.is_whitespace()).collect();
        let decoded = general_purpose::STANDARD.decode(&compact)
            .or_else(|_| general_purpose::STANDARD_NO_PAD.decode(&compact))
            .or_else(|_| general_purpose::URL_SAFE.decode(&compact))
            .or_else(|_| general_purpose::URL_SAFE_NO_PAD.decode(&compact))
            .map_err(|_| "Ответ сервера не похож на список VLESS-серверов или Base64-подписку.".to_string())?;
        String::from_utf8(decoded).map_err(|_| "Не удалось прочитать содержимое подписки: неверная кодировка.".to_string())?
    };

    let mut profiles = Vec::new();
    let mut seen = HashSet::new();
    for line in content.lines() {
        let link = line.trim().trim_matches('\u{feff}');
        if !link.starts_with("vless://") || !seen.insert(link.to_string()) {
            continue;
        }
        let parsed = match Url::parse(link) {
            Ok(value) => value,
            Err(_) => continue,
        };
        if vless_to_xray(link).is_err() {
            continue;
        }
        let name = parsed.fragment()
            .map(|fragment| percent_decode_str(fragment).decode_utf8_lossy().trim().to_string())
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| format!("VLESS {}", profiles.len() + 1));
        profiles.push(SubscriptionProfile { name, link: link.to_string() });
    }
    if profiles.is_empty() {
        return Err("В подписке не найдено поддерживаемых VLESS-серверов. Проверьте формат подписки.".into());
    }
    Ok(SubscriptionResponse { profiles })
}

struct AppState {
    child: Mutex<Option<Child>>,
}

#[derive(Serialize)]
struct Status {
    running: bool,
    proxy: String,
}

fn app_data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn query(url: &Url, key: &str) -> Option<String> {
    url.query_pairs()
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.into_owned())
}

fn vless_to_xray(link: &str) -> Result<Value, String> {
    let parsed = Url::parse(link.trim())
        .map_err(|e| format!("Некорректная VLESS-ссылка: {e}"))?;
    if parsed.scheme() != "vless" {
        return Err("Поддерживаются только ссылки vless://".into());
    }
    let uuid = parsed.username();
    if uuid.is_empty() {
        return Err("В ссылке отсутствует UUID.".into());
    }
    let host = parsed
        .host_str()
        .ok_or("В ссылке отсутствует адрес сервера.")?;
    let port = parsed
        .port()
        .ok_or("В ссылке отсутствует порт сервера.")?;

    let security = query(&parsed, "security").unwrap_or_else(|| "none".into());
    let network = query(&parsed, "type").unwrap_or_else(|| "tcp".into());
    let mut stream = json!({
        "network": network,
        "security": security
    });

    if security == "tls" {
        let mut tls = json!({
            "serverName": query(&parsed, "sni").unwrap_or_else(|| host.to_string()),
            "fingerprint": query(&parsed, "fp").unwrap_or_else(|| "chrome".into()),
            "allowInsecure": false
        });
        if let Some(alpn) = query(&parsed, "alpn") {
            tls["alpn"] = json!(alpn.split(',').collect::<Vec<_>>());
        }
        stream["tlsSettings"] = tls;
    } else if security == "reality" {
        stream["realitySettings"] = json!({
            "serverName": query(&parsed, "sni").unwrap_or_else(|| host.to_string()),
            "fingerprint": query(&parsed, "fp").unwrap_or_else(|| "chrome".into()),
            "publicKey": query(&parsed, "pbk").unwrap_or_default(),
            "shortId": query(&parsed, "sid").unwrap_or_default(),
            "spiderX": query(&parsed, "spx").unwrap_or_else(|| "/".into())
        });
    }

    match network.as_str() {
        "ws" => {
            let mut headers = serde_json::Map::new();
            if let Some(host_header) = query(&parsed, "host") {
                headers.insert("Host".into(), json!(host_header));
            }
            stream["wsSettings"] = json!({
                "path": query(&parsed, "path").unwrap_or_else(|| "/".into()),
                "headers": headers
            });
        }
        "grpc" => {
            stream["grpcSettings"] = json!({
                "serviceName": query(&parsed, "serviceName").unwrap_or_default(),
                "multiMode": query(&parsed, "mode").as_deref() == Some("multi")
            });
        }
        "tcp" => {}
        other => return Err(format!("Транспорт {other} пока не поддерживается.")),
    }

    let mut user = json!({
        "id": uuid,
        "encryption": query(&parsed, "encryption").unwrap_or_else(|| "none".into())
    });
    if let Some(flow) = query(&parsed, "flow") {
        if !flow.is_empty() {
            user["flow"] = json!(flow);
        }
    }

    Ok(json!({
        "log": {"loglevel": "warning"},
        "inbounds": [{
            "tag": "http-in",
            "listen": "127.0.0.1",
            "port": HTTP_PORT,
            "protocol": "http",
            "settings": {"timeout": 300}
        }],
        "outbounds": [
            {
                "tag": "proxy",
                "protocol": "vless",
                "settings": {
                    "vnext": [{
                        "address": host,
                        "port": port,
                        "users": [user]
                    }]
                },
                "streamSettings": stream
            },
            {"tag": "direct", "protocol": "freedom"},
            {"tag": "block", "protocol": "blackhole"}
        ],
        "routing": {"domainStrategy": "AsIs", "rules": []}
    }))
}

#[cfg(windows)]
fn set_system_proxy(enabled: bool) -> Result<(), String> {
    let script = if enabled {
        format!(
            "$p='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'; \
             Set-ItemProperty -Path $p -Name ProxyEnable -Value 1; \
             Set-ItemProperty -Path $p -Name ProxyServer -Value 'http=127.0.0.1:{HTTP_PORT};https=127.0.0.1:{HTTP_PORT}';"
        )
    } else {
        "$p='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'; Set-ItemProperty -Path $p -Name ProxyEnable -Value 0;".to_string()
    };
    let status = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("Не удалось изменить системный прокси Windows.".into())
    }
}

#[cfg(not(windows))]
fn set_system_proxy(_enabled: bool) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
async fn fetch_subscription(url: String) -> Result<SubscriptionResponse, String> {
    let parsed = Url::parse(url.trim()).map_err(|_| "Некорректная ссылка на подписку.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Для подписок разрешены только HTTPS-ссылки.".into());
    }
    if parsed.host_str().is_none() {
        return Err("В ссылке подписки отсутствует адрес сервера.".into());
    }

    let client = reqwest::Client::builder()
        .https_only(true)
        .timeout(Duration::from_secs(120))
        .user_agent("Happ-on-Rust/0.3")
        .redirect(Policy::custom(|attempt| {
            if attempt.url().scheme() != "https" || attempt.previous().len() >= 5 {
                attempt.stop()
            } else {
                attempt.follow()
            }
        }))
        .build()
        .map_err(|_| "Не удалось подготовить безопасное HTTPS-соединение.".to_string())?;

    let mut response = client.get(parsed).send().await
        .map_err(|_| "Не удалось загрузить подписку. Проверьте HTTPS-ссылку и интернет-соединение.".to_string())?;
    if !response.status().is_success() {
        return Err(format!("Сервер подписки вернул ошибку HTTP {}.", response.status().as_u16()));
    }
    if response.url().scheme() != "https" {
        return Err("Сервер перенаправил запрос на небезопасное соединение. Загрузка отменена.".into());
    }
    if response.content_length().is_some_and(|size| size > MAX_SUBSCRIPTION_BYTES as u64) {
        return Err("Файл подписки слишком большой (лимит 100 МБ).".into());
    }

    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "Ошибка чтения ответа подписки.".to_string())? {
        if body.len() + chunk.len() > MAX_SUBSCRIPTION_BYTES {
            return Err("Файл подписки слишком большой (лимит 100 МБ).".into());
        }
        body.extend_from_slice(&chunk);
    }
    let text = String::from_utf8_lossy(&body);
    parse_subscription_data(&text)
}

#[tauri::command]
fn start_vpn(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    link: String,
) -> Result<(), String> {
    let config = vless_to_xray(&link)?;
    let dir = app_data_dir(&app)?;
    let config_path = dir.join("config.json");
    fs::write(
        &config_path,
        serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;

    let resource = app
        .path()
        .resolve("xray.exe", tauri::path::BaseDirectory::Resource)
        .map_err(|e| format!("Не найден Xray в ресурсах приложения: {e}"))?;
    if !resource.exists() {
        return Err(format!("Файл Xray не найден: {}", resource.display()));
    }

    let mut guard = state
        .child
        .lock()
        .map_err(|_| "Ошибка состояния процесса".to_string())?;
    if let Some(child) = guard.as_mut() {
        if child.try_wait().map_err(|e| e.to_string())?.is_none() {
            return Err("Xray уже запущен.".into());
        }
    }

    let child = Command::new(resource)
        .args(["run", "-config"])
        .arg(&config_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Не удалось запустить Xray: {e}"))?;
    *guard = Some(child);

    std::thread::sleep(Duration::from_millis(900));
    let address: SocketAddr = format!("127.0.0.1:{HTTP_PORT}")
        .parse()
        .map_err(|e| format!("Некорректный адрес локального прокси: {e}"))?;
    if TcpStream::connect_timeout(&address, Duration::from_millis(400)).is_err() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        return Err("Xray не открыл локальный прокси. Проверьте VLESS-ссылку и доступность сервера.".into());
    }

    if let Err(error) = set_system_proxy(true) {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        return Err(error);
    }
    Ok(())
}

#[tauri::command]
fn stop_vpn(state: State<'_, AppState>) -> Result<(), String> {
    let mut guard = state
        .child
        .lock()
        .map_err(|_| "Ошибка состояния процесса".to_string())?;
    if let Some(mut child) = guard.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    set_system_proxy(false)
}

#[tauri::command]
fn get_status(state: State<'_, AppState>) -> Result<Status, String> {
    let mut guard = state
        .child
        .lock()
        .map_err(|_| "Ошибка состояния процесса".to_string())?;
    let running = if let Some(child) = guard.as_mut() {
        child.try_wait().map_err(|e| e.to_string())?.is_none()
    } else {
        false
    };
    Ok(Status {
        running,
        proxy: format!("127.0.0.1:{HTTP_PORT}"),
    })
}

fn main() {
    tauri::Builder::default()
        .manage(AppState {
            child: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![start_vpn, stop_vpn, get_status, fetch_subscription])
        .run(tauri::generate_context!())
        .expect("error while running Happ on Rust");
}
