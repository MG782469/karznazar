// Practice mode: guess "scam or genuine", then the on-device engine explains why.
import { analyze, parseCsv } from "./engine.js";
import { loadModel } from "./model.js";
import { REASONS } from "./i18n.js";

const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}

// Mix of obvious and tricky cases. Tricky genuine ones teach "fee in KFS is fine",
// "never share OTP is advice", "no guarantee is a good sign".
const QUESTIONS = ["H025", "H009", "F017", "F035", "F010", "H031", "H007", "F045"];

const T = {
  en: {
    tag: "Scam or genuine? Learn the warning signs in 2 minutes.", sim: "Practice with fictional messages only.",
    q: (i, n) => `Message ${i} of ${n}`, ask: "What do you think?", scam: "Looks like a scam", genuine: "Looks genuine",
    right: "Correct!", wrong: "Not quite.", wasScam: "This message is scam-style.", wasGenuine: "This message is genuine-style.",
    why: "What gives it away", noFlags: "No warning signs: it asks for nothing risky, and genuine lenders write like this.",
    next: "Next", finish: "See my score", score: (s, n) => `You got ${s} of ${n} right`,
    tips: "Remember these 5 rules", again: "Practice again", check: "Check a real-looking message",
    rules: ["Never pay a fee to 'release' a loan.", "Never tell anyone your OTP or PIN.", "Never install an app from a link.",
      "Never give access to contacts or photos.", "Threats? Keep screenshots and call 1930."],
  },
  hi: {
    tag: "धोखा या असली? 2 मिनट में चेतावनी के संकेत सीखें।", sim: "केवल काल्पनिक मैसेज से अभ्यास करें।",
    q: (i, n) => `मैसेज ${i} / ${n}`, ask: "आपको क्या लगता है?", scam: "धोखा लगता है", genuine: "असली लगता है",
    right: "सही!", wrong: "सही नहीं।", wasScam: "यह मैसेज धोखे जैसा है।", wasGenuine: "यह मैसेज असली जैसा है।",
    why: "पहचान कैसे करें", noFlags: "कोई चेतावनी संकेत नहीं: कुछ जोखिम भरा नहीं मांगा गया, असली ऋणदाता ऐसे ही लिखते हैं।",
    next: "अगला", finish: "मेरा स्कोर देखें", score: (s, n) => `आपके ${n} में से ${s} सही`,
    tips: "ये 5 नियम याद रखें", again: "फिर से अभ्यास करें", check: "कोई मैसेज जांचें",
    rules: ["लोन 'रिलीज़' करने के लिए कभी फीस न दें।", "ओटीपी या पिन कभी किसी को न बताएं।", "लिंक से कभी ऐप इंस्टॉल न करें।",
      "संपर्क या फ़ोटो की अनुमति कभी न दें।", "धमकी मिले? स्क्रीनशॉट रखें और 1930 पर कॉल करें।"],
  },
  hinglish: {
    tag: "Scam ya asli? 2 minute mein warning signs seekho.", sim: "Sirf fictional messages se practice karo.",
    q: (i, n) => `Message ${i} / ${n}`, ask: "Aapko kya lagta hai?", scam: "Scam lagta hai", genuine: "Asli lagta hai",
    right: "Sahi jawab!", wrong: "Galat.", wasScam: "Ye message scam jaisa hai.", wasGenuine: "Ye message asli jaisa hai.",
    why: "Kaise pehchaanein", noFlags: "Koi warning sign nahi: kuch risky nahi maanga, asli lender aise hi likhte hain.",
    next: "Agla", finish: "Mera score dekho", score: (s, n) => `${n} mein se ${s} sahi`,
    tips: "Ye 5 rules yaad rakho", again: "Phir se practice karo", check: "Koi message check karo",
    rules: ["Loan 'release' karne ke liye kabhi fee mat do.", "OTP ya PIN kabhi kisi ko mat batao.", "Link se kabhi app install mat karo.",
      "Contacts ya photos ki permission kabhi mat do.", "Dhamki mile? Screenshots rakho aur 1930 pe call karo."],
  },
};

let lang = localStorage.getItem("kn-lang") || "hinglish";
let ctx, rows = {}, i = 0, score = 0, answered = null;

