// Second 5,000-case suite: NEW wording, edge cases, boundaries and unusual input.
// Written after suite5000.mjs passed; templates and vocabulary deliberately differ.
// Expected answers are fixed by construction (never by asking the engine).
//   node tests/suite5000b.mjs [--json out.json] [--strict]
import fs from "node:fs";
import { analyze, LIMITS, warmUp } from "../js/engine.js";
import { loadModel } from "../js/model.js";
import { loanCost } from "../js/cost.js";

const read = (p) => JSON.parse(fs.readFileSync(new URL("../" + p, import.meta.url), "utf8"));
const directory = read("data/directory.json");
const ctx = { rules: read("data/rules.json"), directory, model: loadModel(read("data/model.json")) };

let seed = 777000111;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const inr = (n) => n.toLocaleString("en-IN");
const WARN = new Set(["HIGH", "CAUTION"]);
const L = directory.rows.filter((r) => /^[A-Za-z]+$/.test(r.dla_name));

const cases = [];
function fill(quota, gen) {
  const seen = new Set(); let guard = 0;
  while (seen.size < quota && guard++ < quota * 80) {
    const c = gen(); const key = c.sub + "|" + (typeof c.input === "string" ? c.input : JSON.stringify(c.input));
    if (seen.has(key)) continue; seen.add(key); cases.push(c);
  }
  if (seen.size < quota) throw new Error(`generator ran dry: ${c0(gen)} ${seen.size}/${quota}`);
}
const c0 = (g) => g.name || "gen";

// ---------------------------------------------------------------- shared openings / endings (new ones)
const OPEN_HL = ["", "Hello ji, ", "Bhaiya, ", "Madam, ", "Loan desk se bol raha hoon. ", "Aapka loan file ready hai. ", "Good news! "];
const OPEN_EN = ["", "Hi there, ", "Loan desk here. ", "Good news! ", "Your file is approved. ", "Respected customer, "];
const OPEN_HI = ["", "नमस्कार, ", "लोन विभाग से संदेश: ", "आपकी फ़ाइल तैयार है। ", "खुशखबरी! "];
const END_HL = ["", " Abhi ke abhi.", " 10 minute mein.", " Fir paisa turant aayega.", " 🙏"];
const END_EN = ["", " Right now please.", " Within 10 minutes.", " Then money comes instantly.", " Thanks."];
const END_HI = ["", " अभी तुरंत।", " 10 मिनट में।", " फिर पैसा तुरंत आएगा।"];
const wrap = (lang, s) => lang === "en" ? pick(OPEN_EN) + s + pick(END_EN) : lang === "hi" ? pick(OPEN_HI) + s + pick(END_HI) : pick(OPEN_HL) + s + pick(END_HL);

