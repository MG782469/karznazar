// KarzNazar UI. User text is only ever rendered with textContent — never as HTML,
// never as a link, never fetched. Only fixed official links are clickable.
import { analyze, parseCsv, CRITICAL_QUESTIONS, warmUp } from "./engine.js";
import { loadModel } from "./model.js";
import { UI, UI2, REASONS, OFFICIAL_LINKS, DEMOS, COMPARE, COST, FOLLOW, SITUATIONS, PROOF, VERIFY_LINKS } from "./i18n.js";
import { loanCost } from "./cost.js";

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
  // Warm the checker while the page is idle so the first real check is instant.
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 300));
  idle(() => { try { warmUp(ctx); } catch { /* warm-up is optional */ } });
  for (const r of parseCsv(csv)) demoRows[r.id] = r.message;
  applyLang();
  bind();
  netStatus();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(netStatus).catch(() => {});
    receiveShare();
  }
}

// Text shared from another app (Android share sheet) is handed over by the
// service worker from memory; the ?shared=1 marker is removed from the address.
function receiveShare() {
  if (new URLSearchParams(location.search).get("shared") !== "1") return;
  history.replaceState(null, "", location.pathname);
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data?.type !== "kn-share" || !e.data.text) return;
    $("#msg").value = e.data.text; $("#claim").value = ""; count(); run();
  }, { once: true });
  navigator.serviceWorker.ready.then((reg) => (navigator.serviceWorker.controller || reg.active)?.postMessage("kn-take-share"));
}

