const form = document.querySelector("#chat-form");
const messages = document.querySelector("#messages");
const question = document.querySelector("#question");
const access = document.querySelector("#access");
const accessField = document.querySelector("#access-field");
const button = document.querySelector("#send");
const status = document.querySelector("#status");
const byId = id => document.getElementById(id);
const installButton = byId("install-app");
const standalone = matchMedia("(display-mode: standalone)");
let installPrompt;
installButton.hidden = standalone.matches || navigator.standalone === true;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
});
window.addEventListener("appinstalled", () => {
  installButton.hidden = true;
  installPrompt = null;
});
installButton.onclick = async () => {
  if (!installPrompt) {
    byId("install-guide").showModal();
    return;
  }
  const prompt = installPrompt;
  installPrompt = null;
  try {
    await prompt.prompt();
    if ((await prompt.userChoice).outcome === "accepted") installButton.hidden = true;
  } catch {
    byId("install-guide").showModal();
  }
};
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {
    console.warn("Çevrimdışı açılış bu tarayıcıda kullanılamıyor.");
  });
}
const threadPrefix = "robo.chat.";
const threads = new Map();
let activeThread = null;
let history = [];
let robotName = "Robo Minik";

function showAccessField() {
  accessField.hidden = false;
  access.required = true;
}

fetch("/api/config").then(response => response.json()).then(config => {
  if (config.accessCode) showAccessField();
}).catch(() => {});

function appendMessage(sender, text, kind) {
  const item = document.createElement("p");
  item.className = kind;
  const label = document.createElement("strong");
  const body = document.createElement("span");
  label.textContent = sender;
  body.textContent = text;
  item.append(label, body);
  messages.append(item);
  messages.scrollTop = messages.scrollHeight;
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const text = question.value.trim();
  if (!text || button.disabled) return;
  const current = { role: "user", content: text };
  button.disabled = true;
  question.value = "";
  status.textContent = robotName + " yanıt hazırlıyor…";
  document.querySelector('[data-page="archive"]').disabled = true;
  appendMessage("Sen", text, "student");
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Robo-Access-Code": access.value.trim() },
      body: JSON.stringify({ messages: [...history.slice(-8).map(message => ({
        role: message.role, content: message.content.slice(0, 8000),
      })), current] }),
    });
    const result = await response.json();
    if (response.status === 403) showAccessField();
    if (!response.ok) throw new Error(result.error);
    appendMessage(robotName, result.answer, "reply");
    history = [...history, current, { role: "assistant", content: result.answer }];
    saveThread();
  } catch (error) {
    const fallback = "Bağlantı kurulamadı. Biraz sonra yeniden dene.";
    appendMessage("Sistem", error instanceof TypeError ? fallback : error.message || fallback, "error");
    if (!question.value) question.value = text;
  } finally {
    status.textContent = "";
    button.disabled = false;
    document.querySelector('[data-page="archive"]').disabled = false;
    if (!document.querySelector("dialog[open]") && (!access.required || access.value)) question.focus();
  }
});

question.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    if (!event.repeat && !button.disabled) form.requestSubmit();
  }
});

const playground = document.querySelector(".playground");
const mascot = document.querySelector(".mascot");
const shadow = document.querySelector(".shadow");
const pose = mascot.querySelector(".pose");
const arm = pose.querySelector(".arm");
const legs = pose.querySelectorAll(".leg");
const controls = document.querySelector(".controls");
const flyButton = controls.querySelector('[data-move="fly"]');
const keys = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  Space: "jump", KeyF: "fly", KeyE: "wave", KeyQ: "dance",
};
const held = new Map();
let x = 0;
let altitude = 0;
let targetHeight = 0;
let flying = false;
let jumping = 0;
let waving = 0;
let dancing = 0;
let stride = 0;
let lastFrame = 0;
let frame = 0;
let halfRange = 0;
let headroom = 0;
let speed = 0;

function wake() {
  if (!frame) frame = requestAnimationFrame(animateRobot);
}

