const form = document.querySelector("#chat-form");
const messages = document.querySelector("#messages");
const question = document.querySelector("#question");
const access = document.querySelector("#access");
const accessField = document.querySelector("#access-field");
const button = document.querySelector("#send");
const status = document.querySelector("#status");
let history = [];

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
  status.textContent = "Robo Minik yanıt hazırlıyor…";
  appendMessage("Sen", text, "student");
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Robo-Access-Code": access.value.trim() },
      body: JSON.stringify({ messages: [...history, current] }),
    });
    const result = await response.json();
    if (response.status === 403) showAccessField();
    if (!response.ok) throw new Error(result.error);
    appendMessage("Robo Minik", result.answer, "reply");
    history = [...history, current, { role: "assistant", content: result.answer.slice(0, 8000) }].slice(-8);
  } catch (error) {
    const fallback = "Bağlantı kurulamadı. Biraz sonra yeniden dene.";
    appendMessage("Sistem", error instanceof TypeError ? fallback : error.message || fallback, "error");
    if (!question.value) question.value = text;
  } finally {
    status.textContent = "";
    button.disabled = false;
    if (!access.required || access.value) question.focus();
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
