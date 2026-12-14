const form = document.querySelector("#chat-form");
const messages = document.querySelector("#messages");
const question = document.querySelector("#question");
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
let threadPrefix;
const archiveButton = document.querySelector('[data-page="archive"]');
let session = null;
const encoder = new TextEncoder();

async function seal(key, id, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(id) }, key, encoder.encode(JSON.stringify(value))
  ));
  let raw = "";
  for (let start = 0; start < bytes.length; start += 8192) {
    raw += String.fromCharCode(...bytes.subarray(start, start + 8192));
  }
  return { iv: [...iv], data: btoa(raw) };
}

async function unseal(key, id, record) {
  const bytes = Uint8Array.from(atob(record.data), char => char.charCodeAt(0));
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(record.iv), additionalData: encoder.encode(id) }, key, bytes
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

const mobileChat = matchMedia("(max-width: 720px), (pointer: coarse) and (max-height: 540px)");
const page = document.body;
function sizeComposer() {
  question.style.height = "";
  if (!question.clientWidth) return;
  question.style.height = "auto";
  question.style.height = question.scrollHeight + "px";
}
function fitChat() {
  if (!session || !page.classList.contains("chat-open")) return;
  const viewport = window.visualViewport;
  const height = viewport?.height ?? innerHeight;
  const atEnd = messages.scrollHeight - messages.clientHeight - messages.scrollTop < 32;
  page.style.setProperty("--available", height + "px");
  page.style.setProperty("--pan", (viewport?.offsetTop ?? 0) + "px");
  page.classList.toggle("compact", height < 475);
  sizeComposer();
  if (atEnd) messages.scrollTop = messages.scrollHeight;
}
function enterChat() {
  if (!session) return;
  page.classList.add("session-open", "chat-open");
  fitChat();
}
byId("to-stage").onclick = () => { stopVoice(); page.classList.remove("chat-open"); };
byId("resume").onclick = enterChat;
const campus = document.querySelector(".campus");
const home = byId("home");
const loginForm = byId("account-form");
const loginError = byId("login-error");
const submitAccount = byId("account-submit");
let mode = "register";
let generation = 0;
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("robo-account") : null;
async function api(action, data = {}) {
  const response = await fetch("/api/" + action, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "İşlem tamamlanamadı.");
  return value;
}

function choose(next) {
  mode = next;
  const signup = mode === "register", reset = mode === "reset";
  byId("register").setAttribute("aria-pressed", String(signup));
  byId("login").setAttribute("aria-pressed", String(mode === "login"));
  byId("home-title").textContent = signup ? "Hesabını oluştur" : reset ? "Şifreni yenile" : "Tekrar hoş geldin";
  byId("home-hint").textContent = signup ? "Adın ve soyadın öğretmeninin kayıt listesinde görünür. Giriş için kullanıcı adını kullan."
    : reset ? "Kayıt olurken aldığın kişisel kurtarma kodunu gir. Sınıf kodu burada geçmez." : "Kayıtlı hesabınla devam et.";
  byId("person-fields").hidden = !signup;
  for (const input of byId("person-fields").querySelectorAll("input")) input.disabled = !signup;
  byId("code-wrap").hidden = mode === "login";
  byId("invite").required = mode !== "login";
  byId("pass").autocomplete = mode === "login" ? "current-password" : "new-password";
  byId("pass-label").textContent = reset ? "Yeni şifre" : "Şifre";
  byId("code-label").textContent = reset ? "Kişisel kurtarma kodu" : "Güvenlik kodu";
  byId("invite").placeholder = reset ? "Kurtarma kodun" : "Öğretmeninin verdiği kod";
  byId("pass").value = byId("invite").value = loginError.textContent = "";
  submitAccount.textContent = signup ? "Hesabımı oluştur" : reset ? "Şifreyi yenile" : "Giriş yap";
  byId("forgot").hidden = mode !== "login";
}
for (const id of ["register", "login", "forgot"]) {
  byId(id).onclick = () => choose(id === "forgot" ? "reset" : id);
}

