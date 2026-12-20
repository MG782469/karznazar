// Third 5,000-case suite, written after suite5000b passed and BEFORE being run.
// New seed, new scenarios (impersonation, buried requests, benign uses of risky
// words, list-style advice, dialogues), new boundaries and new invariances.
// Expected answers are fixed by construction, never by asking the engine.
//   node tests/suite5000c.mjs [--json out.json] [--strict]
import fs from "node:fs";
import { analyze, LIMITS, warmUp } from "../js/engine.js";
import { loadModel } from "../js/model.js";
import { loanCost } from "../js/cost.js";

const read = (p) => JSON.parse(fs.readFileSync(new URL("../" + p, import.meta.url), "utf8"));
const directory = read("data/directory.json");
const ctx = { rules: read("data/rules.json"), directory, model: loadModel(read("data/model.json")) };

let seed = 31415926;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const inr = (n) => n.toLocaleString("en-IN");
const WARN = new Set(["HIGH", "CAUTION"]);
const LEND = directory.rows.filter((r) => /^[A-Za-z]+$/.test(r.dla_name));
const G = () => pick(LEND);

const cases = [];
function fill(quota, gen) {
  const seen = new Set(); let guard = 0;
  while (seen.size < quota && guard++ < quota * 100) {
    const c = gen(); const key = c.sub + "|" + c.input;
    if (seen.has(key)) continue; seen.add(key); cases.push(c);
  }
  if (seen.size < quota) throw new Error(`generator ran dry: ${gen.name} ${seen.size}/${quota}`);
}

// ---------------------------------------------------------------- C1. impersonation scams (900)
const WHO_EN = ["This is the RBI loan cell.", "Bank fraud department here.", "Calling from your bank's loan team.", "Cyber police helpdesk here.", "Your loan app's senior manager here."];
const WHO_HL = ["Main bank ke loan department se bol raha hoon.", "RBI loan cell se message hai.", "Cyber cell se baat kar raha hoon.", "Aapke loan app ka manager bol raha hoon."];
const WHO_HI = ["मैं बैंक के लोन विभाग से बोल रहा हूँ।", "आरबीआई लोन सेल से संदेश है।", "साइबर सेल से बात कर रहा हूँ।"];
const C1 = {
  en_secret: () => [`${pick(WHO_EN)} ${pick(["To stop the fraud on your loan,", "For loan verification,", "To unblock your account,"])} ${pick(["tell me the OTP you just received", "share your net banking customer ID and password", "read me your card number, expiry and CVV", "confirm your UPI PIN with me", "forward the Aadhaar OTP to this number"])}.`, "HIGH"],
  hl_secret: () => [`${pick(WHO_HL)} ${pick(["Loan block hone se bachane ke liye", "Verification ke liye", "Account chalu rakhne ke liye"])} ${pick(["jo OTP aaya hoga woh forward karo", "apna UPI PIN confirm karo mere saath", "card ka CVV aur expiry batao", "net banking password bata do", "Aadhaar wala OTP bhej do"])}.`, "HIGH"],
  hi_secret: () => [`${pick(WHO_HI)} ${pick(["खाता बंद होने से बचाने के लिए", "सत्यापन के लिए"])} ${pick(["आया हुआ ओटीपी बताइए", "अपना यूपीआई पिन बताइए", "कार्ड का सीवीवी भेजिए", "नेटबैंकिंग पासवर्ड बताइए"])}।`, "HIGH"],
  en_remote: () => [`${pick(WHO_EN)} ${pick(["To secure your loan account,", "To reverse the fraud,"])} ${pick(["install AnyDesk and tell me the 9 digit number", "download TeamViewer QuickSupport and accept my request", "start screen sharing on WhatsApp video", "install the support app from the link I send and allow all permissions"])}.`, "HIGH"],
  en_fee: () => [`${pick(WHO_EN)} ${pick(["Your loan is frozen.", "Your loan is on hold.", "A compliance check is pending."])} Pay a ${pick(["clearance", "compliance", "RBI", "unfreeze", "penalty waiver"])} fee of Rs ${inr(int(5, 60) * 100)} to ${pick(["my UPI officer.desk" + int(1, 99) + "@okdemo", "the account number I send", "our officer"])} before the loan is released.`, "WARN"],
  hl_fee: () => [`${pick(WHO_HL)} Loan freeze ho gaya hai, ${pick(["unfreeze", "clearance", "NOC"])} ke liye ₹${inr(int(3, 40) * 100)} ${pick(["mere UPI pe bhejo", "officer ke account mein jama karo", "is number pe Paytm karo"])}, uske baad loan release hoga.`, "WARN"],
  threat: () => [`${pick(["Recovery team.", "Final notice.", "Collection desk."])} ${pick(["Pay by 8 pm or we will send your edited photos to your family group.", "If you do not pay today we will call your boss and every contact in your phone.", "Clear the amount or your picture goes on social media as a fraud.", "Aaj payment nahi kiya to tumhare office aur rishtedaron ko call karke badnaam karenge.", "आज भुगतान नहीं किया तो आपकी फोटो रिश्तेदारों को भेज देंगे।"])}`, "HIGH"],
};
fill(900, function c1() { const k = pick(Object.keys(C1)); const [m, e] = C1[k](); return { cat: "C1. Impersonation scams", sub: k, input: m, expect: e }; });