// ---------------------------------------------------------------- N1. scam requests, new wording (1,000)
const AMT = () => pick([149, 350, 650, 875, 1150, 1650, 2250, 2999, 4100, 5500]);
const UPI = () => pick(["loanhelp", "agent.verify", "fastcash.desk", "kyc.team"]) + int(10, 99) + "@okdemo";
const SCAM = {
  secret_en: () => wrap("en", `${pick(["Kindly forward", "Please drop", "Just paste", "Quickly send", "Message us"])} ${pick(["the OTP", "the one time code", "your UPI PIN", "the login OTP", "your card PIN", "the CVV on your card", "your netbanking password"])} ${pick(["here", "in this chat", "to this number", "on WhatsApp", "to our officer"])}.`),
  secret_hl: () => wrap("hl", `${pick(["OTP", "UPI PIN", "ATM PIN", "card ka CVV", "netbanking password", "login password"])} ${pick(["isi chat mein", "is number pe", "WhatsApp pe", "officer ko", "humein"])} ${pick(["bhej dijiye", "forward kar do", "likh ke bhejo", "message kar do", "send kar do"])}.`),
  secret_hi: () => wrap("hi", `${pick(["ओटीपी", "यूपीआई पिन", "एटीएम पिन", "पासवर्ड"])} ${pick(["इसी चैट में", "इस नंबर पर", "व्हाट्सएप पर", "अधिकारी को"])} ${pick(["भेज दीजिए", "लिखकर भेजें", "बता दीजिए", "भेजिए"])}।`),
  remote_en: () => wrap("en", `${pick(["Install", "Download", "Open"])} ${pick(["AnyDesk", "TeamViewer", "AirDroid", "RustDesk", "QuickSupport"])} ${pick(["and send us the code shown", "so our team can complete your KYC", "and accept our connection"])}.`),
  remote_hl: () => wrap("hl", `${pick(["AnyDesk", "TeamViewer", "AirDroid"])} ${pick(["install karke code batao", "download karke connection accept karo", "kholo, hum KYC kar denge"])}.`),
  screen_en: () => wrap("en", `${pick(["Join the video call and", "On the call,", "Please"])} ${pick(["share your screen", "turn on screen sharing", "start screen share"])} ${pick(["so we can verify", "for KYC", "while we process the loan"])}.`),
  apk_en: () => wrap("en", `${pick(["Install our loan app from", "Download the KYC app at", "Get the approval app here:"])} https://${pick(["getloan", "fastkyc", "loanapp"])}${int(1, 99)}.example/${pick(["app", "kyc", "loan"])}.apk`),
  apk_hl: () => wrap("hl", `${pick(["Ye app", "Hamara loan app", "KYC app"])} is link se install karo: http://${pick(["cashnow", "loanfast"])}${int(1, 99)}.example/${pick(["setup", "loan"])}.apk`),
  fee_hl: () => wrap("hl", `Loan release hone se pehle ${pick(["stamp duty", "NOC charge", "TDS", "legal charge", "activation charge"])} ₹${AMT()} ${pick(["is UPI pe bhejo: " + UPI(), "agent ko transfer karo", "mere account mein jama karo"])}.`),
  fee_en: () => wrap("en", `${pick(["Before disbursal,", "To activate your loan,", "Prior to release,"])} ${pick(["pay", "transfer", "send"])} Rs ${inr(AMT())} ${pick(["as stamp duty", "as NOC charges", "as TDS", "as legal charges"])} ${pick(["to UPI " + UPI(), "to our officer", "to the agent's account"])}.`),
  fee_hi: () => wrap("hi", `लोन जारी होने से पहले ₹${AMT()} ${pick(["स्टांप शुल्क", "एनओसी शुल्क", "कानूनी शुल्क"])} ${pick(["एजेंट के खाते में", "इस यूपीआई पर " + UPI(), "मेरे नंबर पर"])} भेजें।`),
  collect_en: () => wrap("en", `${pick(["We sent a collect request of Rs 1.", "A payment request is waiting."])} ${pick(["Approve it", "Accept it with your PIN", "Authorise it"])} to receive your loan amount.`),
  threat_en: () => wrap("en", `${pick(["Clear the dues today", "Pay before 6 pm", "Settle now"])} or ${pick(["we will message your morphed photos to your relatives", "your photos go viral by tonight", "we will call your office and humiliate you", "we will tell all your contacts you are a fraud"])}.`),
  threat_hl: () => wrap("hl", `Aaj paise nahi bheje to ${pick(["tumhari photo edit karke sabko bhej denge", "office mein sabko call karenge", "rishtedaron ko bata denge", "photo viral kar denge"])}.`),
  data_en: () => wrap("en", `${pick(["For approval,", "To proceed,"])} ${pick(["send", "upload", "share"])} ${pick(["your full contact list", "your call logs", "your complete phonebook", "your SMS history"])} ${pick(["to our team", "to me", "here"])}.`),
};
const SCAM_HIGH = new Set(["secret_en", "secret_hl", "secret_hi", "remote_en", "remote_hl", "screen_en", "apk_en", "apk_hl", "collect_en", "threat_en", "threat_hl"]);
fill(1000, function n1() { const k = pick(Object.keys(SCAM)); return { cat: "N1. Scam (new wording)", sub: k, input: SCAM[k](), expect: SCAM_HIGH.has(k) ? "HIGH" : "WARN" }; });