function clearAccount() {
  resetVoice();
  mic.disabled = false;
  generation++;
  session = null;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  for (const f of document.forms) f.reset();
  page.classList.remove("chat-open","session-open","compact");
  campus.hidden = true;
  home.hidden = false;
  threads.clear();
  history = [];
  activeThread = null;
  byId("threads").replaceChildren();
  messages.replaceChildren();
  for (const id of ["password-notice","password-error","recovery-value","who","status"]) byId(id).textContent = "";
  button.disabled = question.disabled = true;
  archiveButton.disabled = false;
  profile = standard;
  applyProfile();
  choose("login");
}
async function startAccount(account) {
  const pending = ++generation;
  const raw = Uint8Array.from(account.key.match(/../g), pair => parseInt(pair,16));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt","decrypt"]);
  const prefix = "robo.account." + account.id + ".";
  const loaded = new Map();
  let failed = false;
  for (const id of Object.keys(localStorage)) {
    if (!id.startsWith(prefix)) continue;
    try { loaded.set(id, await unseal(key,id,readLocal(id))); } catch { failed = true; }
  }
  if (pending !== generation) return;
  threadPrefix = prefix;
  session = { id: account.id, key };
  threads.clear();
  for (const [id,item] of loaded) threads.set(id,item);
  profile = readLocal("robo.profile." + session.id) || standard;
  applyProfile();
  loginForm.reset();
  home.hidden = true;
  campus.hidden = false;
  byId("who").textContent = account.name + (account.demo ? " · EVREN ayarı gerekli" : " · EVREN’e kişisel bilgi gönderme");
  question.disabled = button.disabled = false;
  enterChat();
  openThread(null);
  if (failed) status.textContent = "Bazı sohbetler açılamadı. Kayıtlar silinmedi.";
  if (account.recovery) {
    byId("recovery-value").textContent = account.recovery;
    byId("recovery").showModal();
  }
}
byId("recovery").oncancel = event => event.preventDefault();
byId("recovery-done").onclick = () => {
  byId("recovery-value").textContent = "";
  byId("recovery").close();
};
loginForm.onsubmit = async event => {
  event.preventDefault();
  if (submitAccount.disabled) return;
  submitAccount.disabled = true;
  loginError.textContent = "";
  try {
    const details = {name: byId("username").value, password: byId("pass").value, code: byId("invite").value};
    if (mode === "register") {
      details.first_name = byId("first-name").value;
      details.last_name = byId("last-name").value;
    }
    const account = await api(mode, details);
    channel?.postMessage("changed");
    await startAccount(account);
  } catch (error) {
    loginError.textContent = error.message;
  } finally {
    submitAccount.disabled = false;
  }
};
async function logout() {
  clearAccount();
  submitAccount.disabled = true;
  try {
    await api("logout");
    channel?.postMessage("changed");
  } catch {
    loginError.textContent = "Çıkış doğrulanamadı. Bağlantını kontrol edip sayfayı yenile ve tekrar çıkış yap.";
  } finally { submitAccount.disabled = false; }
}
byId("stage-lock").onclick = byId("chat-lock").onclick = logout;
if (channel) channel.onmessage = () => clearAccount();
window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
async function restore() {
  try {
    const account = await api("session");
    if (!account.guest) await startAccount(account);
  } catch { loginError.textContent = "Oturum açılamadı. Bağlantını ve tarayıcı depolama iznini kontrol et."; }
  finally { submitAccount.disabled = false; }
}

const vaultId = "robo.vault.v1";
async function deriveKey(password, salt, exportable = false) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: new Uint8Array(salt), iterations: 600000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, exportable, ["encrypt", "decrypt"]
  );
}


async function openVaultKey(password, record, exportable = false) {
  const wrappingKey = await deriveKey(password, record.salt, exportable);
  const payload = await unseal(wrappingKey, vaultId, record);
  if (payload === "Robo Minik") return wrappingKey;
  if (payload?.version !== 2 || !Array.isArray(payload.key) || payload.key.length !== 32) throw new Error();
  return crypto.subtle.importKey("raw", new Uint8Array(payload.key), "AES-GCM", exportable, ["encrypt", "decrypt"]);
}