async function init() {
  const get = (p) => fetch(p).then((r) => (p.endsWith(".csv") ? r.text() : r.json()));
  const [rules, directory, model, a, b] = await Promise.all([get("data/rules.json"), get("data/directory.json"),
    get("data/model.json"), get("data/test-messages.csv"), get("data/heldout-messages.csv")]);
  ctx = { rules, directory, model: loadModel(model) };
  for (const r of [...parseCsv(a), ...parseCsv(b)]) rows[r.id] = r;
  document.querySelectorAll("[data-lang]").forEach((btn) => btn.addEventListener("click", () => {
    lang = btn.dataset.lang; localStorage.setItem("kn-lang", lang); render();
  }));
  render();
}

function render() {
  const L = T[lang];
  document.documentElement.lang = lang === "hi" ? "hi" : "en";
  $("#tag").textContent = L.tag; $("#sim").textContent = L.sim;
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  const box = $("#quiz");
  if (i >= QUESTIONS.length) { box.replaceChildren(...summary(L)); return; }
  const row = rows[QUESTIONS[i]];
  const text = row.message.replace(/^\s*(DEMO|डेमो)\s*:\s*/i, "");
  const kids = [
    h("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(QUESTIONS.length), "aria-valuenow": String(i) },
      h("span", { style: null, class: "bar", "data-w": String(i) })),
    h("p", { class: "q-count" }, L.q(i + 1, QUESTIONS.length)),
    h("blockquote", { class: "q-msg" }, text),
  ];
  if (answered == null) {
    kids.push(h("p", { class: "q-ask" }, L.ask), h("div", { class: "q-actions" },
      h("button", { type: "button", class: "btn q-scam", onclick: () => answer("scam") }, "▲ " + L.scam),
      h("button", { type: "button", class: "btn q-genuine", onclick: () => answer("legit") }, "◆ " + L.genuine)));
  } else {
    const ok = answered === row.label;
    const r = analyze(row.message, ctx);
    kids.push(h("p", { class: "q-result " + (ok ? "ok" : "no") }, (ok ? "✓ " : "✗ ") + (ok ? L.right : L.wrong) + " " + (row.label === "scam" ? L.wasScam : L.wasGenuine)));
    kids.push(h("h3", {}, L.why));
    if (r.reasons.length) {
      kids.push(h("ul", { class: "reasons" }, r.reasons.slice(0, 3).map((e) =>
        h("li", { class: "reason" + (r.hardStops.includes(e.id) ? " hard" : "") },
          h("p", { class: "r-title" }, REASONS[e.id]?.[lang]?.[0] || e.id), h("p", { class: "r-body" }, REASONS[e.id]?.[lang]?.[1] || "")))));
    } else kids.push(h("p", { class: "reason" }, L.noFlags));
    if (r.safeAdvice.length) kids.push(h("p", { class: "safe-advice" }, "✓ " + r.safeAdvice.map((s) => s.span).join(", ")));
    kids.push(h("button", { type: "button", class: "btn primary q-next", onclick: () => { i++; answered = null; render(); } },
      i + 1 < QUESTIONS.length ? L.next + " →" : L.finish));
  }
  box.replaceChildren(...kids);
  const bar = box.querySelector(".bar");
  if (bar) bar.style.width = `${(i / QUESTIONS.length) * 100}%`;
  const focus = box.querySelector(".q-next, .q-scam");
  if (focus && answered != null) focus.focus();
}

function answer(choice) {
  answered = choice;
  if (choice === rows[QUESTIONS[i]].label) score++;
  render();
}

function summary(L) {
  return [
    h("p", { class: "q-score" }, L.score(score, QUESTIONS.length)),
    h("h3", {}, L.tips),
    h("ol", { class: "tips" }, L.rules.map((r) => h("li", {}, r))),
    h("div", { class: "q-actions" },
      h("button", { type: "button", class: "btn primary", onclick: () => { i = 0; score = 0; answered = null; render(); } }, L.again),
      h("a", { class: "btn ghost", href: "index.html" }, L.check)),
  ];
}

init().catch((e) => { $("#quiz").textContent = "Could not load practice: " + e.message; });