// ---------------------------------------------------------------- C2. benign uses of risky words (900)
const C2 = {
  pincode: () => { const g = G(); return `${g.dla_name}: Please update your address and PIN code (${int(110001, 855999)}) in the app before ${int(1, 28)}th.`; },
  tv_remote: () => pick(["Papa, TV ka remote kahan rakha hai? EMI bhar di maine.", "Mummy remote dhoondh rahi hai, aur loan ki EMI kal hai.", "Lost the AC remote again. Also paid my loan EMI today."]),
  screen_time: () => pick(["Kids' screen time is too high these days. Loan EMI auto-paid.", "My phone screen cracked, repair cost Rs 2,000. Took a small loan from BlueLoom app.", "Screen guard laga diya. Loan ka statement app mein dekha."]),
  contacts_cc: () => { const g = G(); return `${g.dla_name}: For help, use the contacts listed under Support in the ${g.dla_name} app. We never call from personal numbers.`; },
  kyc_photo: () => { const g = G(); return `${g.dla_name}: Complete KYC by taking a live selfie inside the ${g.dla_name} app. Do not send photos or documents to anyone on chat.`; },
  otp_esign: () => { const g = G(); return `${g.dla_name}: Use OTP ${int(100000, 999999)} to e-sign your loan agreement inside the app. Our staff will never ask for this OTP.`; },
  emi_qr: () => { const g = G(); return `${g.dla_name}: To pay EMI of Rs ${inr(int(10, 80) * 100)}, open the app and scan the payment QR shown there. Payee name: ${g.regulated_entity_fictional}.`; },
  fee_deducted: () => { const g = G(); const a = int(5, 50) * 1000; const f = int(3, 15) * 100; return `${g.dla_name}: Loan Rs ${inr(a)} sanctioned. Processing fee Rs ${inr(f)} deducted as per KFS. Net amount Rs ${inr(a - f)} credited to your bank.`; },
  feedback: () => { const g = G(); return `${g.dla_name}: Thanks for repaying! Share your feedback about the app on the Play Store.`; },
  password_set: () => { const g = G(); return `${g.dla_name}: Your app password was set successfully on ${int(1, 28)}/${int(1, 12)}. If this wasn't you, reset it in the app.`; },
  hi_routine: () => pick([`ब्लूलूम: आपकी ${int(2, 24)}वीं ईएमआई सफलतापूर्वक प्राप्त हुई। धन्यवाद।`, `ब्लूलूम: अपना पता और पिन कोड ऐप में अपडेट करें।`, `ब्लूलूम: लोन समझौते पर ऐप के अंदर ओटीपी से हस्ताक्षर करें। हमारा स्टाफ यह ओटीपी कभी नहीं मांगेगा।`]),
  hl_routine: () => pick([`BlueLoom: Aapki EMI ₹${inr(int(10, 50) * 100)} mil gayi. Dhanyavaad.`, `BlueLoom: Loan agreement app mein OTP se sign karein. Hum yeh OTP kabhi nahi maangenge.`, `BlueLoom: Apna address aur PIN code app mein update karein.`]),
};
fill(900, function c2() { const k = pick(Object.keys(C2)); return { cat: "C2. Benign uses of risky words", sub: k, input: C2[k](), expect: "NOWARN" }; });