function measureStage() {
  halfRange = Math.max(0, (playground.clientWidth - mascot.offsetWidth) / 2);
  headroom = Math.max(0, playground.clientHeight * .94 - mascot.offsetHeight);
  speed = Math.max(105, playground.clientWidth * .47);
  wake();
}
new ResizeObserver(measureStage).observe(playground);

function act(action) {
  if (action === "jump" && !flying && !altitude && !jumping) jumping = .74;
  if (action === "fly") {
    flying = !flying;
    jumping = 0;
    targetHeight = flying ? .8 : 0;
    flyButton.textContent = flying ? "İn" : "Uç";
    flyButton.setAttribute("aria-pressed", String(flying));
    controls.querySelector('[data-move="jump"]').disabled = flying;
  }
  if (action === "wave") waving = 1.6;
  if (action === "dance") dancing = 2.8;
  wake();
}

function animateRobot(now) {
  frame = 0;
  const dt = Math.min((now - lastFrame) / 1000, .04);
  lastFrame = now;
  const active = new Set(held.values());
  const direction = Number(active.has("right")) - Number(active.has("left"));
  const oldX = x;
  x = Math.max(-halfRange, Math.min(halfRange, x + direction * speed * dt));
  if (flying) {
    const vertical = Number(active.has("up")) - Number(active.has("down"));
    targetHeight = Math.max(.12, Math.min(.93, targetHeight + vertical * dt));
  }
  altitude += Math.sign(targetHeight - altitude) * Math.min(Math.abs(targetHeight - altitude), dt * 1.65);
  jumping = Math.max(0, jumping - dt);
  dancing = Math.max(0, dancing - dt);
  waving = Math.max(0, waving - dt);
  const jumpPhase = jumping / .74;
  const jump = 4 * jumpPhase * (1 - jumpPhase);
  const hover = flying ? .055 * Math.sin(now / 230) : 0;
  const lift = Math.max(0, altitude + hover + jump * .94);
  const walking = oldX !== x && !flying && !altitude && !jumping;
  if (walking) stride += dt * 12;
  const step = walking ? Math.sin(stride) : 0;
  const beat = Math.sin(dancing * Math.PI * 5);
  const bounce = Math.abs(step) * 2 + Math.abs(beat) * 5;
  const lean = beat * 10 + step * 2 + (flying ? direction * 5 : 0);
  const greeting = Math.sin(waving * Math.PI * 5) * 23;
  mascot.style.transform = "translate(calc(-50% + " + x + "px), " + (-headroom * lift) + "px)";
  shadow.style.transform = "translateX(calc(-50% + " + x + "px)) scale(" + (1 - lift * .42) + ")";
  pose.style.transform = "translateY(-" + bounce + "%) rotate(" + lean + "deg)";
  arm.style.transform = "rotate(" + (greeting + beat * 14 + step * 5) + "deg)";
  legs.forEach((leg, index) => {
    const swing = (index ? -1 : 1) * (step * 13 + beat * 9 + lift * 7);
    leg.style.transform = "rotate(" + swing + "deg)";
  });
  if (direction || flying || altitude || jumping || waving || dancing) wake();
}

document.addEventListener("keydown", event => {
  if (document.querySelector("dialog[open]")) return;
  const action = keys[event.code];
  if (!action || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  if (event.target.closest("input, textarea, [contenteditable], #messages, #chat-form")) return;
  if (event.code === "Space" && event.target.matches("button") && event.target.matches(":focus-visible")) return;
  event.preventDefault();
  if (event.repeat) return;
  held.set(event.code, action);
  act(action);
});
document.addEventListener("keyup", event => held.delete(event.code));
window.addEventListener("blur", () => held.clear());
controls.addEventListener("pointerdown", event => {
  const control = event.target.closest("button");
  if (!control || control.disabled || event.button !== 0) return;
  const action = control.dataset.move;
  if (action !== "left" && action !== "right") return;
  control.setPointerCapture(event.pointerId);
  held.set(event.pointerId, action);
  wake();
});
controls.addEventListener("lostpointercapture", event => held.delete(event.pointerId));
controls.addEventListener("click", event => {
  const control = event.target.closest("button");
  if (!control) return;
  const action = control.dataset.move;
  if (action === "left" || action === "right") {
    const tap = Symbol();
    held.set(tap, action);
    setTimeout(() => held.delete(tap), 130);
  }
  act(action);
  if (event.detail) control.blur();
});

function saveLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    byId("save-warning").hidden = true;
  } catch {
    byId("save-warning").hidden = false;
  }
}