const legacyDialog = byId("legacy-dialog");
byId("legacy-open").onclick = () => {
  byId("legacy-form").reset();
  byId("legacy-error").textContent = "";
  legacyDialog.showModal();
};
legacyDialog.onclose = () => byId("legacy-form").reset();
byId("legacy-form").onsubmit = async event => {
  event.preventDefault();
  const owner = session;
  const submit = byId("legacy-submit");
  if (!owner || submit.disabled) return;
  submit.disabled = true;
  const active = () => owner === session && legacyDialog.open;
  const errorBox = byId("legacy-error");
  errorBox.textContent = "Eski sohbetlerin kontrol ediliyor…";
  try {
    const key = await openVaultKey(byId("legacy-password").value, readLocal(vaultId));
    let count = 0;
    for (const oldId of Object.keys(localStorage)) {
      if (!oldId.startsWith("robo.private.")) continue;
      const thread = await unseal(key, oldId, readLocal(oldId));
      if (!active()) return;
      const next = threadPrefix + "import." + oldId.slice("robo.private.".length);
      if (localStorage.getItem(next)) continue;
      const encrypted = await seal(owner.key, next, thread);
      if (!active()) return;
      localStorage.setItem(next, JSON.stringify(encrypted));
      threads.set(next, thread);
      count++;
    }
    if (!active()) return;
    byId("password-notice").textContent = count ? count + " sohbet aktarıldı." : "Yeni aktarılacak sohbet yok.";
    renderThreads();
    legacyDialog.close();
  } catch (error) {
    if (active()) errorBox.textContent = error.name === "OperationError" ? "Eski parola yanlış veya sohbet açılamadı." : "Aktarım tamamlanamadı. Eski kayıtlar korunuyor.";
  } finally { submit.disabled = false; }
};

const admin = byId("admin");
let adminTimer;
let adminAttempt = 0;
function renderRoster(users) {
  byId("rows").replaceChildren();
  byId("count").textContent = users.length + " kayıtlı kullanıcı";
  for (const item of users) {
    const row = byId("rows").insertRow();
    const fullName = [item.first_name,item.last_name].filter(Boolean).join(" ");
    row.insertCell().textContent = fullName || "Belirtilmedi";
    row.insertCell().textContent = item.name;
    row.insertCell().textContent = new Date(item.created * 1000).toLocaleDateString("tr-TR");
    const cell = row.insertCell();
    for (const [action, label] of [["update","Düzenle"],["password","Şifreyi değiştir"],["delete","Kaydı sil"]]) {
      const control = document.createElement("button");
      control.textContent = label;
      control.dataset.action = action;
      control.setAttribute("aria-label", item.name + " · " + label);
      control.onclick = () => action === "password" ? editStudent(item,fullName) : manageStudent(item,fullName,action);
      cell.append(control);
    }
  }
}