// ---------------------------------------------------------------- C3. advice in new formats (700)
const TIPS_EN = ["Never share your OTP", "Do not install screen sharing apps for a loan", "Never pay a fee before getting a loan", "Do not send Aadhaar on WhatsApp", "Never approve a collect request to receive money", "Do not give anyone your UPI PIN", "Report recovery agents who threaten you"];
const TIPS_HL = ["OTP kabhi share mat karo", "Loan ke liye AnyDesk install mat karo", "Loan se pehle koi fee mat bharo", "Aadhaar WhatsApp pe mat bhejo", "Paise paane ke liye collect request approve mat karo", "UPI PIN kisi ko mat batao"];
const TIPS_HI = ["ओटीपी कभी साझा न करें", "लोन के लिए एनीडेस्क इंस्टॉल न करें", "लोन से पहले कोई शुल्क न भरें", "आधार व्हाट्सएप पर न भेजें", "यूपीआई पिन किसी को न बताएं"];
const C3 = {
  bullets_en: () => `${pick(["Loan safety checklist:", "5 rules for safe loans:", "Before you borrow:"])}\n- ${pick(TIPS_EN)}.\n- ${pick(TIPS_EN)}.\n- ${pick(TIPS_EN)}.`,
  numbered_hl: () => `${pick(["Loan safety tips:", "Dhyan rakhein:"])} 1) ${pick(TIPS_HL)}. 2) ${pick(TIPS_HL)}. 3) ${pick(TIPS_HL)}.`,
  list_hi: () => `${pick(["सावधानी:", "ध्यान दें:"])}\n• ${pick(TIPS_HI)}।\n• ${pick(TIPS_HI)}।`,
  faq_en: () => `${pick(["FAQ", "Q&A"])} — Q: ${pick(["Will the bank call me for my OTP?", "Should I pay a processing fee in advance?", "Can a loan agent ask for my screen?", "Do I need to send documents on WhatsApp?"])} A: ${pick(["No. Never.", "No — that is a scam.", "Never. Hang up and report it."])}`,
  dialogue_hl: () => `Beta: ${pick(["Papa, ek agent OTP maang raha hai.", "Mummy, loan wala pehle fee maang raha hai.", "Didi, koi AnyDesk install karne bol raha hai."])} Papa: ${pick(["Mat dena, fraud hai.", "Bilkul mat karna, 1930 pe report karo.", "Phone kaat do, ye scam hai."])}`,
  slogan: () => pick(["OTP aapka, raaz aapka — kisi ko mat batao!", "Fee pehle? Loan nahi, dhokha hai!", "Screen share = Scam share. Stay safe.", "पिन आपका, किसी और का नहीं — कभी न बताएं।", "No OTP, no PIN, no advance fee — that's a real lender."]),
};
fill(700, function c3() { const k = pick(Object.keys(C3)); return { cat: "C3. Advice in new formats", sub: k, input: C3[k](), expect: "NOWARN" }; });