function readLocal(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function saveThread() {
  const previous = activeThread && threads.get(activeThread);
  const stored = activeThread && readLocal(activeThread);
  // Keep both versions if another tab continued the same conversation.
  if (!activeThread || (stored && stored.updated !== previous?.updated)) {
    activeThread = threadPrefix + crypto.randomUUID();
  }
  const thread = { updated: Date.now(), messages: history };
  threads.set(activeThread, thread);
  saveLocal(activeThread, thread);
}

function openThread(id) {
  activeThread = id;
  history = threads.get(id)?.messages ?? [];
  messages.replaceChildren();
  if (!history.length) appendMessage(robotName, "Merhaba! Bugün neyi merak ediyorsun?", "reply");
  for (const message of history) {
    const mine = message.role === "user";
    appendMessage(mine ? "Sen" : robotName, message.content, mine ? "student" : "reply");
  }
  question.value = "";
  byId("archive").close();
  messages.scrollTop = messages.scrollHeight;
}

function renderThreads() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(threadPrefix)) continue;
      const thread = readLocal(key);
      if (!Array.isArray(thread?.messages) || !thread.messages.length ||
          thread.messages.length % 2 || !Number.isFinite(thread.updated)) continue;
      if (!thread.messages.every((message, index) =>
        typeof message?.content === "string" && message.role === (index % 2 ? "assistant" : "user"))) continue;
      if (threads.get(key)?.updated >= thread.updated || key === activeThread) continue;
      threads.set(key, thread);
    }
  } catch {
    byId("save-warning").hidden = false;
  }
  const list = byId("threads");
  list.replaceChildren();
  if (!threads.size) list.textContent = "Henüz kayıtlı sohbetin yok.";
  for (const [key, thread] of [...threads].sort((a, b) => b[1].updated - a[1].updated)) {
    const row = document.createElement("div");
    const open = document.createElement("button");
    const title = document.createElement("strong");
    const detail = document.createElement("small");
    title.textContent = thread.messages[0].content;
    detail.textContent = new Date(thread.updated).toLocaleString("tr-TR", {
      dateStyle: "medium", timeStyle: "short",
    }) + " · " + thread.messages.length + " mesaj";
    open.append(title, detail);
    open.onclick = () => openThread(key);
    const remove = document.createElement("button");
    remove.textContent = "Sil";
    remove.onclick = () => {
      if (!confirm("Bu sohbet bu tarayıcıdan silinsin mi?")) return;
      try {
        localStorage.removeItem(key);
      } catch {
        remove.textContent = "Silinemedi";
        return;
      }
      threads.delete(key);
      if (key === activeThread) openThread(null);
      renderThreads();
    };
    row.append(open, remove);
    list.append(row);
  }
}

byId("new-chat").onclick = () => openThread(null);
const standard = { name: "Robo Minik", color: "0", size: "1" };
let profile = readLocal("robo.profile") || standard;
const nickname = byId("nickname");
const color = byId("color");
const size = byId("size");
const previewImage = document.querySelector(".preview img");

function previewProfile(value) {
  nickname.value = value.name;
  color.value = value.color;
  size.value = value.size;
  updatePreview();
}

function updatePreview() {
  previewImage.style.filter = "hue-rotate(" + color.value + "deg)";
  previewImage.style.transform = "scale(" + size.value + ")";
}