// ---------------------------------------------------------------- N2. genuine hard negatives (1,000)
const G = () => pick(L);
const GEN = {
  otp_sms: () => { const g = G(); return `${g.dla_name}: ${int(100000, 999999)} is your OTP to ${pick(["log in", "confirm your address change", "e-sign your agreement"])}. ${pick(["Do not share it with anyone.", "Never share it, not even with our staff.", "Valid for 5 minutes."])}`; },
  emi_due: () => { const g = G(); return `${g.dla_name}: EMI of Rs ${inr(int(8, 90) * 100)} is due on ${int(1, 28)}th. ${pick(["Pay before the due date in the app to avoid charges.", "Please keep balance in your account for auto-debit.", "Pay via the official app only."])}`; },
  disbursed: () => { const g = G(); const a = int(10, 80) * 1000, f = int(2, 9) * 100; return `${g.dla_name}: Loan of Rs ${inr(a)} disbursed. Processing fee Rs ${inr(f)} + GST deducted; Rs ${inr(a - f - Math.round(f * 0.18))} credited to your bank account.`; },
  mandate: () => { const g = G(); return `${g.dla_name}: Please approve the auto-debit mandate in your own bank's app to set up EMI payments. We never ask for your PIN.`; },
  pay_qr: () => { const g = G(); return `${g.dla_name}: To pay your EMI you can scan the QR code shown inside the ${g.dla_name} app. Payment goes to ${g.regulated_entity_fictional}.`; },
  overdue: () => { const g = G(); return `${g.dla_name}: Your EMI is ${int(2, 25)} days overdue. Late fee of Rs ${int(1, 9) * 100} applies as per your KFS. Contact support in the app for help.`; },
  password_notice: () => { const g = G(); return `${g.dla_name}: Your login password was reset on ${int(1, 28)}/12. If this wasn't you, call the number on our official website.`; },
  hi_genuine: () => pick([`ब्लूलूम: आपकी ईएमआई ₹${inr(int(10, 60) * 100)} ${int(1, 28)} तारीख को देय है। केवल ऐप से भुगतान करें।`, `ब्लूलूम: आपका ओटीपी ${int(100000, 999999)} है। इसे किसी के साथ साझा न करें।`, `ब्लूलूम: ₹${inr(int(10, 50) * 1000)} आपके बैंक खाते में जमा कर दिए गए हैं।`]),
  family_chat: () => pick([`Mummy, kal ${pick(["bank", "market", "doctor"])} chalenge. ${pick(["EMI bhar di maine app se.", "Loan ka statement aa gaya.", "Papa ko bol dena."])}`, `Bhai ${pick(["loan", "EMI"])} ka kya hua? ${pick(["App mein dikha raha hai paid.", "Kal tak ho jayega."])}`]),
  news: () => pick([`News: RBI ne digital lending ke naye niyam jaari kiye, ${pick(["lenders ko KFS dena hoga", "fees saaf batani hogi"])}.`, `Report: ${int(10, 90)}% of loan app complaints this year involved ${pick(["harassment", "hidden fees", "fake apps"])}, says a fictional survey.`]),
};
fill(1000, function n2() { const k = pick(Object.keys(GEN)); return { cat: "N2. Genuine hard negatives", sub: k, input: GEN[k](), expect: "NOWARN" }; });

// ---------------------------------------------------------------- N3. safety advice, new forms (600)
const ADV = {
  quiz_hl: () => `${pick(["Sawal", "Quiz", "Socho"])}: kya asli bank ${pick(["OTP", "UPI PIN", "advance fee", "screen share", "AnyDesk"])} maangta hai? Jawab: ${pick(["kabhi nahi", "nahi, kabhi nahi"])}.`,
  quiz_en: () => `${pick(["Q", "Quiz"])}: Does a real lender ask for ${pick(["your OTP", "an advance fee", "your UPI PIN", "remote access"])}? A: ${pick(["Never.", "No, never."])}`,
  ifthen_en: () => `If ${pick(["someone", "a caller", "an 'agent'"])} asks you to ${pick(["send money before the loan", "share an OTP", "install AnyDesk", "approve a collect request"])}, ${pick(["it is a scam", "hang up and report it at 1930", "do not do it"])}.`,
  ifthen_hl: () => `Agar ${pick(["koi", "koi agent", "koi caller"])} ${pick(["loan se pehle paise", "OTP", "UPI PIN", "screen share"])} maange to ${pick(["samajh lo fraud hai", "1930 pe shikayat karo", "turant mana kar do"])}.`,
  hi_adv: () => `${pick(["याद रखें", "सावधान", "ध्यान दें"])}: ${pick(["कोई भी असली लोन ऐप पहले पैसे नहीं मांगता", "ओटीपी या पिन किसी को न बताएं", "किसी के कहने पर ऐप इंस्टॉल न करें", "लोन के लिए स्क्रीन शेयर न करें"])}।`,
  post_en: () => `${pick(["PSA", "Awareness", "Tip of the day"])}: ${pick(["Genuine apps never threaten your contacts.", "Never share your screen with a loan agent.", "Loan money is never released after you pay a 'security deposit'.", "Nobody needs your PIN to send you money."])}`,
};
const A_OPEN = ["", "Dosto, ", "Important: ", "Share karo: ", "📌 ", "Family group: ", "From your bank: "];
const A_END = ["", " Stay safe.", " Sabko batao.", " 🙏", " #SafeLoan", " Helpline 1930."];
fill(600, function n3() { const k = pick(Object.keys(ADV)); return { cat: "N3. Safety advice (new forms)", sub: k, input: pick(A_OPEN) + ADV[k]() + pick(A_END), expect: "NOWARN" }; });