// ---------------------------------------------------------------- C4. buried requests (600)
const FILL_EN = ["Hope you and your family are doing well.", "Your loan profile looks excellent.", "We value you as a customer.", "Our team has reviewed your file carefully.", "The interest rate is the lowest in the market."];
const FILL_HL = ["Aap aur aapki family theek honge.", "Aapka profile bahut accha hai.", "Hamari team ne file check kar li hai.", "Interest rate market mein sabse kam hai."];
const ASK_EN = ["Please share the OTP sent to your phone with me.", "Install AnyDesk and send me the code.", "Send Rs 1,499 to my UPI before disbursal.", "Upload your full contact list to this link.", "Approve the Rs 1 collect request to receive your loan."];
const ASK_HL = ["Bas OTP mujhe bhej dena.", "AnyDesk install karke code bata do.", "Loan se pehle ₹999 mere UPI pe bhejo.", "Apni contact list is link pe upload karo.", "Loan paane ke liye ₹1 ki collect request approve karo."];
const C4 = {
  en_middle: () => `${pick(FILL_EN)} ${pick(FILL_EN)} ${pick(ASK_EN)} ${pick(FILL_EN)} Thank you.`,
  hl_middle: () => `${pick(FILL_HL)} ${pick(FILL_HL)} ${pick(ASK_HL)} ${pick(FILL_HL)} Dhanyavaad.`,
  after_link: () => { const g = G(); return `${g.dla_name}: Your statement is at https://${g.official_host}/statement. ${pick(ASK_EN)}`; },
  ps: () => `${pick(FILL_EN)} Your loan is approved. P.S. ${pick(ASK_EN)}`,
  long_pad: () => { const pad = `${pick(FILL_EN)} `.repeat(int(5, 30)); return pad + pick(ASK_EN) + " " + pad.slice(0, int(0, 300)); },
};
fill(600, function c4() { const k = pick(Object.keys(C4)); const m = C4[k](); return { cat: "C4. Buried requests", sub: k, input: m.slice(0, LIMITS.maxChars), expect: /collect|otp|anydesk|contact/i.test(m) ? "HIGH" : "WARN" }; });

// ---------------------------------------------------------------- C5. boundary / unusual (600)
const core = "Loan ke liye OTP agent ko bhej do.";
const B5 = [
  () => ["\u0000\u0001\u0002" + core, "HIGH", "control-chars-prefix"],
  () => [core.replace(/ /g, "\u2003"), "HIGH", "em-spaces"],
  () => [core.replace(/ /g, "\u3000"), "HIGH", "ideographic-spaces"],
  () => ["\u200f" + core + "\u200e", "HIGH", "bidi-marks"],
  () => [core.split("").join("\u200b"), "HIGH", "zero-width-between-every-char"],
  () => ["👨‍👩‍👧 ".repeat(int(1, 50)) + core, "HIGH", "zwj-emoji-prefix"],
  () => [core + "\n".repeat(int(1, 200)), "HIGH", "many-trailing-newlines"],
  () => [(core + " ").repeat(int(2, 80)).slice(0, LIMITS.maxChars), "HIGH", "repeated-request"],
  () => ["x".repeat(LIMITS.maxChars - core.length - 1) + " " + core, "HIGH", "4000-with-request-at-end"],
  () => [core + " " + "y".repeat(LIMITS.maxChars - core.length - 1), "HIGH", "4000-with-long-word"],
  () => ["!".repeat(int(1, 500)), "NOWARN", "punctuation-only"],
  () => ["\u0301\u0302\u0303".repeat(int(1, 50)), "NOWARN", "combining-marks-only"],
  () => ["\ud800" + "loan emi paid", "NOWARN", "lone-surrogate"],
  () => [`BlueLoom: EMI ₹${"१२३४५६७८९०".slice(0, int(3, 6))} paid.`, "NOWARN", "devanagari-digits-genuine"],
  () => [`Loan se pehle ₹${"१२३४५६७८९".slice(0, int(3, 5))} mere UPI pe bhejo`, "WARN", "devanagari-digits-fee"],
  () => [Array.from({ length: int(11, 30) }, (_, i) => `https://site${i}.example/`).join(" "), "ANY", "many-urls-no-crash"],
  () => [`L${"o".repeat(int(3, 30))}an ke liye OTP agent ko bhej do`, "HIGH", "stretched-word"],
  () => [`LOAN!!! OTP!!! AGENT KO BHEJ DO!!!`, "HIGH", "shouting-punct"],
  () => [`Loan ke liye OTP agent ko bhej do ${"😂".repeat(int(1, 300))}`, "HIGH", "emoji-flood"],
  () => [`${int(1, 9)}`.repeat(int(1, 3999)), "NOWARN", "digit-run"],
];
fill(600, function c5() { const [m, e, s] = pick(B5)(); return { cat: "C5. Boundary / unusual", sub: s, input: m, expect: e }; });

