const $ = (selector) => document.querySelector(selector);
const TOKEN_KEY = "independent-ai-core-session-token";
const CONVERSATION_KEY = "independent-ai-core-conversation";
let conversationId = sessionStorage.getItem(CONVERSATION_KEY) || "";

function token() { return $("#api-token").value.trim(); }
function note(selector, message) { $(selector).textContent = message; }
function addBubble(kind, message, meta = "") {
  const log = $("#chat-log");
  const empty = log.querySelector(".empty");
  if (empty) empty.remove();
  const bubble = document.createElement("div");
  bubble.className = `bubble ${kind}`;
  const body = document.createElement("div");
  body.textContent = message;
  bubble.append(body);
  if (meta) {
    const small = document.createElement("small");
    small.textContent = meta;
    bubble.append(small);
  }
  log.append(bubble);
  log.scrollTop = log.scrollHeight;
}
async function request(path, options = {}) {
  if (!token()) throw new Error("أدخل رمز الوصول المحلي أولاً.");
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token()}`);
  if (options.json !== undefined) {
    headers.set("Content-Type", "application/json");
    options.body = JSON.stringify(options.json);
    delete options.json;
  }
  const response = await fetch(path, { ...options, headers });
  let payload = {};
  try { payload = await response.json(); } catch { /* handled below */ }
  if (!response.ok) throw new Error(payload?.error?.message || `فشل الطلب (HTTP ${response.status}).`);
  return payload;
}
async function refreshHealth() {
  const dot = $("#health-dot");
  try {
    const response = await fetch("/healthz", { cache: "no-store" });
    if (!response.ok) throw new Error("الخادم غير متاح");
    const data = await response.json();
    dot.className = "dot good";
    $("#health-label").textContent = "النواة تعمل";
    $("#providers").textContent = data.providers_configured?.length ? data.providers_configured.join("، ") : "لا يوجد مزود";
    $("#inference").textContent = data.capabilities?.model_inference ? "متاح حسب الإعداد" : "غير متاح";
    $("#persistence").textContent = data.capabilities?.persistent_conversations ? "مفعّلة" : "غير مفعّلة";
    $("#semantic").textContent = data.capabilities?.semantic_retrieval ? "متاح" : "بحث حرفي فقط";
    note("#connection-note", "تم الوصول إلى الخادم المحلي. افحص حالة المزود قبل تجربة التوليد.");
  } catch (error) {
    dot.className = "dot bad";
    $("#health-label").textContent = "تعذر الاتصال";
    note("#connection-note", error.message);
  }
}
function showResults(container, items, render) {
  const root = $(container);
  root.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "لا توجد نتائج مطابقة.";
    root.append(empty);
    return;
  }
  for (const item of items) root.append(render(item));
}
function resultCard(title, text, meta, onDelete) {
  const card = document.createElement("article");
  card.className = "result-item";
  const header = document.createElement("div");
  header.className = "result-actions";
  const heading = document.createElement("strong");
  heading.textContent = title;
  const details = document.createElement("span");
  details.className = "result-meta";
  details.textContent = meta || "";
  header.append(heading, details);
  card.append(header);
  if (text) {
    const body = document.createElement("p");
    body.textContent = text;
    card.append(body);
  }
  if (onDelete) {
    const actions = document.createElement("div");
    actions.className = "result-actions";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button danger";
    button.textContent = "حذف";
    button.addEventListener("click", onDelete);
    actions.append(button);
    card.append(actions);
  }
  return card;
}
async function loadMemories() {
  const query = $("#memory-query").value.trim();
  if (query.length < 2) {
    note("#connection-note", "أدخل كلمتين على الأقل للبحث الحرفي في الذكريات.");
    return;
  }
  try {
    const data = await request(`/v1/memories?q=${encodeURIComponent(query)}`);
    showResults("#memory-results", data.memories || [], (item) => resultCard(item.content, "", (item.tags || []).join(" · "), async () => {
      if (!confirm("حذف هذه الذكرى نهائياً؟")) return;
      try { await request(`/v1/memories/${encodeURIComponent(item.id)}`, { method: "DELETE" }); await loadMemories(); }
      catch (error) { note("#connection-note", error.message); }
    }));
  } catch (error) { note("#connection-note", error.message); }
}
async function loadKnowledge() {
  const query = $("#knowledge-query").value.trim();
  try {
    const data = await request(query ? `/v1/knowledge?q=${encodeURIComponent(query)}` : "/v1/knowledge");
    if (query) {
      showResults("#knowledge-results", data.chunks || [], (item) => resultCard(item.title, item.content, `مقطع ${item.chunk_index + 1}`));
    } else {
      showResults("#knowledge-results", data.documents || [], (item) => resultCard(item.title, item.mime_type, item.status, async () => {
        if (!confirm("حذف هذا المرجع ومقاطع المعرفة التابعة له؟")) return;
        try { await request(`/v1/knowledge/${encodeURIComponent(item.id)}`, { method: "DELETE" }); await loadKnowledge(); }
        catch (error) { note("#connection-note", error.message); }
      }));
    }
  } catch (error) { note("#connection-note", error.message); }
}

$("#api-token").value = sessionStorage.getItem(TOKEN_KEY) || "";
$("#refresh-health").addEventListener("click", refreshHealth);
$("#connect").addEventListener("click", async () => {
  if (!token()) { note("#connection-note", "أدخل رمز الوصول أولاً."); return; }
  sessionStorage.setItem(TOKEN_KEY, token());
  await refreshHealth();
  await Promise.all([loadMemoriesIfQuery(), loadKnowledge()]);
  note("#connection-note", "تم حفظ الرمز في جلسة المتصفح الحالية فقط.");
});
function loadMemoriesIfQuery() {
  return $("#memory-query").value.trim().length >= 2 ? loadMemories() : Promise.resolve();
}
$("#disconnect").addEventListener("click", () => {
  sessionStorage.removeItem(TOKEN_KEY);
  $("#api-token").value = "";
  note("#connection-note", "تم مسح الرمز من جلسة المتصفح.");
});
document.querySelectorAll(".tab").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((item) => item.classList.toggle("active", item === button));
  document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.toggle("hidden", panel.id !== `tab-${button.dataset.tab}`));
}));
$("#chat-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = $("#chat-message").value.trim();
  if (!message) return;
  addBubble("user", message);
  $("#chat-message").value = "";
  const send = event.submitter || event.currentTarget.querySelector("button[type=submit]");
  send.disabled = true;
  try {
    const data = await request("/v1/chat", { method: "POST", json: { message, ...(conversationId ? { conversation_id: conversationId } : {}) } });
    conversationId = data.conversation_id || conversationId;
    if (conversationId) sessionStorage.setItem(CONVERSATION_KEY, conversationId);
    addBubble("assistant", data.reply, `${data.provider || "مزود غير معروف"} · ${data.model || ""} · ${data.persistence || "غير محفوظ"}`);
    note("#chat-note", "اكتملت الاستجابة من المزود المحدد.");
  } catch (error) {
    addBubble("error", error.message);
    note("#chat-note", "إذا ظهرت رسالة عدم وجود مزود، فهذا يعني أن الذاكرة والواجهة تعملان لكن التوليد غير مهيأ.");
  } finally { send.disabled = false; }
});
$("#memory-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const content = $("#memory-content").value.trim();
  const tags = $("#memory-tags").value.split(",").map((value) => value.trim()).filter(Boolean).slice(0, 10);
  try {
    await request("/v1/memories", { method: "POST", json: { content, tags } });
    $("#memory-content").value = "";
    note("#connection-note", "حُفظت الذكرى محلياً.");
    const firstWord = content.split(/\s+/)[0] || "";
    $("#memory-query").value = firstWord.length >= 2 ? firstWord : "";
    await loadMemoriesIfQuery();
  } catch (error) { note("#connection-note", error.message); }
});
$("#memory-search").addEventListener("click", loadMemories);
$("#knowledge-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = $("#document-file").files[0];
  if (!file) return;
  if (file.size > 100000) { note("#connection-note", "الحد الحالي للملف النصي 100 كيلوبايت."); return; }
  try {
    const text = await file.text();
    await request("/v1/knowledge", { method: "POST", json: { title: $("#document-title").value.trim() || file.name, text } });
    $("#document-file").value = "";
    $("#document-title").value = "";
    note("#connection-note", "أُضيف المرجع النصي إلى قاعدة المعرفة المحلية.");
    $("#knowledge-query").value = "";
    await loadKnowledge();
  } catch (error) { note("#connection-note", error.message); }
});
$("#knowledge-search").addEventListener("click", loadKnowledge);
$("#knowledge-list").addEventListener("click", () => { $("#knowledge-query").value = ""; loadKnowledge(); });
refreshHealth();