function applyLang() {
  document.documentElement.lang = lang === "hi" ? "hi" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t()[el.dataset.i18n]; });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t()[el.dataset.i18nPh]; });
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  const demos = $("#demos");
  demos.replaceChildren(...DEMOS.map((d) => h("button", {
    type: "button", class: "chip", onclick: () => { $("#msg").value = d.text || demoRows[d.id]; $("#claim").value = ""; if ($("#convo")) $("#convo").checked = !!d.convo; count(); run(); },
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

// ------------------------------------------------------- highlighting
// Find each matched phrase in the ORIGINAL text, tolerating the disguises the
// engine undoes (O.T.P, 0TP, Cyrillic, invisible chars). Returns text nodes +
// <mark> elements only — the message is never parsed as HTML.
const LOOK = { o: "o0о", i: "i1!|і", e: "e3е", a: "a4@а", s: "s5$", t: "t7т", l: "l1|", p: "pр", c: "cс", x: "xх", y: "yу", k: "kк", h: "hн", m: "mм" };
const SEP = "[\\s.\\-_*·•|\\u200B-\\u200D\\u00AD]*";
function fuzzyRe(span) {
  const chars = Array.from(span.trim());
  const parts = chars.map((ch) => {
    if (/\s/.test(ch)) return "\\s+";
    const alts = LOOK[ch] || ch;
    return "[" + Array.from(alts).map((c) => c.replace(/[\\\]^-]/g, "\\$&")).join("") + "]";
  });
  return new RegExp(parts.join(SEP), "giu");
}

function highlighted(original, r) {
  const ranges = [];
  for (const e of r.reasons) {
    let re;
    if (e.kind === "text") re = fuzzyRe(e.span);
    else if (e.kind === "url") {
      const u = r.urls.find((x) => x.registrable === e.span || x.raw === e.span);
      if (!u) continue;
      re = new RegExp(u.raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    } else continue;
    for (const m of original.matchAll(re)) {
      if (m[0]) ranges.push([m.index, m.index + m[0].length, e.kind, r.hardStops.includes(e.id)]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const nodes = [];
  let pos = 0;
  for (const [s, end, kind, hard] of ranges) {
    if (s < pos) continue; // skip overlaps
    if (s > pos) nodes.push(document.createTextNode(original.slice(pos, s)));
    nodes.push(h("mark", { class: `hl ${kind}${hard ? " hard" : ""}` }, original.slice(s, end)));
    pos = end;
  }
  if (pos < original.length) nodes.push(document.createTextNode(original.slice(pos)));
  return { nodes, count: ranges.length };
}

// ------------------------------------------------------- loan cost
const inr = (n) => Math.round(n).toLocaleString("en-IN");
function costPanel(c) {
  const C = COST[lang];
  const val = (n, extra) => n == null ? h("span", { class: "miss" }, C.missing) : `₹${inr(n)}${extra ? " " + extra : ""}`;
  const rows = [
    c.advertised != null ? [C.advertised, val(c.advertised)] : null,
    c.feeTotal ? [C.fees, "− ₹" + inr(c.feeTotal)] : null,
    [C.received, val(c.receivedValue, c.receivedFrom === "computed" ? C.computed : "")],
    [C.repay, val(c.repay)],
    [C.days, c.days ? C.daysUnit(c.days) : h("span", { class: "miss" }, C.missing)],
    c.extra != null ? [C.extra, `₹${inr(c.extra)}`] : null,
  ].filter(Boolean);
  const kids = [h("h3", {}, "₹ " + C.title), h("div", { class: "tbl-wrap" }, h("table", { class: "cost" },
    rows.map(([k, v], i) => h("tr", { class: i === rows.length - 1 && c.extra != null ? "total" : "" }, h("td", {}, k), h("td", { class: "num" }, v)))))];
  if (c.status === "complete") {
    kids.push(h("p", { class: "cost-say" }, C.say({ r: inr(c.receivedValue), p: inr(c.repay), x: inr(c.extra), pct: c.periodPct.toFixed(c.periodPct < 10 ? 1 : 0), d: c.days })));
    if (c.yearPct && c.days < 365) kids.push(h("p", { class: "cost-year" }, C.year(inr(c.yearPct))));
  } else kids.push(h("p", { class: "cost-say" }, C.partial));
  if (c.hidden) kids.push(h("p", { class: "note" }, C.hidden(inr(c.hidden))));
  kids.push(h("p", { class: "note" }, C.note));
  return h("section", { class: "cost-box", "aria-label": C.title }, kids);
}

// ------------------------------------------------------- conversation mode
// Each pasted message is checked on its own to see which one added which sign;
// the verdict above is for the whole conversation together.
function conversation(text) {
  const parts = text.split(/\n\s*\n|\n-{3,}\n/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const seen = new Set();
  return parts.slice(0, 8).map((p) => {
    const r = analyze(p, ctx, { useModel: false });
    const ids = (r.reasons || []).map((e) => e.id).filter((id) => id !== "ML_PATTERN");
    const fresh = ids.filter((id) => !seen.has(id));
    fresh.forEach((id) => seen.add(id));
    return { text: p, verdict: r.verdict, fresh };
  });
}
function timelinePanel(r) {
  const M = UI2[lang], L = t();
  const grew = r.timeline.filter((x) => x.fresh.length).length >= 2;
  return h("section", { class: "timeline", "aria-label": M.convTitle }, h("h3", {}, M.convTitle),
    h("ol", {}, r.timeline.map((x, i) => h("li", { class: `t-${x.verdict}` },
      h("p", { class: "t-head" }, `${M.convMsg} ${i + 1} · ${L.verdict[x.verdict]?.[0] || x.verdict}`),
      h("p", { class: "t-text" }, x.text.length > 140 ? x.text.slice(0, 140) + "…" : x.text),
      h("p", { class: x.fresh.length ? "t-new" : "t-none" }, x.fresh.length ? `${M.convNew} ` + x.fresh.map((id) => REASONS[id]?.[lang]?.[0] || id).join(" · ") : M.convNone)))),
    grew ? h("p", { class: "t-grow" }, "↗ " + M.convGrow) : null);
}

// ------------------------------------------------------- follow-up questions
function followUp(r) {
  if (!["FEW_SIGNS", "CAUTION", "NEED_INFO"].includes(r.verdict) || !r.loanContext) return null;
  const have = new Set(r.reasons.map((e) => e.id));
  const q = FOLLOW.questions.find((x) => !have.has(x.id) && !asked.has(x.id));
  if (!q) return unsure ? h("p", { class: "note" }, FOLLOW[lang].unsureNote) : null;
  const F = FOLLOW[lang];
  const answer = (yes, isUnsure) => {
    asked.add(q.id);
    if (isUnsure) unsure = true;
    previous = r.verdict;
    if (yes) answers = [...answers, q.id];
    run(true);
  };
  return h("section", { class: "follow", "aria-label": F.title },
    h("p", { class: "f-title" }, "❓ " + F.title), h("p", { class: "f-q" }, q[lang]), h("p", { class: "note" }, F.why),
    h("div", { class: "q-actions" },
      h("button", { type: "button", class: "btn", onclick: () => answer(true) }, F.yes),
      h("button", { type: "button", class: "btn", onclick: () => answer(false) }, F.no),
      h("button", { type: "button", class: "btn ghost", onclick: () => answer(false, true) }, F.unsure)));
}

// ------------------------------------------------------- privacy proof
// Counts real resource requests made by this page and checks browser storage
// for the message text. Nothing here is a hard-coded claim.
function measureProof(beforeCount, message) {
  const entries = performance.getEntriesByType("resource");
  const during = entries.length - beforeCount;
  const other = entries.filter((e) => { try { return new URL(e.name).origin !== location.origin; } catch { return false; } }).length;
  const probe = message.trim().slice(0, 40);
  let stored = false;
  if (probe) {
    for (const st of [localStorage, sessionStorage]) {
      for (let i = 0; i < st.length; i++) if ((st.getItem(st.key(i)) || "").includes(probe)) stored = true;
    }
  }
  return { during, other, stored };
}

function costLevel(c) {
  if (c.status !== "complete" || !c.days) return "unknown";
  return c.yearPct >= 100 ? "vhigh" : c.yearPct >= 36 ? "high" : "ok";
}
function meters(r, c) {
  const C = COST[lang], lv = costLevel(c);
  const fraudCls = { HIGH: "m-bad", CAUTION: "m-warn", NEED_INFO: "m-warn", FEW_SIGNS: "m-ok" }[r.verdict] || "m-ok";
  const costCls = { vhigh: "m-bad", high: "m-warn", ok: "m-ok", unknown: "m-unk" }[lv];
  return h("div", { class: "meters" },
    h("div", { class: `meter ${fraudCls}` }, h("p", { class: "m-k" }, "🛡 " + C.fraud), h("p", { class: "m-v" }, C.fraudLv[r.verdict] || "—")),
    h("div", { class: `meter ${costCls}` }, h("p", { class: "m-k" }, "₹ " + C.cost), h("p", { class: "m-v" }, C.costLv[lv]),
      c.status === "complete" && c.days ? h("p", { class: "m-d" }, C.costLine({ x: inr(c.extra), d: c.days, pct: c.periodPct.toFixed(c.periodPct < 10 ? 1 : 0) })) : null));
}

// ------------------------------------------------------- family share
async function shareWithFamily(r) {
  const L = t(), M = UI2[lang];
  const reasons = r.reasons.slice(0, 3).map((e) => "• " + (REASONS[e.id]?.[lang]?.[0] || e.id)).join("\n");
  const text = `${M.shareHead}\n${M.shareVerdict}: ${L.verdict[r.verdict][0]}\n${M.shareWhy}:\n${reasons}\n${M.shareFoot}`;
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); $("#voiceMsg").textContent = M.shareDone; }
  catch { $("#voiceMsg").textContent = text; }
}

// Follow-up answers for the current message (memory only, reset on every new check).
let answers = [], asked = new Set(), unsure = false, previous = null;

function run(keepAnswers = false) {
  stopSpeech();
  if (!keepAnswers) { answers = []; asked = new Set(); unsure = false; previous = null; }
  const before = performance.getEntriesByType("resource").length;
  const text = $("#msg").value;
  last = analyze(text, ctx, { claim: $("#claim").value, answers, asked: [...asked], unsure });
  last.original = text;
  last.timeline = $("#convo")?.checked ? conversation(text) : null;
  last.proof = measureProof(before, last.original);
  render(last);
  if (keepAnswers) return;
  $("#result").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

const ICON = { HIGH: "▲", CAUTION: "?", FEW_SIGNS: "◆", NEED_INFO: "…", OUT_OF_SCOPE: "–", EMPTY: "–", TOO_LONG: "–" };

// After every key question is answered (some with "not sure"), "answer the
// question below" no longer makes sense — say the risk could not be confirmed.
const verdictKey = (r) => (r.verdict === "NEED_INFO" && CRITICAL_QUESTIONS.every((id) => asked.has(id)) ? "NEED_INFO_DONE" : r.verdict);

function render(r) {
  const L = t();
  const [title, sub] = L.verdict[verdictKey(r)];
  const box = [];
  box.push(h("div", { class: `verdict v-${r.verdict}` },
    h("span", { class: "v-icon", "aria-hidden": "true" }, ICON[r.verdict]),
    h("div", {}, h("p", { class: "v-title" }, title), h("p", { class: "v-sub" }, sub)),
    ["HIGH", "CAUTION", "FEW_SIGNS", "NEED_INFO"].includes(r.verdict)
      ? h("button", { type: "button", class: "btn listen", id: "listen", onclick: () => toggleSpeech(r) }, "🔊 " + L.listen) : null));
  const M = UI2[lang];
  if (["HIGH", "CAUTION"].includes(r.verdict)) {
    box.push(h("button", { type: "button", class: "btn family", onclick: () => shareWithFamily(r) }, "👪 " + M.share));
  }
  if (r.safetyMessageWithDangerousLink) box.push(h("p", { class: "note safety-link" }, "ℹ️ " + M.safetyLink));
  box.push(h("p", { id: "voiceMsg", class: "voice-msg", role: "status" }));
  if (!r.reasons) { $("#result").replaceChildren(...box); return; }

  // The user's own message with the risky words marked
  if (r.original && r.reasons.length) {
    const hl = highlighted(r.original, r);
    if (hl.count) box.push(h("h3", {}, M.yourMsg), h("blockquote", { class: "msg-hl", lang: "" }, hl.nodes));
  }

  // Why
  const reasons = r.reasons.map((e) => {
    const txt = REASONS[e.id]?.[lang] || [e.id, ""];
    const hard = r.hardStops.includes(e.id);
    return h("li", { class: "reason" + (hard ? " hard" : "") },
      h("p", { class: "r-title" }, txt[0]),
      h("p", { class: "r-body" }, txt[1]),
      e.kind === "text" ? h("p", { class: "r-span" }, `${L.matched}: “`, h("mark", {}, e.span), "”")
        : e.kind === "answer" ? h("p", { class: "r-span" }, "✎ " + FOLLOW[lang].fromAnswer) : null);
  });
  box.push(h("h3", {}, L.why), reasons.length ? h("ol", { class: "reasons" }, reasons)
    : h("p", { class: "muted" }, r.original && costLevel(loanCost(r.original)) in { vhigh: 1, high: 1 } ? COST[lang].noFraudButCost : L.noReasons));
  if (r.safeAdvice.length) {
    box.push(h("p", { class: "safe-advice" }, "✓ " + L.safeAdvice + ": ",
      ...r.safeAdvice.map((s) => h("mark", { class: "ok" }, s.span))));
  }

  // Earlier vs now, after a follow-up answer
  let top = 1;
  if (previous && previous !== r.verdict) {
    const F = FOLLOW[lang];
    box.splice(top++, 0, h("p", { class: "rescan" }, `${F.before}: ${L.verdict[previous][0]}  →  ${F.now}: `, h("strong", {}, L.verdict[r.verdict][0])));
  }
  // Conversation timeline: which message added which warning sign
  if (r.timeline) box.push(timelinePanel(r));

  // One more question when the message is incomplete
  // Two separate meters: fraud warning signs vs borrowing cost
  const c = r.original ? loanCost(r.original) : { status: "none" };
  if (c.status !== "none") box.splice(top++, 0, meters(r, c));

  const q = followUp(r);
  if (q) box.splice(top, 0, q); // right under the verdict, so it is seen first

  // What the loan really costs (only when the message states amounts)
  if (c.status !== "none") box.push(costPanel(c));

  // Genuine lender vs this message
  if (["HIGH", "CAUTION", "FEW_SIGNS", "NEED_INFO"].includes(r.verdict)) {
    const have = new Set(r.reasons.map((e) => e.id));
    box.push(h("h3", {}, M.cmpTitle), h("div", { class: "tbl-wrap" }, h("table", { class: "cmp" },
      h("tr", {}, h("th", {}, M.cmpGenuine), h("th", {}, M.cmpThis)),
      COMPARE.map((c) => {
        const bad = c.ids.some((id) => have.has(id));
        return h("tr", { class: bad ? "bad" : "" }, h("td", {}, "✓ " + c[lang]),
          h("td", { class: "st" }, bad ? "✗ " + M.found : "– " + M.notSeen));
      }))));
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
  // Official sources to verify the lender independently
  if (r.loanContext && ["HIGH", "CAUTION", "FEW_SIGNS", "NEED_INFO"].includes(r.verdict)) {
    const V = VERIFY_LINKS[lang];
    box.push(h("h3", {}, "🔎 " + V.title), h("div", { class: "official" }, VERIFY_LINKS.links.map((o) =>
      h("a", { href: o.url, target: "_blank", rel: "noopener noreferrer" }, o.label))), h("p", { class: "note" }, V.note));
  }

  // What happened? — situation-specific help
  if (["HIGH", "CAUTION", "FEW_SIGNS", "NEED_INFO"].includes(r.verdict)) {
    const S = SITUATIONS[lang];
    const keys = ["received", "paid", "shared", "installed", "threat"];
    const panel = h("div", { class: "steps", id: "steps", "aria-live": "polite" });
    const show = (k) => {
      panel.replaceChildren(h("ol", {}, S[k][1].map((x) => h("li", {}, x))));
      tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.w === k)));
    };
    const tabs = h("div", { class: "tabs sit", role: "group", "aria-label": S.title },
      keys.map((k) => h("button", { type: "button", "data-w": k, onclick: () => show(k) }, S[k][0])));
    box.push(h("h3", {}, S.title), tabs, panel,
      h("div", { class: "official" }, OFFICIAL_LINKS.map((o) =>
        h("a", { href: o.url, target: "_blank", rel: "noopener noreferrer" }, o.label))),
      h("p", { class: "note" }, L.linksLeave));
    show(r.reasons.some((e) => e.id === "THREAT") ? "threat" : "received");
  }

  // Privacy proof — measured values
  if (r.proof) {
    const P = PROOF[lang];
    box.push(h("section", { class: "proof", "aria-label": P.title }, h("h3", {}, "🔒 " + P.title), h("dl", {},
      h("dt", {}, P.where), h("dd", {}, `${P.device} · ${r.ms.toFixed(1)} ms`),
      h("dt", {}, P.net), h("dd", { class: r.proof.during ? "bad" : "good" }, String(r.proof.during)),
      h("dt", {}, P.other), h("dd", { class: r.proof.other ? "bad" : "good" }, String(r.proof.other)),
      h("dt", {}, P.stored), h("dd", { class: r.proof.stored ? "bad" : "good" }, r.proof.stored ? "!" : P.no),
      h("dt", {}, P.opened), h("dd", { class: "good" }, "0")),
      h("p", { class: "note" }, P.how)));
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
  const [title, sub] = L.verdict[verdictKey(r)];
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