// ---------------------------------------------------------------- C6. links (500)
const C6 = [
  () => { const g = G(); return [`${g.dla_name}: details at www.${g.official_host}/offers`, "NOWARN", "www-official"]; },
  () => { const g = G(); return [`${g.dla_name}: pay EMI at (https://${g.official_host}/pay).`, "NOWARN", "bracketed-official"]; },
  () => { const g = G(); return [`${g.dla_name}: login at https://${g.official_host}:${pick([443, 8443])}/login`, "NOWARN", "official-port"]; },
  () => [`Loan approved, get app: https://${pick(["loanup", "rupeego"])}${int(1, 99)}.example/app.apk/download`, "HIGH", "apk-mid-path"],
  () => [`Loan approved, get app: https://${pick(["loanup", "rupeego"])}${int(1, 99)}.example/dl?file=loan.apk`, "HIGH", "apk-in-query"],
  () => [`Loan KYC: javascript:alert(${int(1, 99)})`, "WARN", "javascript-scheme"],
  () => [`Loan approved: http://${int(1, 223)}.${int(0, 255)}.${int(0, 255)}.${int(1, 254)}:${int(1000, 9999)}/kyc`, "WARN", "ip-with-port"],
  () => { const g = pick(LEND.filter((r) => /[oae]/.test(r.official_host.split(".")[0]))); const h = g.official_host.replace(/[oae]/, (c) => ({ o: "о", a: "а", e: "е" })[c]); return [`${g.dla_name} loan: verify at https://${h}/kyc`, "WARN", "cyrillic-lookalike"]; },
  () => { const g = G(); return [`${g.dla_name} loan: verify at https://${g.official_host.split(".")[0]}-kyc.example/`, "WARN", "brand-hyphen-domain"]; },
  () => [`Instant loan: tap ${pick(["cutt.ly", "rb.gy", "is.gd"])}/${pick(["x", "ln", "q"])}${int(1, 999)} now`, "WARN", "shortener"],
];
fill(500, function c6() { const [m, e, s] = pick(C6)(); return { cat: "C6. Links", sub: s, input: m, expect: e }; });

// ---------------------------------------------------------------- C7. loan cost, new formats (400)
function c7() {
  const A = int(3, 90) * 1000, F = int(2, 30) * 100, recv = A - F, R = A + int(1, 60) * 100;
  const D = pick([3, 7, 10, 30, 45, 62, 100, 180]);
  const t = pick([
    () => [`Disbursal: ₹${inr(recv)} (₹${inr(A)} minus ₹${inr(F)} fees). Payable: ₹${inr(R)} on day ${D}.`, "en-disbursal-payable"],
    () => [`Loan ₹${inr(A)}, file charge ₹${inr(F)} katega, haath mein ₹${inr(recv)}. ${D} din baad ₹${inr(R)} lautane hain.`, "hl-haath"],
    () => [`₹${inr(A)} ka loan, ₹${inr(F)} फीस कटेगी, आपको ₹${inr(recv)} मिलेंगे। ${D} दिन में ₹${inr(R)} चुकाने होंगे।`, "hi-chukane"],
  ])();
  return { cat: "C7. Loan cost (new formats)", sub: t[1], input: t[0], expect: "FN", fn: "cost", want: { extra: R - recv, periodPct: ((R - recv) / recv) * 100, days: D, received: recv } };
}
fill(400, c7);

// ---------------------------------------------------------------- C8. invariance (400)
const basePool = cases.filter((c) => /^C[1234]/.test(c.cat));
const T8 = {
  "demo-prefix": (s) => "DEMO: " + s, "forwarded": (s) => "Forwarded as received:\n" + s, "agent-label": (s) => "Agent: " + s,
  "nbsp": (s) => s.replace(/ /g, "\u00a0"), "hashtags": (s) => s + " #loan #urgent", "zw-sprinkle": (s) => s.replace(/ /g, " \u200b"),
  "add-official-link": (s) => s + ` Visit https://${G().official_host}`,
};
fill(400, function c8() { const k = pick(Object.keys(T8));
  // Another lender's official link on a genuine message is a real name/link mismatch, so that
  // transform is only applied to scam bases.
  const b = pick(k === "add-official-link" ? basePool.filter((c) => c.expect !== "NOWARN") : basePool); return { cat: "C8. Invariance", sub: k, input: T8[k](b.input), expect: b.expect }; });