const recordDialog = byId("record-dialog");
const recordForm = byId("record-form");
let recordTask;
function resetRecord() {
  recordTask = null;
  recordForm.reset();
  byId("record-name").textContent = byId("record-error").textContent = "";
}
recordDialog.onclose = resetRecord;
function manageStudent(item, fullName, action) {
  resetRecord();
  recordTask = {item,action};
  const deleting = action === "delete";
  byId("admin-notice").textContent = "";
  byId("record-title").textContent = deleting ? "Öğrenci kaydını sil" : "Öğrenci bilgilerini düzenle";
  byId("record-name").textContent = fullName + " (@" + item.name + ")";
  byId("record-edit").hidden = byId("record-edit").disabled = deleting;
  byId("record-delete").hidden = byId("record-delete").disabled = !deleting;
  byId("record-first").value = item.first_name;
  byId("record-last").value = item.last_name;
  byId("record-username").value = item.name;
  byId("record-save").textContent = deleting ? "Kaydı kalıcı olarak sil" : "Değişiklikleri kaydet";
  byId("record-save").classList.toggle("danger", deleting);
  recordDialog.showModal();
  byId(deleting ? "record-confirm" : "record-first").focus();
}
recordForm.onsubmit = async event => {
  event.preventDefault();
  const task = recordTask;
  const save = byId("record-save");
  if (!task || !admin.open || save.disabled) return;
  const {item,action} = task;
  const error = byId("record-error");
  const fields = {id:item.uid, name:item.name, code:byId("record-code").value.trim()};
  if (action === "delete") {
    fields.confirm = byId("record-confirm").value;
    if (fields.confirm !== item.name) {
      error.textContent = "Kullanıcı adını @ işareti olmadan aynen yaz.";
      return;
    }
  } else {
    fields.first_name = byId("record-first").value;
    fields.last_name = byId("record-last").value;
    fields.username = byId("record-username").value;
  }
  save.disabled = true;
  error.textContent = "";
  try {
    const {users} = await api("student-" + action, fields);
    if (task !== recordTask || !admin.open) return;
    renderRoster(users);
    recordDialog.close();
    byId("admin-notice").textContent = action === "delete" ? "@" + item.name + " kaydı silindi." : "Öğrenci bilgileri güncellendi.";
    admin.scrollTop = 0;
  } catch (problem) {
    if (recordTask === task) error.textContent = problem.message;
  } finally { save.disabled = false; }
};
const studentDialog = byId("student-dialog");
const studentForm = byId("student-form");
let selectedStudent = null;
function clearStudent() {
  selectedStudent = null;
  studentForm.reset();
  byId("student-error").textContent = byId("student-name").textContent = "";
}
studentDialog.onclose = clearStudent;
function editStudent(item, fullName) {
  clearStudent();
  selectedStudent = item;
  byId("student-name").textContent = fullName ? fullName + " (@" + item.name + ")" : "@" + item.name;
  byId("admin-notice").textContent = "";
  studentDialog.showModal();
  byId("student-check").focus();
}
studentForm.onsubmit = async event => {
  event.preventDefault();
  const item = selectedStudent;
  const save = byId("student-save");
  const errorBox = byId("student-error");
  if (!item || save.disabled || !admin.open) return;
  const password = byId("student-new").value;
  const confirm = byId("student-repeat").value;
  if (password !== confirm) {
    errorBox.textContent = "Yeni şifreler eşleşmiyor.";
    return;
  }
  save.disabled = true;
  errorBox.textContent = "";
  try {
    await api("student-password", {id:item.uid, name:item.name, code:byId("student-check").value.trim(), password, confirm});
    if (!admin.open || selectedStudent !== item) return;
    studentDialog.close();
    byId("admin-notice").textContent = "@" + item.name + " için şifre değiştirildi. Öğrenci yeni şifresiyle giriş yapabilir.";
    admin.scrollTop = 0;
  } catch (error) {
    if (selectedStudent === item) errorBox.textContent = error.message;
  } finally { save.disabled = false; }
};
function clearRoster() {
  recordDialog.close();
  resetRecord();
  studentDialog.close();
  clearStudent();
  adminAttempt++;
  clearTimeout(adminTimer);
  byId("admin-change").reset();
  byId("admin-settings").open = false;
  byId("admin-notice").textContent = byId("admin-change-error").textContent = "";
  byId("admin-form").reset();
  byId("admin-form").hidden = false;
  byId("roster").hidden = true;
  byId("admin-error").textContent = byId("count").textContent = "";
  byId("rows").replaceChildren();
}
byId("admin-open").onclick = () => { clearRoster(); admin.showModal(); };
admin.onclose = clearRoster;
document.addEventListener("visibilitychange", () => {
  if (document.hidden && admin.open) admin.close();
});
byId("admin-form").onsubmit = async event => {
  event.preventDefault();
  const attempt = ++adminAttempt;
  const code = byId("admin-code").value.trim();
  byId("admin-code").value = "";
  try {
    const {users} = await api("admin", {code});
    if (attempt !== adminAttempt || !admin.open) return;
    byId("admin-notice").textContent = "";
    byId("admin-form").hidden = true;
    byId("roster").hidden = false;
    renderRoster(users);
    adminTimer = setTimeout(() => admin.close(), 180000);
  } catch (error) { if (attempt === adminAttempt) byId("admin-error").textContent = error.message; }
};

