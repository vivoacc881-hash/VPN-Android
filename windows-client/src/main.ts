import { invoke } from "@tauri-apps/api/core";
import "./style.css";

type Profile = { id: string; name: string; link: string; subscriptionId?: string };
type Subscription = { id: string; name: string; url: string; profileIds: string[]; updatedAt: number };
type SubscriptionResponse = { profiles: Array<{ name: string; link: string }> };
type Status = { running: boolean; proxy: string; profile: string | null };

const app = document.querySelector<HTMLDivElement>("#app")!;
const readStorage = <T,>(key: string, fallback: T): T => {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch { return fallback; }
};
let profiles: Profile[] = readStorage("profiles", []);
let subscriptions: Subscription[] = readStorage("subscriptions", []);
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

        <div class="subscription-box">
          <div class="sub-heading"><div><b>HTTPS-подписка</b><small>Вставьте ссылку на подписку — серверы загрузятся автоматически</small></div><span class="https-mark">HTTPS</span></div>
          <div class="subscription-inputs">
            <input id="subscription-url" type="url" placeholder="https://example.com/subscription" autocomplete="off" />
            <input id="subscription-name" placeholder="Название подписки (необязательно)" />
            <button id="import-subscription">Загрузить</button>
          </div>
          <div id="subscription-message" class="subscription-message">Поддерживаются HTTPS-подписки со списком VLESS-ссылок, включая Base64.</div>
          <div id="subscriptions" class="subscription-list"></div>
        </div>

        <div class="import">
          <div class="manual-title">Добавить один сервер вручную</div>
          <label for="link">VLESS-ссылка</label><textarea id="link" placeholder="vless://UUID@server:443?..."></textarea><div class="import-row"><input id="name" placeholder="Название сервера (необязательно)" /><button id="save">Сохранить сервер</button></div>
        </div>
      </section>
      <footer><span>Happ on Rust · 0.2.0</span><span id="footer-status">Готов к работе · режим системного прокси</span></footer>
    </main>
  </div>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const persist = () => {
  localStorage.setItem("profiles", JSON.stringify(profiles));
  localStorage.setItem("subscriptions", JSON.stringify(subscriptions));
  localStorage.setItem("activeProfile", activeId);
};
function renderProfiles() {
  const host = $("profiles");
  host.innerHTML = "";
  if (!profiles.length) host.innerHTML = `<div class="empty">Серверов пока нет. Добавьте HTTPS-подписку или VLESS-ссылку ниже.</div>`;
  profiles.forEach(p => {
    const row = document.createElement("div");
    row.className = `profile ${p.id === activeId ? "selected" : ""}`;
    row.innerHTML = `<div class="server-icon">↗</div><div class="profile-meta"><b></b><small></small></div><button class="remove" title="Удалить">×</button>`;
    row.querySelector("b")!.textContent = p.name;
    row.querySelector("small")!.textContent = p.subscriptionId ? "VLESS · HTTPS-подписка" : "VLESS · Xray";
    row.addEventListener("click", () => { activeId = p.id; persist(); renderProfiles(); });
    row.querySelector(".remove")!.addEventListener("click", (e) => {
      e.stopPropagation();
      if (connected && activeId === p.id) return alert("Сначала отключитесь от этого сервера.");
      profiles = profiles.filter(x => x.id !== p.id);
      subscriptions = subscriptions.map(s => ({ ...s, profileIds: s.profileIds.filter(id => id !== p.id) }));
      if (activeId === p.id) activeId = profiles[0]?.id || "";
      persist(); renderProfiles(); renderSubscriptions();
    });
    host.append(row);
  });
}
function renderSubscriptions() {
  const host = $("subscriptions");
  host.innerHTML = "";
  subscriptions.forEach(sub => {
    const row = document.createElement("div");
    row.className = "subscription-row";
    const info = document.createElement("div");
    info.className = "subscription-meta";
    const title = document.createElement("b");
    title.textContent = sub.name;
    const details = document.createElement("small");
    details.textContent = `${sub.profileIds.length} серверов · обновлено ${new Date(sub.updatedAt).toLocaleString()}`;
    info.append(title, details);
    const actions = document.createElement("div");
    actions.className = "subscription-actions";
    const refresh = document.createElement("button");
    refresh.textContent = "Обновить";
    refresh.addEventListener("click", () => loadSubscription(sub.url, sub.name));
    const remove = document.createElement("button");
    remove.textContent = "Удалить";
    remove.className = "sub-remove";
    remove.addEventListener("click", () => {
      if (connected && profiles.some(p => p.id === activeId && p.subscriptionId === sub.id)) {
        return alert("Сначала отключитесь от сервера этой подписки.");
      }
      const removedIds = new Set(sub.profileIds);
      profiles = profiles.filter(p => !removedIds.has(p.id));
      subscriptions = subscriptions.filter(s => s.id !== sub.id);
      if (removedIds.has(activeId)) activeId = profiles[0]?.id || "";
      persist(); renderProfiles(); renderSubscriptions();
    });
    actions.append(refresh, remove);
    row.append(info, actions);
    host.append(row);
  });
}
function selected() { return profiles.find(p => p.id === activeId); }
function setSubscriptionMessage(message: string, error = false) {
  const el = $("subscription-message");
  el.textContent = message;
  el.classList.toggle("error", error);
}
async function loadSubscription(url: string, requestedName = "") {
  const button = $("import-subscription") as HTMLButtonElement;
  const input = $("subscription-url") as HTMLInputElement;
  const nameInput = $("subscription-name") as HTMLInputElement;
  const trimmedUrl = url.trim();
  if (!trimmedUrl) return setSubscriptionMessage("Вставьте HTTPS-ссылку на подписку.", true);
  try {
    const parsed = new URL(trimmedUrl);
    if (parsed.protocol !== "https:") throw new Error("Разрешены только HTTPS-ссылки.");
  } catch (e) { return setSubscriptionMessage(String(e), true); }

  button.disabled = true;
  setSubscriptionMessage("Загружаю подписку и проверяю VLESS-серверы…");
  try {
    const result = await invoke<SubscriptionResponse>("fetch_subscription", { url: trimmedUrl });
    if (!result.profiles?.length) throw new Error("В подписке не найдено поддерживаемых VLESS-серверов.");
    let sub = subscriptions.find(s => s.url === trimmedUrl);
    const subId = sub?.id || crypto.randomUUID();
    const previous = profiles.filter(p => p.subscriptionId === subId);
    const imported: Profile[] = result.profiles.map((item, index) => {
      const old = previous.find(p => p.link === item.link);
      return {
        id: old?.id || crypto.randomUUID(),
        name: item.name || `Сервер ${index + 1}`,
        link: item.link,
        subscriptionId: subId
      };
    });
    const retainedIds = new Set(imported.map(p => p.id));
    const activeWasFromThisSub = previous.some(p => p.id === activeId);
    profiles = profiles.filter(p => p.subscriptionId !== subId).concat(imported);
    if (activeWasFromThisSub && !retainedIds.has(activeId)) activeId = imported[0]?.id || profiles[0]?.id || "";
    const displayName = requestedName.trim() || nameInput.value.trim() || sub?.name || new URL(trimmedUrl).hostname;
    const updated: Subscription = {
      id: subId,
      name: displayName,
      url: trimmedUrl,
      profileIds: imported.map(p => p.id),
      updatedAt: Date.now()
    };
    subscriptions = sub
      ? subscriptions.map(s => s.id === subId ? updated : s)
      : [...subscriptions, updated];
    persist();
    renderProfiles();
    renderSubscriptions();
    input.value = "";
    nameInput.value = "";
    setSubscriptionMessage(`Загружено серверов: ${imported.length}. Подписка сохранена — её можно обновлять кнопкой рядом.`);
  } catch (e) {
    setSubscriptionMessage(String(e), true);
  } finally { button.disabled = false; }
}

$("add").addEventListener("click", () => $("link").focus());
$("import-subscription").addEventListener("click", () => {
  loadSubscription(($("subscription-url") as HTMLInputElement).value);
});
$("subscription-url").addEventListener("keydown", (e) => {
  if ((e as KeyboardEvent).key === "Enter") loadSubscription(($("subscription-url") as HTMLInputElement).value);
});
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
renderProfiles();
renderSubscriptions();
initialize();
