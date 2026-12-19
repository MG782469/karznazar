// KarzNazar UI. User text is only ever rendered with textContent — never as HTML,
// never as a link, never fetched. Only fixed official links are clickable.
import { analyze, parseCsv } from "./engine.js";
import { loadModel } from "./model.js";
import { UI, REASONS, OFFICIAL_LINKS, DEMOS } from "./i18n.js";

const $ = (s) => document.querySelector(s);
let lang = localStorage.getItem("kn-lang") || "hinglish";
let ctx = null;
let demoRows = {};
let last = null;
let speaking = false;

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const t = () => UI[lang];

async function loadJson(p) { const r = await fetch(p); if (!r.ok) throw new Error(p); return r.json(); }

async function init() {
  const [rules, directory, modelJson, csv] = await Promise.all([
    loadJson("data/rules.json"), loadJson("data/directory.json"),
    loadJson("data/model.json").catch(() => null), fetch("data/test-messages.csv").then((r) => r.text()),
  ]);
  ctx = { rules, directory, model: modelJson ? loadModel(modelJson) : null };
  for (const r of parseCsv(csv)) demoRows[r.id] = r.message;
  applyLang();
  bind();
  netStatus();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(netStatus).catch(() => {});
  }
}

function applyLang() {
  document.documentElement.lang = lang === "hi" ? "hi" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t()[el.dataset.i18n]; });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t()[el.dataset.i18nPh]; });
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  const demos = $("#demos");
  demos.replaceChildren(...DEMOS.map((d) => h("button", {
    type: "button", class: "chip", onclick: () => { $("#msg").value = demoRows[d.id]; $("#claim").value = ""; count(); run(); },
  }, d.tag[lang])));
  netStatus();
  if (last) render(last);
}

function bind() {
  document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => {
    lang = b.dataset.lang; localStorage.setItem("kn-lang", lang); stopSpeech(); applyLang();
  }));
  $("#form").addEventListener("submit", (e) => { e.preventDefault(); run(); });
  $("#clear").addEventListener("click", () => {
    $("#msg").value = ""; $("#claim").value = ""; last = null; stopSpeech(); count();
    $("#result").replaceChildren(emptyState()); $("#msg").focus();
  });
  $("#msg").addEventListener("input", count);
  window.addEventListener("online", netStatus);
  window.addEventListener("offline", netStatus);
}

function count() { $("#count").textContent = $("#msg").value.length; }

function netStatus() {
  const el = $("#netStatus");
  const ready = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!navigator.onLine) { el.textContent = "● " + t().offline; el.className = "net off"; }
  else if (ready) { el.textContent = "● " + t().offlineReady; el.className = "net ready"; }
  else { el.textContent = "● " + t().online; el.className = "net"; }
}

function emptyState() {
  return h("div", { class: "empty" }, h("div", { class: "empty-icon", "aria-hidden": "true" }, "🔍"),
    h("p", { class: "empty-title" }, t().emptyTitle), h("p", {}, t().emptyBody));
}