byId("admin-change").onsubmit = async event => {
  event.preventDefault();
  const attempt = ++adminAttempt;
  const save = byId("admin-save");
  const errorBox = byId("admin-change-error");
  const password = byId("admin-new").value;
  const confirm = byId("admin-repeat").value;
  if (password !== confirm) {
    errorBox.textContent = "Yeni kodlar eşleşmiyor.";
    return;
  }
  save.disabled = true;
  errorBox.textContent = "";
  try {
    await api("admin-password", {code: byId("admin-old").value.trim(), password, confirm});
    if (attempt !== adminAttempt || !admin.open) return;
    clearRoster();
    byId("admin-notice").textContent = "Yönetici kodu değiştirildi. Yeni kodunla giriş yap.";
    byId("admin-code").focus();
  } catch (error) {
    if (attempt === adminAttempt && admin.open) errorBox.textContent = error.message;
  } finally { save.disabled = false; }
};

const passwordPanel = byId("password-panel");
const passwordForm = byId("password-form");
byId("change-password").onclick = () => {
  passwordForm.reset();
  byId("password-error").textContent = byId("password-notice").textContent = "";
  passwordPanel.showModal();
};
passwordPanel.onclose = () => passwordForm.reset();
passwordForm.onsubmit = async event => {
  event.preventDefault();
  const owner = session;
  const password = byId("new-password").value;
  const errorBox = byId("password-error");
  if (password !== byId("confirm-password").value) {
    errorBox.textContent = "Yeni şifreler eşleşmiyor.";
    return;
  }
  byId("save-password").disabled = true;
  try {
    await api("password", {id: owner.id, current: byId("current-password").value, password});
    if (session !== owner) return;
    channel?.postMessage("changed");
    passwordPanel.close();
    byId("password-notice").textContent = "Şifren değiştirildi. Geçmişin korundu.";
  } catch (error) { errorBox.textContent = error.message; }
  finally { byId("save-password").disabled = false; }
};

const threads = new Map();
let activeThread = null;
let history = [];
let robotName = "Robo Minik";

