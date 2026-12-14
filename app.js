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