function run() {
  stopSpeech();
  last = analyze($("#msg").value, ctx, { claim: $("#claim").value });
  render(last);
  $("#result").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

const ICON = { HIGH: "▲", CAUTION: "?", FEW_SIGNS: "◆", OUT_OF_SCOPE: "–", EMPTY: "–", TOO_LONG: "–" };

function render(r) {
  const L = t();
  const [title, sub] = L.verdict[r.verdict];
  const box = [];
  box.push(h("div", { class: `verdict v-${r.verdict}` },
    h("span", { class: "v-icon", "aria-hidden": "true" }, ICON[r.verdict]),
    h("div", {}, h("p", { class: "v-title" }, title), h("p", { class: "v-sub" }, sub)),
    ["HIGH", "CAUTION", "FEW_SIGNS"].includes(r.verdict)
      ? h("button", { type: "button", class: "btn listen", id: "listen", onclick: () => toggleSpeech(r) }, "🔊 " + L.listen) : null));
  box.push(h("p", { id: "voiceMsg", class: "voice-msg", role: "status" }));
  if (!r.reasons) { $("#result").replaceChildren(...box); return; }

  // Why
  const reasons = r.reasons.map((e) => {
    const txt = REASONS[e.id]?.[lang] || [e.id, ""];
    const hard = r.hardStops.includes(e.id);
    return h("li", { class: "reason" + (hard ? " hard" : "") },
      h("p", { class: "r-title" }, txt[0]),
      h("p", { class: "r-body" }, txt[1]),
      e.kind === "text" ? h("p", { class: "r-span" }, `${L.matched}: “`, h("mark", {}, e.span), "”") : null);
  });
  box.push(h("h3", {}, L.why), reasons.length ? h("ol", { class: "reasons" }, reasons) : h("p", { class: "muted" }, L.noReasons));
  if (r.safeAdvice.length) {
    box.push(h("p", { class: "safe-advice" }, "✓ " + L.safeAdvice + ": ",
      ...r.safeAdvice.map((s) => h("mark", { class: "ok" }, s.span))));
  }

  // Links (inert text only)
  if (r.urls.length) {
    box.push(h("h3", {}, L.links), h("ul", { class: "links" }, r.urls.map((u) => {
      const hidden = u.flags.includes("SHORTENER");
      return h("li", {},
        h("code", { class: "raw" }, u.raw),
        h("span", { class: "badge closed" }, "⛔ " + L.linkNotOpened),
        u.registrable ? h("p", { class: "host" }, `${hidden ? L.linkHidden : L.realSite}: `, h("strong", {}, u.registrable)) : null);
    })));
  }

  // Directory
  const d = r.directory;
  if (d.status !== "NOT_APPLICABLE" || r.claims.length) {
    const items = d.items.map((i) => h("li", { class: `dir d-${i.status}` },
      h("strong", {}, i.claim), " — ", L.dir[i.status],
      i.status === "MISMATCH" ? h("span", { class: "dir-detail" }, `${L.expected}: ${i.expected} · ${L.actual}: ${i.actual.join(", ")}`) : null));
    box.push(h("h3", {}, L.dirTitle), h("ul", { class: "dirs" }, items),
      h("p", { class: "note" }, L.dirNote(d.asOf)));
  }

  // Next steps
  if (["HIGH", "CAUTION", "FEW_SIGNS"].includes(r.verdict)) {
    const panel = h("div", { class: "steps", id: "steps" });
    const show = (which) => {
      panel.replaceChildren(h("ol", {}, (which === "paid" ? L.stepsPaid : L.stepsNotPaid).map((s) => h("li", {}, s))));
      tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.w === which)));
    };
    const tabs = h("div", { class: "tabs", role: "group" },
      h("button", { type: "button", "data-w": "notpaid", onclick: () => show("notpaid") }, L.notPaid),
      h("button", { type: "button", "data-w": "paid", onclick: () => show("paid") }, L.paid));
    box.push(h("h3", {}, L.next), tabs, panel,
      h("div", { class: "official" }, OFFICIAL_LINKS.map((o) =>
        h("a", { href: o.url, target: "_blank", rel: "noopener noreferrer" }, o.label))),
      h("p", { class: "note" }, L.linksLeave));
    show("notpaid");
  }

  // Technical
  box.push(h("details", { class: "tech" }, h("summary", {}, L.tech), h("dl", {},
    h("dt", {}, L.tScore), h("dd", {}, `${r.ruleScore} (≥7 high, 3–6 check)`),
    h("dt", {}, L.tMl), h("dd", {}, r.ml ? `p = ${r.ml.p.toFixed(2)} · v${ctx.model.version}` : L.tMlOff),
    h("dt", {}, L.tHard), h("dd", {}, r.hardStops.join(", ") || "—"),
    h("dt", {}, L.tTime), h("dd", {}, `${r.ms.toFixed(1)} ms · on-device`))));

  $("#result").replaceChildren(...box);
}

// ---------------------------------------------------------------- speech
// Speaks only app-generated text (verdict, reasons, first step) — never the pasted message.
function speechText(r, textLang) {
  const L = UI[textLang];
  const [title, sub] = L.verdict[r.verdict];
  const parts = [title + ".", sub];
  for (const e of r.reasons.slice(0, 2)) if (REASONS[e.id]) parts.push(REASONS[e.id][textLang][0] + ".");
  parts.push(L.stepsNotPaid[0]);
  return parts.join(" ");
}

function pickVoice(prefix) {
  const ok = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(prefix));
  return ok.find((v) => v.localService && /IN/i.test(v.lang)) || ok.find((v) => v.localService) || ok[0] || null;
}

// Hindi & Hinglish prefer a Hindi voice (speaking the Hindi text). If the device has
// none, Hinglish falls back to an Indian-English voice reading the Roman Hinglish text.
function chooseSpeech(r) {
  if (lang === "en") { const v = pickVoice("en-in") || pickVoice("en"); return v && { voice: v, text: speechText(r, "en") }; }
  const hi = pickVoice("hi");
  if (hi) return { voice: hi, text: speechText(r, "hi") };
  if (lang === "hinglish") { const v = pickVoice("en-in"); return v && { voice: v, text: speechText(r, "hinglish") }; }
  return null;
}

function toggleSpeech(r) {
  if (!("speechSynthesis" in window)) { $("#voiceMsg").textContent = t().noVoice; return; }
  if (speaking) { stopSpeech(); return; }
  const choice = chooseSpeech(r);
  const voice = choice && choice.voice;
  const text = choice && choice.text;
  if (!voice) { $("#voiceMsg").textContent = t().noVoice; return; }
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = voice.lang; u.rate = 0.95;
  u.onend = u.onerror = () => { speaking = false; const b = $("#listen"); if (b) b.textContent = "🔊 " + t().listen; };
  speaking = true;
  $("#listen").textContent = "■ " + t().stop;
  speechSynthesis.speak(u);
}

function stopSpeech() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  speaking = false;
}
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => {};

init().catch((e) => {
  $("#result").replaceChildren(h("p", { class: "error" }, "Could not load checker data. Reload the page. (" + e.message + ")"));
});