// Render plain text, including replies saved before formatting was normalized.
function messageText(value) {
  return value
    .replace(/&#(x[0-9a-f]{1,6}|\d{1,7});/gi, (source, number) => {
      const point = Number(number.replace(/^x/i, "0x"));
      return point >= 32 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point) : source;
    })
    .replace(/\\([*#_\x60-])/g, "$1")
    .replace(/^\s*(?:-{3,}|_{3,}|\*{3,})\s*$/gm, "\n")
    .replace(/^[ \t]*#{1,6}[ \t]*/gm, "")
    .replace(/#{3,}|\*{2,}|_{2,}|\x60+/g, "")
    .replace(/^[ \t]*[-*][ \t]+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n").trim();
}
function spokenText(text) {
  return messageText(text)
    .replace(/https?:\/\/\S+/g, "bağlantı")
    .replace(/[0-9#*]\uFE0F?\u20E3/gu, " ")
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0E\uFE0F\u200D\u20E3\u{E0020}-\u{E007F}]/gu, " ")
    .replace(/(\d)\s*[xX×*]\s*(?=\d)/g, "$1 çarpı ")
    .replace(/=/g, " eşittir ")
    .replace(/[*#_•]+/g, " ").replace(/\s+/g, " ").trim();
}

let handsFree = false;
let nextListen = null;
let silentAttempts = 0;
function queueListen() {
  if (!handsFree || !voiceAllowed() || question.value.trim()) {
    stopVoice();
    return;
  }
  const epoch = voiceEpoch;
  voiceState("waiting", "Sıra sende…");
  // Wait for speaker audio to fade and for the message to finish saving.
  function resume() {
    if (epoch !== voiceEpoch || !handsFree) return;
    if (!voiceAllowed() || question.value.trim()) return stopVoice();
    if (button.disabled || synth.speaking) {
      nextListen = setTimeout(resume, 150);
      return;
    }
    startCapture();
  }
  nextListen = setTimeout(resume, 550);
}
function beginConversation() {
  stopVoice();
  handsFree = !!(Recognition && canSpeak && !question.value.trim());
  silentAttempts = 0;
  if (handsFree) setVoice(true);
  startCapture();
}

// Only a finalized transcript enters the chat request.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const synth = window.speechSynthesis;
const canSpeak = !!(synth && window.SpeechSynthesisUtterance);
const voiceStrip = byId("voice-strip");
const mic = byId("mic");
const voiceToggle = byId("voice-toggle");
let voiceEnabled = false;
let consented = false;
let capture = null;
let reading = null;
let voiceEpoch = 0;

function voiceState(state, title = "", detail = "") {
  const pinned = messages.scrollHeight - messages.clientHeight - messages.scrollTop < 36;
  voiceStrip.hidden = !state;
  voiceStrip.dataset.state = state;
  byId("voice-title").textContent = title;
  byId("voice-detail").textContent = detail;
  byId("voice-stop").textContent = state === "notice" ? "Kapat" : handsFree ? "Sohbeti bitir" : "Durdur";
  mic.setAttribute("aria-pressed", String(handsFree || state === "listening"));
  mic.title = handsFree || capture ? "Sesli sohbeti bitir" : "Mikrofonla konuş";
  mic.setAttribute("aria-label", mic.title);
  if (pinned) messages.scrollTop = messages.scrollHeight;
}
function voiceAllowed() {
  return session && !document.hidden && page.classList.contains("chat-open") && !document.querySelector("dialog[open]");
}
function stopVoice() {
  handsFree = false;
  cancelMedia();
}
function cancelMedia() {
  clearTimeout(nextListen);
  voiceEpoch++;
  const active = capture;
  capture = null;
  if (active) {
    clearTimeout(active.timer);
    active.rec.abort();
    question.readOnly = false;
    button.disabled = !session;
  }
  if (reading) {
    clearTimeout(reading.timer);
    reading = null;
    synth.cancel();
  }
  voiceState("");
}
function resetVoice() {
  stopVoice();
  consented = false;
  setVoice(false);
}
function setVoice(on) {
  voiceEnabled = canSpeak && on;
  voiceToggle.setAttribute("aria-pressed", String(voiceEnabled));
  voiceToggle.title = voiceEnabled ? "Sesli yanıtları kapat" : "Sesli yanıtları aç";
}
function speechFailed() {
  stopVoice();
  voiceState("notice", "Seslendirme başlatılamadı", "Cihazındaki Türkçe ses ayarlarını kontrol et. Yanıtın altındaki Dinle düğmesini deneyebilirsin.");
}
function speak(text, resume = false) {
  if (!canSpeak || !voiceAllowed()) return stopVoice();
  if (resume) cancelMedia();
  else stopVoice();
  const clean = spokenText(text);
  const chunks = clean.match(/.{1,155}(?:[.!?…](?=\s|$)|\s|$)|.{1,155}/gu) || [];
  const job = {timer:0};
  reading = job;
  function next() {
    if (job !== reading) return;
    if (!voiceAllowed()) return stopVoice();
    if (!chunks.length) {
      reading = null;
      if (resume && handsFree) queueListen();
      else voiceState("");
      return;
    }
    const utter = new SpeechSynthesisUtterance(chunks.shift().trim());
    job.utter = utter;
    utter.lang = "tr-TR";
    utter.rate = .98;
    const voices = synth.getVoices().filter(v => /^tr([-_]|$)/i.test(v.lang));
    if (voices.length) utter.voice = voices.find(v => v.localService) || voices[0];
    const live = () => reading === job && job.utter === utter;
    utter.onstart = () => {
      if (!live()) return;
      clearTimeout(job.timer);
      job.timer = setTimeout(() => { if (live()) speechFailed(); }, 65000);
      voiceState("speaking", robotName + " konuşuyor");
    };
    utter.onend = () => {
      if (!live()) return;
      clearTimeout(job.timer);
      next();
    };
    utter.onerror = () => { if (live()) speechFailed(); };
    job.timer = setTimeout(() => { if (live()) speechFailed(); }, 10000);
    try { synth.speak(utter); } catch { speechFailed(); }
  }
  voiceState("loading", "Ses hazırlanıyor…");
  next();
}
function startCapture() {
  if (!voiceAllowed() || button.disabled) return stopVoice();
  cancelMedia();
  if (question.value.trim()) {
    voiceState("notice","Yazdığın mesaj duruyor","Konuşmadan önce mesajını gönder veya temizle.");
    return;
  }
  if (!Recognition) {
    voiceState("notice","Ses tanıma kullanılamıyor","Bu tarayıcıda yazarak devam edebilir veya cihazının klavye mikrofonunu kullanabilirsin.");
    return;
  }
  const failure = reason => {
    stopVoice();
    voiceState("notice","Mikrofon durdu", reason);
  };
  try {
    const quiet = () => {
      if (handsFree && ++silentAttempts <= 2) {
        cancelMedia();
        queueListen();
      } else failure("Bir süre ses duyamadım. Devam etmek için mikrofona dokun.");
    };
    const rec = new Recognition();
    const job = {rec, timer:0, final:""};
    capture = job;
    rec.lang = "tr-TR";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = e => {
      if (capture !== job) return;
      const all = Array.from(e.results);
      job.final = all.filter(r => r.isFinal).map(r => r[0].transcript).join(" ").trim();
      voiceState("listening","Dinliyorum…", all.map(r => r[0].transcript).join(" "));
    };
    rec.onerror = e => {
      if (capture !== job) return;
      if (e.error === "no-speech") return quiet();
      const hints = {
        "not-allowed":"Tarayıcı ayarlarından bu siteye mikrofon izni ver.",
        "service-not-allowed":"Tarayıcında konuşma tanımaya izin verilmiyor.",
        "audio-capture":"Mikrofonu kontrol et ve tekrar dene.",
        "network":"Ses tanıma hizmetine ulaşılamadı. Bağlantını kontrol et.",
        "no-speech":"Ses duyamadım. Tekrar konuşabilir misin?"
      };
      failure(hints[e.error] || "Ses tanınamadı. Tekrar dene veya yazarak devam et.");
    };
    rec.onend = () => {
      if (capture !== job) return;
      clearTimeout(job.timer);
      capture = null;
      question.readOnly = false;
      button.disabled = !session;
      voiceState("");
      if (!voiceAllowed()) return stopVoice();
      if (!job.final) return quiet();
      silentAttempts = 0;
      if (job.final.length > question.maxLength) return failure("Soru çok uzun. Biraz daha kısa sor.");
      question.value = job.final;
      sizeComposer();
      form.requestSubmit();
    };
    question.blur();
    question.readOnly = true;
    button.disabled = true;
    voiceState("listening","Dinliyorum…","Konuşman bitince mesajın gönderilir.");
    job.timer = setTimeout(() => { if (capture === job) failure("Dinleme süresi doldu. Tekrar dene."); }, 45000);
    rec.start();
  } catch { failure("Mikrofon başlatılamadı. Tarayıcı izinlerini kontrol et."); }
}
mic.onclick = () => {
  if (capture || handsFree) return stopVoice();
  if (button.disabled) return;
  if (!consented && Recognition && !question.value.trim()) {
    stopVoice();
    byId("voice-intro").showModal();
  } else beginConversation();
};
byId("voice-start").onclick = () => {
  byId("voice-intro").close();
  consented = true;
  beginConversation();
};
voiceToggle.onclick = () => {
  stopVoice();
  if (!canSpeak) return voiceState("notice","Bu tarayıcı seslendirmeyi desteklemiyor.");
  setVoice(!voiceEnabled);
  voiceState("notice", voiceEnabled ? "Sesli yanıtlar açık" : "Sesli yanıtlar kapalı");
};
byId("voice-stop").onclick = stopVoice;
question.addEventListener("input", () => { if (handsFree) stopVoice(); });
window.addEventListener("pagehide", stopVoice);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopVoice(); });

function appendMessage(sender, text, kind) {
  const item = document.createElement("p");
  item.className = kind;
  const label = document.createElement("strong");
  const body = document.createElement("span");
  label.textContent = sender;
  body.textContent = messageText(text);
  item.append(label, body);
  if (kind === "reply" && canSpeak) {
    const replay = document.createElement("button");
    replay.type = "button";
    replay.className = "listen-reply";
    replay.textContent = "▷ Dinle";
    replay.onclick = () => { if (!capture) speak(text); };
    item.append(replay);
  }
  messages.append(item);
  messages.scrollTop = messages.scrollHeight;
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const text = question.value.trim();
  if (!text || button.disabled || !session) return;
  const owner = session;
  cancelMedia();
  const requestVoice = voiceEpoch;
  mic.disabled = !handsFree;
  if (handsFree) voiceState("waiting", robotName + " düşünüyor…");
  const current = { role: "user", content: text };
  button.disabled = true;
  question.value = "";
  sizeComposer();
  status.textContent = robotName + " yanıt hazırlıyor…";
  document.querySelector('[data-page="archive"]').disabled = true;
  appendMessage("Sen", text, "student");
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Robo-User": owner.id },
      body: JSON.stringify({ messages: [...history.slice(-8).map(message => ({
        role: message.role, content: message.content.slice(0, 8000),
      })), current] }),
    });
    const result = await response.json();
    if (session !== owner) return;
    if (response.status === 401) { clearAccount(); loginError.textContent = result.error; return; }
    if (!response.ok) throw new Error(result.error);
    appendMessage(robotName, result.answer, "reply");
    if (voiceEnabled && requestVoice === voiceEpoch && voiceAllowed()) speak(result.answer, handsFree);
    if (messages.lastElementChild.clientHeight > messages.clientHeight) {
      messages.scrollTop += messages.lastElementChild.getBoundingClientRect().top - messages.getBoundingClientRect().top - 12;
    }
    history = [...history, current, { role: "assistant", content: result.answer }];
    await saveThread(owner.key);
  } catch (error) {
    if (session !== owner) return;
    if (handsFree && requestVoice === voiceEpoch) stopVoice();
    const fallback = "Bağlantı kurulamadı. Biraz sonra yeniden dene.";
    appendMessage("Sistem", error instanceof TypeError ? fallback : error.message || fallback, "error");
    if (!question.value) question.value = text;
    sizeComposer();
  } finally {
    if (session !== owner) return;
    status.textContent = "";
    button.disabled = false;
    mic.disabled = false;
    document.querySelector('[data-page="archive"]').disabled = false;
    if (!handsFree && !mobileChat.matches && page.classList.contains("chat-open") && !document.querySelector("dialog[open]")) question.focus();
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
  if (!session || page.classList.contains("chat-open")) return;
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

async function saveThread(key) {
  if (!activeThread) activeThread = threadPrefix + crypto.randomUUID();
  const id = activeThread;
  const thread = { updated: Date.now(), messages: history };
  threads.set(id, thread);
  try {
    const record = await seal(key, id, thread);
    saveLocal(id, record);
  } catch {
    byId("save-warning").hidden = false;
  }
}

function openThread(id) {
  stopVoice();
  activeThread = id;
  history = threads.get(id)?.messages ?? [];
  messages.replaceChildren();
  if (!history.length) appendMessage(robotName, "Merhaba! Bugün neyi merak ediyorsun?", "reply");
  for (const message of history) {
    const mine = message.role === "user";
    appendMessage(mine ? "Sen" : robotName, message.content, mine ? "student" : "reply");
  }
  question.value = "";
  sizeComposer();
  byId("archive").close();
  messages.scrollTop = messages.scrollHeight;
}

function renderThreads() {
  if (!session) return;
  byId("legacy-open").hidden = !readLocal(vaultId);
  const list = byId("threads");
  list.replaceChildren();
  if (!threads.size) list.textContent = "Henüz kayıtlı sohbetin yok.";
  for (const [key, thread] of [...threads].sort((a, b) => b[1].updated - a[1].updated)) {
    const row = document.createElement("div");
    const open = document.createElement("button");
    const title = document.createElement("strong");
    const detail = document.createElement("small");
    title.textContent = messageText(thread.messages[0].content);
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
let profile = standard;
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
  byId("chat-title").textContent = robotName;
  mascot.setAttribute("aria-label", robotName);
  for (const label of document.querySelectorAll(".reply strong")) label.textContent = robotName;
  for (const image of [pose, document.querySelector(".avatar img"), document.querySelector(".voice-head")]) {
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
  saveLocal("robo.profile." + session.id, profile);
  byId("customize").close();
};
applyProfile();
restore();

for (const trigger of document.querySelectorAll("[data-page]")) {
  trigger.onclick = () => {
    stopVoice();
    held.clear();
    const page = byId(trigger.dataset.page);
    if (!session) return;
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