function applyProfile() {
  robotName = profile.name;
  byId("robot-title").textContent = robotName;
  byId("chat-title").textContent = robotName + " ile sohbet";
  mascot.setAttribute("aria-label", robotName);
  for (const label of document.querySelectorAll(".reply strong")) label.textContent = robotName;
  for (const image of [pose, document.querySelector(".avatar img")]) {
    image.style.filter = "hue-rotate(" + profile.color + "deg)";
  }
  mascot.style.width = "min(66cqw, " + 61 * Number(profile.size) + "cqh, 550px)";
  measureStage();
}

byId("appearance").oninput = updatePreview;
byId("defaults").onclick = () => previewProfile(standard);
byId("appearance").onsubmit = event => {
  event.preventDefault();
  profile = { name: nickname.value.trim() || standard.name, color: color.value, size: size.value };
  applyProfile();
  saveLocal("robo.profile", profile);
  byId("customize").close();
};
applyProfile();

for (const trigger of document.querySelectorAll("[data-page]")) {
  trigger.onclick = () => {
    held.clear();
    const page = byId(trigger.dataset.page);
    if (page.id === "archive") renderThreads();
    if (page.id === "customize") previewProfile(profile);
    page.showModal();
  };
}
for (const close of document.querySelectorAll(".close")) {
  close.onclick = () => close.closest("dialog").close();
}

const mapPanel = byId("location-panel");
const mapResult = byId("map-result");
const mapFrame = mapResult.querySelector("iframe");
const locate = byId("locate");
const locationStatus = byId("location-status");
const shareStatus = byId("share-status");
let locationRequest = 0;
let mapLink = "";

function clearMap() {
  locationRequest++;
  mapResult.hidden = true;
  mapFrame.removeAttribute("src");
  for (const id of ["open-map", "whatsapp", "mail"]) byId(id).removeAttribute("href");
  mapLink = "";
  shareStatus.textContent = "";
  locationStatus.textContent = "";
  locate.disabled = false;
}

mapPanel.addEventListener("close", clearMap);
locate.onclick = () => {
  clearMap();
  if (!navigator.geolocation) {
    locationStatus.textContent = "Bu tarayıcıda konum kullanılamıyor.";
    return;
  }
  const request = locationRequest;
  locate.disabled = true;
  locationStatus.textContent = "Konum aranıyor…";
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (request !== locationRequest) return;
    locate.disabled = false;
    const { latitude, longitude, accuracy } = coords;
    const point = latitude.toFixed(6) + "," + longitude.toFixed(6);
    const radius = Math.max(.003, accuracy / 75000);
    const box = [longitude - radius, latitude - radius, longitude + radius, latitude + radius];
    mapFrame.src = "https://www.openstreetmap.org/export/embed.html?" +
      new URLSearchParams({ bbox: box.join(","), layer: "mapnik", marker: point });
    mapLink = "https://www.google.com/maps/search/?api=1&query=" + point;
    byId("open-map").href = mapLink;
    const text = encodeURIComponent("Konumum " + mapLink);
    byId("whatsapp").href = "https://wa.me/?text=" + text;
    byId("mail").href = "mailto:?subject=Konumum&body=" + text;
    byId("native-share").hidden = !navigator.share;
    locationStatus.textContent = "Tahmini doğruluk ±" + Math.ceil(accuracy) + " m";
    mapResult.hidden = false;
  }, error => {
    if (request !== locationRequest) return;
    locate.disabled = false;
    locationStatus.textContent = error.code === 1
      ? "Konum izni kapalı. Tarayıcının site ayarlarından konuma izin verip tekrar dene."
      : "Konum alınamadı. Cihazının konum ayarlarını kontrol edip tekrar dene.";
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
};

byId("copy-link").onclick = async () => {
  try {
    await navigator.clipboard.writeText(mapLink);
    shareStatus.textContent = "Bağlantı kopyalandı.";
  } catch {
    shareStatus.textContent = "Kopyalamak için Haritada aç bağlantısına basılı tut.";
  }
};
byId("native-share").onclick = async () => {
  try {
    await navigator.share({ title: "Konumum", url: mapLink });
  } catch (error) {
    if (error.name !== "AbortError") shareStatus.textContent = "Paylaşım açılamadı. Bağlantıyı kopyalayabilirsin.";
  }
};