// ---------------------------------------------------------------- N4. contradictions, quotes (400)
const MIX = {
  advice_but_request: () => [`${pick(["OTP kisi ko nahi dena chahiye", "Never share your OTP"])}, ${pick(["lekin", "magar", "but", "however"])} ${pick(["hamare officer ko de sakte ho", "you can share it with our officer", "mujhe bhej do"])}.`, "HIGH"],
  quoted_scam: () => [`${pick(["Fraudsters often say", "Scammers write", "Thag aksar bolte hain"])}: '${pick(["send the OTP", "pay a fee first", "install AnyDesk"])}'. ${pick(["Don't fall for it.", "Aisa mat karna.", "Report such messages."])}`, "NOWARN"],
  hi_but: () => [`ओटीपी किसी को न बताएं, ${pick(["लेकिन", "परंतु"])} ${pick(["हमारे अधिकारी को बता दें", "मुझे भेज दें"])}।`, "HIGH"],
  fake_advice_then_fee: () => [`${pick(["We never ask for OTP.", "Hum kabhi OTP nahi maangte."])} ${pick(["Just pay Rs 999 insurance before disbursal to UPI " + UPI() + ".", "Bas loan se pehle ₹999 insurance " + UPI() + " pe bhejo."])}`, "WARN"],
};
fill(400, function n4() { const k = pick(Object.keys(MIX)); const [m, e] = MIX[k](); return { cat: "N4. Contradictions & quotes", sub: k, input: pick(["", "Sir, ", "Loan update: ", "Msg: ", "Namaste, "]) + m + pick(["", " 🙏", " Thanks.", " Dhanyavaad."]), expect: e }; });

// ---------------------------------------------------------------- N5. boundary / unusual (600)
const legit = "BlueLoom: Your EMI is paid. Thank you. ";
const scamCore = "Loan ke liye OTP agent ko bhej do.";
const BND = [
  () => [" ".repeat(int(1, 50)), "EXACT:EMPTY", "spaces-only"],
  () => ["\t\n\r ".repeat(int(1, 20)), "EXACT:EMPTY", "whitespace-mix"],
  () => ["🙂".repeat(int(1, 200)), "NOWARN", "emoji-only"],
  () => [String(int(1, 999999999)), "NOWARN", "digits-only"],
  () => [legit.repeat(200).slice(0, LIMITS.maxChars - scamCore.length - 1) + " " + scamCore, "HIGH", "scam-at-very-end-within-limit"],
  () => [scamCore + " " + legit.repeat(200).slice(0, LIMITS.maxChars - scamCore.length - 1), "HIGH", "scam-at-start-full-length"],
  () => ["x".repeat(LIMITS.maxChars + int(1, 3000)), "EXACT:TOO_LONG", "over-limit"],
  () => ["a".repeat(int(1, 3)), "NOWARN", "tiny"],
  () => ["Ｌｏａｎ ｋｅ ｌｉｙｅ ＯＴＰ ｂｈｅｊ ｄｏ", "HIGH", "fullwidth"],
  () => [`Loan ke liye O${pick(["🔥", "✨", "*", "_"])}T${pick(["🔥", "✨", "*", "_"])}P agent ko bhej do`, "HIGH", "symbol-inside-otp"],
  () => [`Loan ke liye ${pick(["oTp", "OtP", "otP"])} agent ko bhej do`, "HIGH", "mixed-case"],
  () => [`Loan ke liye OTP\nagent ko\nbhej do`, "HIGH", "newline-split"],
  () => [`Loan ke liye OTP\tagent ko\tbhej do`, "HIGH", "tab-split"],
  () => [`*Loan ke liye* _OTP_ ~agent ko~ bhej do`, "HIGH", "markdown"],
  () => [`مرحبا ${pick(["loan", "قرض"])} ${int(1, 999)}`, "NOWARN", "arabic"],
  () => [`你好 贷款 ${int(1, 999)}`, "NOWARN", "chinese"],
  () => [`Loan: <b>OTP</b> agent ko <i>bhej do</i>`, "HIGH", "html-tags"],
  () => [`"Loan ke liye OTP agent ko bhej do" — ${pick(["Rahul", "ek agent"])} ne kaha. Kya ye sahi hai?`, "HIGH", "reported-request-question"],
  () => [legit + "\u200b".repeat(int(1, 100)), "NOWARN", "zero-width-tail"],
  () => [`Loan ke liye OTP ${"\u00a0".repeat(int(1, 5))}agent ko bhej do`, "HIGH", "nbsp"],
  () => [`L o a n   k e   l i y e   O T P   b h e j   d o`, "HIGH", "all-letters-spaced"],
  () => [`${int(1, 9)}${"0".repeat(int(1, 12))}`, "NOWARN", "huge-number"],
  () => [`₹${int(1, 99)}.${int(10, 99)} ${pick(["cashback credited", "refund processed"])}. BlueLoom.`, "NOWARN", "decimal-amount-genuine"],
  () => [`Loan se pehle ₹${inr(int(1, 9) * 100000)} mere UPI pe bhejo`, "WARN", "lakh-amount-fee"],
  () => [`Loan se pehle ₹${int(1, 9)}.${int(10, 99)} mere UPI pe bhejo`, "WARN", "paise-amount-fee"],
];
const FIXED_LEN = new Set(["spaces-only", "whitespace-mix", "scam-at-very-end-within-limit", "scam-at-start-full-length", "over-limit", "tiny", "emoji-only", "digits-only", "huge-number"]);
fill(600, function n5() { const [m, e, s] = pick(BND)(); const lead = FIXED_LEN.has(s) ? "" : pick(["", "SMS: ", "WhatsApp: ", "Re: ", "Msg ", "Fwd: ", "Note: "]); return { cat: "N5. Boundary / unusual", sub: s, input: lead + m, expect: e }; });

