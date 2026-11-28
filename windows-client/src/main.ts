import { invoke } from "@tauri-apps/api/core";
import "./style.css";

type Profile = { id: string; name: string; link: string };
type Status = { running: boolean; proxy: string; profile: string | null };

const app = document.querySelector<HTMLDivElement>("#app")!;
let profiles: Profile[] = JSON.parse(localStorage.getItem("profiles") || "[]");
let activeId = localStorage.getItem("activeProfile") || "";
let connected = false;

app.innerHTML = `
  <div class="shell">
    <aside class="sidebar">
      <div class="brand"><div class="brand-mark">H</div><div><b>HAPP</b><small>ON RUST</small></div></div>
      <div class="nav active"><span>◉</span> Подключение</div>
      <div class="nav muted"><span>⚙</span> Настройки</div>
      <div class="side-bottom"><span class="dot"></span> Xray core <b>VLESS</b></div>
    </aside>
    <main class="main">
      <header><div><p class="eyebrow">ЛИЧНОЕ ПОДКЛЮЧЕНИЕ</p><h1>Подключение</h1></div><div class="window-tag">WINDOWS CLIENT</div></header>
      <section class="hero">
        <div class="orb" id="orb"><div class="power">⏻</div></div>
        <div class="state" id="state">Отключено</div>
        <p class="hint" id="hint">Выберите сервер и нажмите подключить</p>
        <button class="connect" id="connect">Подключить</button>
        <div class="proxy-note">Локальный прокси <b>127.0.0.1:10809</b></div>
      </section>
      <section class="servers">
        <div class="section-head"><div><h2>Мои серверы</h2><p>VLESS-конфигурации</p></div><button class="add" id="add">＋ Добавить</button></div>
        <div id="profiles" class="profile-list"></div>
        <div class="import"><label for="link">VLESS-ссылка</label><textarea id="link" placeholder="vless://UUID@server:443?..."></textarea><div class="import-row"><input id="name" placeholder="Название сервера (необязательно)" /><button id="save">Сохранить сервер</button></div></div>
      </section>
      <footer><span>Happ on Rust · 0.1.0</span><span id="footer-status">Готов к работе · режим системного прокси</span></footer>
    </main>
  </div>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const persist = () => {
  localStorage.setItem("profiles", JSON.stringify(profiles));
  localStorage.setItem("activeProfile", activeId);
};
function renderProfiles() {
  const host = $("profiles");
  host.innerHTML = "";
  if (!profiles.length) host.innerHTML = `<div class="empty">Серверов пока нет. Добавьте VLESS-ссылку ниже.</div>`;
  profiles.forEach(p => {
    const row = document.createElement("div");
    row.className = `profile ${p.id === activeId ? "selected" : ""}`;
    row.innerHTML = `<div class="server-icon">↗</div><div class="profile-meta"><b></b><small>VLESS · Xray</small></div><button class="remove" title="Удалить">×</button>`;
    row.querySelector("b")!.textContent = p.name;
    row.addEventListener("click", () => { activeId = p.id; persist(); renderProfiles(); });
    row.querySelector(".remove")!.addEventListener("click", (e) => {
      e.stopPropagation();
      if (connected && activeId === p.id) return alert("Сначала отключитесь от этого сервера.");
      profiles = profiles.filter(x => x.id !== p.id);
      if (activeId === p.id) activeId = profiles[0]?.id || "";
      persist(); renderProfiles();
    });
    host.append(row);
  });
}
function selected() { return profiles.find(p => p.id === activeId); }
$("add").addEventListener("click", () => $("link").focus());
$("save").addEventListener("click", () => {
  const link = ($("link") as HTMLTextAreaElement).value.trim();
  if (!link.startsWith("vless://")) return alert("Вставьте корректную VLESS-ссылку, начинающуюся с vless://");
  const name = ($("name") as HTMLInputElement).value.trim() || `VLESS ${profiles.length + 1}`;
  const id = crypto.randomUUID();
  profiles.push({ id, name, link }); activeId = id; persist();
  ($("link") as HTMLTextAreaElement).value = "";
  ($("name") as HTMLInputElement).value = "";
  renderProfiles();
});
$("connect").addEventListener("click", async () => {
  const button = $("connect") as HTMLButtonElement;
  button.disabled = true;
  try {
    if (connected) {
      await invoke("stop_vpn");
      connected = false;
      $("state").textContent = "Отключено";
      $("hint").textContent = "Подключение остановлено";
      $("orb").classList.remove("online");
      button.textContent = "Подключить";
      $("footer-status").textContent = "Готов к работе";
    } else {
      const p = selected();
      if (!p) throw new Error("Сначала добавьте и выберите VLESS-сервер.");
      await invoke("start_vpn", { link: p.link });
      connected = true;
      $("state").textContent = "Подключено";
      $("hint").textContent = p.name;
      $("orb").classList.add("online");
      button.textContent = "Отключить";
      $("footer-status").textContent = "Xray запущен · системный прокси активен";
    }
  } catch (e) { alert(String(e)); }
  finally { button.disabled = false; }
});
async function initialize() {
  try {
    const status = await invoke<Status>("get_status");
    connected = status.running;
    if (connected) {
      $("state").textContent = "Подключено";
      $("hint").textContent = "Xray работает";
      $("orb").classList.add("online");
      $("connect").textContent = "Отключить";
      $("footer-status").textContent = "Прокси активен";
    }
  } catch { /* browser preview: native commands are unavailable */ }
}
renderProfiles(); initialize();