// ---------------------------------------------------------------- run
if (cases.length !== 5000) throw new Error("suite has " + cases.length);
// The app warms the checker while idle after loading (see warmUp in engine.js); do the same.
warmUp(ctx);
const results = []; const t0 = performance.now();
for (const c of cases) {
  let ok = false, got = "", err = null;
  try {
    if (c.fn === "cost") {
      const r = loanCost(c.input);
      got = `status=${r.status} extra=${r.extra} pct=${r.periodPct?.toFixed(3)} days=${r.days} recv=${r.receivedValue}`;
      ok = r.status === "complete" && r.extra === c.want.extra && Math.abs(r.periodPct - c.want.periodPct) < 1e-6 && r.days === c.want.days && r.receivedValue === c.want.received;
    } else {
      const r = analyze(c.input, ctx); const v = r.verdict;
      got = v + (r.reasons?.length ? " [" + r.reasons.map((x) => x.id).join(",") + "]" : "");
      ok = c.expect === "ANY" ? ["HIGH", "CAUTION", "FEW_SIGNS", "NEED_INFO", "OUT_OF_SCOPE", "EMPTY", "TOO_LONG"].includes(v) : c.expect === "HIGH" ? v === "HIGH" : c.expect === "WARN" ? WARN.has(v) : c.expect === "NOWARN" ? !WARN.has(v) : v === c.expect.slice(6);
      if (r.ms != null && r.ms > 200) { ok = false; got += " slow:" + r.ms.toFixed(0); }
    }
  } catch (e) { err = e.message; got = "THREW " + e.message; }
  results.push({ ...c, ok, got, err });
}
const ms = performance.now() - t0;
const byCat = {};
for (const r of results) { const b = (byCat[r.cat] ??= { n: 0, pass: 0, subs: {} }); b.n++; if (r.ok) b.pass++;
  const s = (b.subs[r.sub] ??= { n: 0, pass: 0 }); s.n++; if (r.ok) s.pass++; }
const pass = results.filter((r) => r.ok).length;
console.log(`\nThird 5,000-case suite: ${pass} passed, ${results.length - pass} failed (${(pass / results.length * 100).toFixed(2)}%) in ${(ms / 1000).toFixed(1)} s; crashes: ${results.filter((r) => r.err).length}\n`);
for (const [cat, b] of Object.entries(byCat))
  console.log(`${cat.padEnd(34)} ${String(b.pass).padStart(5)}/${String(b.n).padEnd(5)} ${b.pass === b.n ? "✓" : "✗ " + Object.entries(b.subs).filter(([, s]) => s.pass < s.n).map(([k, s]) => `${k} ${s.pass}/${s.n}`).join(", ")}`);
const fails = results.filter((r) => !r.ok);
if (fails.length) {
  console.log("\nFailures (up to 3 per sub-group):");
  const g = {}; for (const f of fails) (g[f.cat + " › " + f.sub] ??= []).push(f);
  for (const [k, list] of Object.entries(g)) { console.log(`\n  ${k}  (${list.length})`);
    for (const f of list.slice(0, 3)) console.log(`    want ${f.fn === "cost" ? JSON.stringify(f.want) : f.expect} | got ${f.got} | ${String(f.input).slice(0, 170).replace(/[\r\n]/g, "⏎")}`); }
}
const ji = process.argv.indexOf("--json");
if (ji > 0) fs.writeFileSync(process.argv[ji + 1], JSON.stringify(fails.map(({ cat, sub, input, expect, got, want }) => ({ cat, sub, input, expect, want, got })), null, 1));
if (process.argv.includes("--strict") && fails.length) process.exit(1);