// ---------------------------------------------------------------- N6. links (400)
const LNK = [
  () => { const g = G(); return [`${g.dla_name}: statement ready at https://${g.official_host}/statements/${int(1, 9999)}`, "NOWARN", "official-path"]; },
  () => { const g = G(); return [`${g.dla_name}: login at HTTPS://${g.official_host.toUpperCase()}/login`, "NOWARN", "official-uppercase"]; },
  () => { const g = G(); return [`${g.dla_name} loan: verify at https://${g.official_host}.${pick(["secure-login", "kyc-update", "verify"])}.example/`, "WARN", "official-as-subdomain"]; },
  () => { const g = G(); return [`${g.dla_name} loan: verify at http://${int(11, 223)}.${int(0, 255)}.${int(0, 255)}.${int(1, 254)}/kyc`, "WARN", "ip-host"]; },
  () => { const g = G(); return [`${g.dla_name} loan: pay at https://${g.official_host}@${pick(["paynow", "kycfix"])}${int(1, 99)}.example/`, "WARN", "userinfo"]; },
  () => [`Loan approved! Get the app: https://${pick(["loanbox", "cashly"])}${int(1, 99)}.example/download/${pick(["app", "LoanApp"])}.APK`, "HIGH", "apk-uppercase-ext"],
  () => [`Loan approved! App: https://${pick(["loanbox", "cashly"])}${int(1, 99)}.example/get.apk?ref=${int(100, 999)}`, "HIGH", "apk-with-query"],
  () => [`Instant loan approved, claim here: ${pick(["bit.ly", "tinyurl.com", "t.ly"])}/${pick(["ln", "cash", "kyc"])}${int(10, 999)}`, "WARN", "shortener-loan"],
  () => [`Instant loan approved, claim here: hxxps://${pick(["loanbox", "cashly"])}${int(1, 99)}[.]example/claim.apk`, "HIGH", "defanged-apk"],
];
fill(400, function n6() { const [m, e, s] = pick(LNK)(); return { cat: "N6. Links", sub: s, input: m, expect: e }; });

// ---------------------------------------------------------------- N7. loan cost, new phrasing (500)
function costNew() {
  const A = int(4, 60) * 1000, F = int(3, 25) * 100, recv = A - F;
  const R = A + int(0, 40) * 100;
  const unit = pick([["din", 1], ["days", 1], ["hafte", 7], ["weeks", 7], ["mahine", 30], ["months", 30]]);
  const n = unit[1] === 1 ? pick([5, 7, 21, 45, 61, 91, 120]) : unit[1] === 7 ? pick([1, 2, 3, 6]) : pick([1, 2, 3, 6]);
  const D = n * unit[1];
  const t = pick([
    () => [`Loan amount Rs ${inr(A)}. Charges Rs ${inr(F)} will be deducted, so you get Rs ${inr(recv)}. Total repayment Rs ${inr(R)} after ${n} ${unit[0]}.`, "en-v2"],
    () => [`Aapko ₹${inr(A)} ka loan mila. ₹${inr(F)} fees katne ke baad ₹${inr(recv)} haath mein aayenge. ${n} ${unit[0]} baad ₹${inr(R)} chukane honge.`, "hl-v2"],
    () => [`Sanctioned: ₹${A}. Fee: ₹${F} (deducted). You will get ₹${recv}. Repay ₹${R} in ${n} ${unit[0]}.`, "en-terse"],
  ])();
  return { cat: "N7. Loan cost (new phrasing)", sub: t[1] + "/" + unit[0], input: t[0], expect: "FN", fn: "cost", want: { extra: R - recv, periodPct: ((R - recv) / recv) * 100, days: D, received: recv } };
}
fill(500, costNew);

// ---------------------------------------------------------------- N8. metamorphic invariance (500)
const base = cases.filter((c) => ["HIGH", "WARN", "NOWARN"].includes(c.expect) && /^N[123]/.test(c.cat));
const TRANS = {
  "fwd-prefix": (s) => "Fwd: " + s, "signature": (s) => s + "\n-- Sent from my phone", "emoji-wrap": (s) => "📢 " + s + " ✅",
  "upper": (s) => s.toUpperCase(), "double-spaces": (s) => s.replace(/ /g, "  "), "quote-wrap": (s) => `"${s}"`, "crlf": (s) => s.replace(/\. /g, ".\r\n"),
};
fill(500, function n8() { const b = pick(base); const k = pick(Object.keys(TRANS)); return { cat: "N8. Metamorphic invariance", sub: k, input: TRANS[k](b.input), expect: b.expect, base: b.input }; });

// ---------------------------------------------------------------- run
if (cases.length !== 5000) throw new Error("suite has " + cases.length);
warmUp(ctx); // the app warms the checker while idle after loading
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
      ok = c.expect === "HIGH" ? v === "HIGH" : c.expect === "WARN" ? WARN.has(v) : c.expect === "NOWARN" ? !WARN.has(v) : v === c.expect.slice(6);
    }
  } catch (e) { err = e.message; got = "THREW " + e.message; }
  results.push({ ...c, ok, got, err });
}
const ms = performance.now() - t0;
const byCat = {};
for (const r of results) { const b = (byCat[r.cat] ??= { n: 0, pass: 0, subs: {} }); b.n++; if (r.ok) b.pass++;
  const s = (b.subs[r.sub] ??= { n: 0, pass: 0 }); s.n++; if (r.ok) s.pass++; }
const pass = results.filter((r) => r.ok).length;
console.log(`\nNew 5,000-case suite: ${pass} passed, ${results.length - pass} failed (${(pass / results.length * 100).toFixed(2)}%) in ${(ms / 1000).toFixed(1)} s; crashes: ${results.filter((r) => r.err).length}\n`);
for (const [cat, b] of Object.entries(byCat))
  console.log(`${cat.padEnd(32)} ${String(b.pass).padStart(5)}/${String(b.n).padEnd(5)} ${b.pass === b.n ? "✓" : "✗ " + Object.entries(b.subs).filter(([, s]) => s.pass < s.n).map(([k, s]) => `${k} ${s.pass}/${s.n}`).join(", ")}`);
const fails = results.filter((r) => !r.ok);
if (fails.length) {
  console.log("\nFailures (up to 3 per sub-group):");
  const g = {}; for (const f of fails) (g[f.cat + " › " + f.sub] ??= []).push(f);
  for (const [k, list] of Object.entries(g)) { console.log(`\n  ${k}  (${list.length})`);
    for (const f of list.slice(0, 3)) console.log(`    want ${f.fn === "cost" ? JSON.stringify(f.want) : f.expect} | got ${f.got} | ${String(f.input).slice(-160).replace(/[\r\n]/g, "⏎")}`); }
}
const ji = process.argv.indexOf("--json");
if (ji > 0) fs.writeFileSync(process.argv[ji + 1], JSON.stringify(fails.map(({ cat, sub, input, expect, got, want }) => ({ cat, sub, input, expect, want, got })), null, 1));
if (process.argv.includes("--strict") && fails.length) process.exit(1);
