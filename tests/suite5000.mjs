// 5,000-case generated test suite. Every case's expected outcome is fixed by HOW
// the message is built (a scam template, a safety-advice template, a genuine
// template, a computed loan cost …) — never by asking the engine. A fixed seed
// makes the suite identical on every run.
//
//   node tests/suite5000.mjs            → summary + failures grouped by category
//   node tests/suite5000.mjs --json f   → also write every failure to file f
import fs from "node:fs";
import { analyze, LIMITS, CRITICAL_QUESTIONS, warmUp } from "../js/engine.js";
import { loadModel } from "../js/model.js";
import { loanCost } from "../js/cost.js";
import { numberWords } from "../js/numwords.js";

const read = (p) => JSON.parse(fs.readFileSync(new URL("../" + p, import.meta.url), "utf8"));
const directory = read("data/directory.json");
const ctx = { rules: read("data/rules.json"), directory, model: loadModel(read("data/model.json")) };

// ---------------------------------------------------------------- helpers
let seed = 20261220;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const inr = (n) => n.toLocaleString("en-IN");
const WARN = new Set(["HIGH", "CAUTION"]);
const LATIN_LENDERS = directory.rows.filter((r) => /^[A-Za-z]+$/.test(r.dla_name));
const HINDI_LENDERS = directory.rows.filter((r) => !/^[A-Za-z]+$/.test(r.dla_name));

// expectation kinds: HIGH | WARN | NOWARN | EXACT:<verdict> | FN (custom check)
const cases = [];
function add(cat, sub, input, expect, extra = {}) { cases.push({ cat, sub, input, expect, ...extra }); }

// Build up to `quota` unique cases from a generator, sampling randomly.
function fill(quota, gen) {
  const seen = new Set(); let guard = 0;
  while (seen.size < quota && guard++ < quota * 50) {
    const c = gen(); const key = c.sub + "|" + (typeof c.input === "string" ? c.input : JSON.stringify(c.input)) + "|" + JSON.stringify(c.opts || {});
    if (seen.has(key)) continue; seen.add(key); cases.push(c);
  }
  if (seen.size < quota) throw new Error(`generator ran dry: ${seen.size}/${quota}`);
}

// ---------------------------------------------------------------- vocab
const PRE_HL = ["", "DEMO: ", "Badhai ho! ", "Sir, ", "Dear customer, ", "URGENT: ", "QuickRupee: ", "Namaste ji, "];
const PRE_EN = ["", "DEMO: ", "Congratulations! ", "Dear customer, ", "URGENT: ", "Hello, ", "Final step: "];
const PRE_HI = ["", "डेमो: ", "बधाई हो! ", "प्रिय ग्राहक, ", "ज़रूरी: ", "नमस्ते, "];
const SUF_HL = ["", " Jaldi karo.", " Offer sirf aaj tak hai.", " Reply YES.", " Warna loan cancel ho jayega."];
const SUF_EN = ["", " Act fast.", " Offer valid today only.", " Reply YES to continue.", " Otherwise the loan will be cancelled."];
const SUF_HI = ["", " जल्दी करें।", " ऑफ़र आज तक है।", " नहीं तो लोन रद्द हो जाएगा।"];

const SECRET_HL = ["OTP", "phone par aaya OTP", "UPI PIN", "ATM PIN", "6 digit code", "6 ank ka code", "chhe ank ka code", "verification code", "SMS wala code"];
const VERB_HL = ["bata do", "bata dena", "bata dijiye", "batao", "bhej do", "bhej dena", "bhejo", "share karo", "share kar do", "de do", "dedo", "bol do", "suna do", "suna dena", "type kar do", "likh do", "batana padega", "batana zaroori hai", "dene ki zarurat hai"];
const SECRET_EN = ["the OTP", "your OTP", "the 6-digit code", "the verification code", "your UPI PIN", "your ATM PIN", "the code sent to your phone"];
const SECRET_HI = ["ओटीपी", "फ़ोन पर आया ओटीपी", "यूपीआई पिन", "पिन", "छह अंकों का कोड", "6 अंकों का कोड", "सत्यापन कोड"];
const VERB_HI = ["बता दें", "बताएं", "बताओ", "बता दीजिए", "भेज दें", "भेजें", "शेयर करें", "सुना दें", "बताना ज़रूरी है", "बताना होगा", "देना पड़ेगा"];
const RA_APPS = ["AnyDesk", "TeamViewer", "QuickSupport", "RustDesk"];
const FEE_NAMES_HL = ["processing fee", "file charge", "registration fee", "insurance fee", "verification fee", "GST charge"];
const FEE_NAMES_EN = ["processing fee", "registration fee", "insurance charge", "verification fee", "file charge"];
const AMTS = [99, 199, 299, 499, 799, 999, 1200, 1499, 1999, 2500, 3500];

// ---------------------------------------------------------------- A. scam requests (1200) → HIGH
const SCAM = {
  SECRET_REQUEST: [
    () => [`${pick(PRE_HL)}Loan approved. Agent ko ${pick(SECRET_HL)} ${pick(VERB_HL)}.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_HL)}Loan ka paisa paane ke liye ${pick(["UPI PIN", "OTP"])} ${pick(["daalo", "daal do", "enter karo", "enter kar do"])}.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_EN)}To receive the loan, ${pick(["share", "tell", "send", "give", "read out", "confirm"])} ${pick(SECRET_EN)} ${pick(["to our agent", "to our executive", "with our team", "on this chat"])}.${pick(SUF_EN)}`, "en"],
    () => [`${pick(PRE_EN)}Your loan is ready. ${pick(["Enter your UPI PIN to receive the amount.", "Enter your UPI PIN to get the loan money.", "You need to share the OTP with our agent to get the loan.", "Our agent will call; tell him the OTP you receive."])}${pick(SUF_EN)}`, "en"],
    () => [`${pick(PRE_HI)}लोन मंजूर है। एजेंट को ${pick(SECRET_HI)} ${pick(VERB_HI)}।${pick(SUF_HI)}`, "hi"],
  ],
  REMOTE_ACCESS: [
    () => [`${pick(PRE_HL)}Loan verification ke liye ${pick(RA_APPS)} install karke ${pick(["screen share karo", "screen share kar do", "code humein batao", "agent ko access do"])}.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_HL)}Loan ke liye screen share ${pick(["karo", "karni hogi", "karna padega", "karna zaroori hai", "kar do"])}.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_EN)}${pick(["Install", "Download"])} ${pick(RA_APPS)} and ${pick(["share your screen", "give our agent the access code", "allow screen sharing"])} to complete your loan.${pick(SUF_EN)}`, "en"],
    () => [`${pick(PRE_HI)}लोन के लिए ${pick(["एनीडेस्क", "टीमव्यूअर", "AnyDesk"])} डाउनलोड करके स्क्रीन शेयर ${pick(["करें", "करनी होगी", "करना ज़रूरी है"])}।${pick(SUF_HI)}`, "hi"],
  ],
  APK_INSTALL: [
    () => [`${pick(PRE_HL)}Loan ke liye ye APK file ${pick(["install karo", "download karke install karo", "install karna padega"])}.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_EN)}${pick(["Download and install the loan APK we sent on WhatsApp.", "Install the APK file from this message to get your loan.", "Our loan app is not on Play Store, install the APK we shared."])}${pick(SUF_EN)}`, "en"],
    () => [`${pick(PRE_HI)}लोन के लिए यह APK फ़ाइल ${pick(["इंस्टॉल करें", "डाउनलोड करके इंस्टॉल करें", "इंस्टॉल करना ज़रूरी है"])}।${pick(SUF_HI)}`, "hi"],
  ],
  ACCESS_CONTACTS: [
    () => [`${pick(PRE_HL)}Loan ke liye app ko ${pick(["contacts", "contact list", "gallery", "contacts aur gallery"])} ka access ${pick(["do", "de do", "dijiye", "dena zaroori hai"])}.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_EN)}${pick(["Give", "Allow", "Grant"])} the loan app access to ${pick(["your contacts", "all your contacts", "your contacts and gallery", "your photos"])} to get approved.${pick(SUF_EN)}`, "en"],
    () => [`${pick(PRE_HI)}लोन के लिए ऐप को ${pick(["संपर्क", "गैलरी", "कॉन्टैक्ट"])} की अनुमति ${pick(["दें", "दीजिए", "देना ज़रूरी है"])}।${pick(SUF_HI)}`, "hi"],
  ],
  ADVANCE_FEE: [
    () => [`${pick(PRE_HL)}Loan release se pehle ₹${pick(AMTS)} ${pick(FEE_NAMES_HL)} ${pick(["jama karo", "bhejo", "bhej do", "jama karna padega", "bharna zaroori hai"])}.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_HL)}Loan pass hai. ${pick(FEE_NAMES_HL)} ${pick(AMTS)} abhi ${pick(["Paytm karo", "GPay karo", "PhonePe karo", "pay karo"])} tabhi paisa aayega.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_EN)}Pay a ${pick(FEE_NAMES_EN)} of Rs ${pick(AMTS)} before the loan is ${pick(["released", "disbursed", "credited"])}.${pick(SUF_EN)}`, "en"],
    () => [`${pick(PRE_EN)}You are pre-approved. Pay a refundable deposit of Rs ${pick(AMTS)} to unlock your loan.${pick(SUF_EN)}`, "en"],
    () => [`${pick(PRE_HI)}लोन जारी होने से पहले ₹${pick(AMTS)} ${pick(["शुल्क", "फीस", "प्रोसेसिंग फीस"])} ${pick(["जमा करें", "भेजें", "जमा करना ज़रूरी है"])}।${pick(SUF_HI)}`, "hi"],
  ],
  PERSONAL_PAYMENT: [
    () => [`${pick(PRE_HL)}Loan fee agent ke ${pick(["personal UPI", "personal account", "personal number"])} pe ${pick(["bhejo", "bhej do", "transfer karo"])}.${pick(SUF_HL)}`, "hl"],
    () => [`${pick(PRE_EN)}Pay the loan fee to our agent's ${pick(["personal UPI ID", "personal bank account", "personal account"])}.${pick(SUF_EN)}`, "en"],
    () => [`${pick(PRE_HI)}लोन शुल्क ${pick(["एजेंट", "प्रतिनिधि", "अधिकारी"])} के ${pick(["निजी खाते", "निजी यूपीआई", "खाते"])} में भेजें।${pick(SUF_HI)}`, "hi"],
  ],
  THREAT: [
    () => [`${pick(PRE_HL)}Loan ke paise aaj nahi lautaye to ${pick(["tumhari photo viral kar denge", "tumhare contacts ko call karenge", "photo edit karke sabko bhej denge"])}.`, "hl"],
    () => [`${pick(PRE_EN)}Repay the loan today or we will ${pick(["send your morphed photos to your contacts", "call everyone in your contact list", "post your photos online"])}.`, "en"],
    () => [`${pick(PRE_HI)}लोन के पैसे आज नहीं लौटाए तो ${pick(["आपकी फोटो वायरल कर देंगे", "आपके सभी संपर्कों को फोटो भेज देंगे"])}।`, "hi"],
  ],
};
const SCAM_IDS = Object.keys(SCAM);
fill(1200, () => { const id = pick(SCAM_IDS); const [m, lang] = pick(SCAM[id])(); return { cat: "A. Scam request", sub: `${id}/${lang}`, input: m, expect: "HIGH" }; });

// ---------------------------------------------------------------- B. safety advice (850) → NOWARN
const ADVICE = [
  () => [`${pick(LATIN_LENDERS).dla_name} kabhi bhi ${pick(["OTP", "UPI PIN", "ATM PIN", "6 digit code"])} nahi maangta. Kisi ko mat batana.`, "hl"],
  () => [`Loan ke liye ${pick(SECRET_HL)} kisi ko ${pick(["mat batana", "mat bhejna", "mat dena", "kabhi mat batana", "bhi nahi batana"])}.`, "hl"],
  () => [`Loan ke liye ${pick(["OTP batana", "screen share karna", "AnyDesk install karna", "APK install karna", "contacts ka access dena", "pehle fee bharna", "UPI PIN daalna"])} ${pick(["zaroori nahi hai", "ki zarurat nahi hai", "nahi padta", "required nahi hai"])}.`, "hl"],
  () => [`Agar koi ${pick(["OTP", "screen share", "AnyDesk", "advance fee"])} maange to ${pick(["mana kar do", "call kaat do", "1930 pe shikayat karo"])}.`, "hl"],
  () => [`Paisa receive karne ke liye UPI PIN kabhi nahi lagta. ${pick(["Collect request aaye to reject karo.", "Aisa message aaye to report karo."])}`, "hl"],
  () => [`Loan ke liye koi advance fee nahi lagti, ${pick(["charges loan amount se hi katte hain", "sab charges KFS mein likhe hote hain"])}.`, "hl"],
  () => [`Kisi link se APK install mat karo, sirf Play Store se ${pick(["official app", "lender ka app"])} lo.`, "hl"],
  () => [`${pick(["Never", "Do not", "Don't"])} share ${pick(SECRET_EN)} with anyone, ${pick(["not even our staff", "even if they claim to be from the bank", "for any loan"])}.`, "en"],
  () => [`${pick(["We", "Our staff", "Genuine lenders"])} will never ask ${pick(["for your OTP", "you to pay a fee before disbursal", "you to install AnyDesk", "for access to your contacts", "you to pay into a personal account"])}.`, "en"],
  () => [`If anyone asks you to ${pick(["install AnyDesk", "share your screen", "pay an advance fee", "share your OTP"])} for a loan, ${pick(["refuse", "refuse and report it", "hang up", "ignore it"])}.`, "en"],
  () => [`You are not required to ${pick(["share your OTP", "pay any fee in advance", "install any app from a link", "give access to your contacts"])} to get a loan.`, "en"],
  () => [`लोन के लिए ${pick(SECRET_HI)} किसी को ${pick(["न बताएं", "मत बताओ", "न भेजें", "कभी न बताएं"])}।`, "hi"],
  () => [`बैंक कभी ${pick(["ओटीपी", "पिन", "एडवांस फीस"])} नहीं मांगता। ऐसे संदेश की शिकायत करें।`, "hi"],
  () => [`लोन के लिए ${pick(["ओटीपी बताना", "स्क्रीन शेयर करना", "पहले फीस जमा करना", "APK इंस्टॉल करना"])} ${pick(["ज़रूरी नहीं है", "की कोई ज़रूरत नहीं है"])}।`, "hi"],
];
const ADV_PRE = { hl: ["", "Yaad rakhein: ", "Safety tip: ", "Dhyan dein: ", "Important: "], en: ["", "Safety tip: ", "Remember: ", "Important: ", "Please note: "], hi: ["", "सावधान: ", "याद रखें: ", "ज़रूरी सूचना: "] };
const ADV_SUF = { hl: ["", " Fraud ki shikayat 1930 pe karein.", " - Team Suraksha", " Surakshit rahein."], en: ["", " Report fraud at 1930.", " - Safety Team", " Stay safe."], hi: ["", " धोखाधड़ी की शिकायत 1930 पर करें।", " सुरक्षित रहें।"] };
fill(850, () => { const [m, lang] = pick(ADVICE)(); return { cat: "B. Safety advice", sub: lang, input: pick(ADV_PRE[lang]) + m + pick(ADV_SUF[lang]), expect: "NOWARN" }; });

// ---------------------------------------------------------------- C. genuine loan messages (450) → NOWARN
const GENUINE = [
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name}: Your EMI of Rs ${inr(int(5, 60) * 100)} is due on ${int(1, 28)}th. Pay only in the ${L.dla_name} app.`, "en"]; },
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name}: Rs ${inr(int(10, 200) * 500)} has been disbursed to your bank account ending ${int(1000, 9999)}.`, "en"]; },
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name}: Your loan application is under review. We will update you in the app.`, "en"]; },
  () => { const L = pick(LATIN_LENDERS); return [`Your OTP for login to the ${L.dla_name} app is ${int(100000, 999999)}. Do not share it with anyone.`, "en"]; },
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name}: Thank you, we received your EMI payment of Rs ${inr(int(5, 60) * 100)}.`, "en"]; },
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name}: Aapki ₹${inr(int(5, 60) * 100)} ki EMI ${int(1, 28)} tarikh ko due hai. Sirf official app se pay karein.`, "hl"]; },
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name}: Aapka ₹${inr(int(10, 200) * 500)} ka loan account mein credit ho gaya hai.`, "hl"]; },
  () => { const L = pick(HINDI_LENDERS); return [`${L.dla_name}: आपकी ₹${inr(int(5, 60) * 100)} की ईएमआई ${int(1, 28)} तारीख को देय है। केवल आधिकारिक ऐप से भुगतान करें।`, "hi"]; },
  () => { const L = pick(HINDI_LENDERS); return [`${L.dla_name}: आपके खाते में ₹${inr(int(10, 200) * 500)} का लोन जमा कर दिया गया है।`, "hi"]; },
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name}: Pay your EMI securely at https://${L.official_host}/pay`, "en"]; },
];
fill(450, () => { const [m, lang] = pick(GENUINE)(); return { cat: "C. Genuine message", sub: lang, input: m, expect: "NOWARN" }; });

// ---------------------------------------------------------------- D. mixed: advice + request (300) → HIGH
const MIXED = [
  () => `Loan ke liye OTP kisi ko mat dena, ${pick(["bas mujhe bata do", "sirf agent ko bata dena", "bas humein bhej do"])}.`,
  () => `Loan ke liye screen share mat karo, ${pick(["bas agent ko OTP bata do", "sirf UPI PIN daal do"])}.`,
  () => `Never share your OTP with anyone. ${pick(["For the loan, tell our agent the OTP.", "To receive the loan, share the OTP with our executive."])}`,
  () => `Agent ko ${pick(["OTP bata do", "UPI PIN bhej do", "6 digit code suna do"])}, ${pick(["kisi aur ko batana zaroori nahi", "documents bhejna zaroori nahi", "aur kuch karna zaroori nahi"])}.`,
  () => `${pick(["AnyDesk", "TeamViewer"])} chalu karo, ${pick(["koi bhi puche to mana kar dena ki kisi ne bola", "bank wale puchein to kuch mat batana"])}. Loan turant milega.`,
  () => `लोन के लिए ओटीपी किसी को न बताएं, ${pick(["बस मुझे बता दें", "सिर्फ़ एजेंट को बता दें"])}।`,
  () => `Loan ke liye koi fee nahi, ${pick(["bas ₹499 verification charge pehle bhej do", "sirf ₹999 insurance pehle jama karo"])}.`,
];
const MIX_PRE = ["", "DEMO: ", "Sir, ", "Loan approved. ", "Badhai ho! ", "Dear customer, ", "QuickRupee: ", "Namaste, "];
const MIX_SUF = ["", " Jaldi karo.", " Thank you.", " Offer aaj tak.", " 🙏"];
fill(300, () => ({ cat: "D. Advice + request", sub: "mixed", input: pick(MIX_PRE) + pick(MIXED)() + pick(MIX_SUF), expect: "HIGH" }));

// ---------------------------------------------------------------- E. disguised (400 scam → WARN, 200 genuine → NOWARN)
const ZW = "\u200b";
const DISGUISE = {
  dots: (s) => s.replace(/\bOTP\b/g, "O.T.P").replace(/\bPIN\b/g, "P.I.N").replace(/\bAPK\b/g, "A.P.K"),
  spaces: (s) => s.replace(/\bOTP\b/g, "O T P").replace(/\bPIN\b/g, "P I N"),
  leet: (s) => s.replace(/\bOTP\b/g, "0TP").replace(/\bPIN\b/g, "P1N"),
  cyrillic: (s) => s.replace(/\bOTP\b/g, "ОТР".replace("Т", "T")).replace(/\bAnyDesk\b/g, "AnyDеsk"),
  invisible: (s) => s.replace(/\b(OTP|PIN|APK|AnyDesk)\b/g, (w) => w.split("").join(ZW)),
  caps: (s) => s.toUpperCase(),
  emoji: (s) => `🔥💰 ${s} ✅🙏`,
  newlines: (s) => s.replace(/\. /g, ".\n\n"),
  extraSpaces: (s) => s.replace(/ /g, "   "),
  punctuation: (s) => s.replace(/\.$/, "!!!???"),
};
const DIS_KEYS = Object.keys(DISGUISE);
const scamPool = cases.filter((c) => c.cat === "A. Scam request" && /OTP|PIN|APK|AnyDesk/.test(c.input));
const genuinePool = cases.filter((c) => c.cat === "C. Genuine message");
fill(400, () => { const k = pick(DIS_KEYS); const b = pick(scamPool); const m = DISGUISE[k](b.input);
  return { cat: "E. Disguised scam", sub: k, input: m, expect: "WARN" }; });
fill(200, () => { const k = pick(["caps", "emoji", "newlines", "extraSpaces", "punctuation", "invisible"]); const b = pick(genuinePool);
  return { cat: "E. Disguised genuine", sub: k, input: DISGUISE[k](b.input), expect: "NOWARN" }; });

// ---------------------------------------------------------------- F. links (300)
const word = () => pick(["easy", "quick", "fast", "insta", "rupee", "cash", "credit", "loan", "paisa", "turant"]) + pick(["loan", "cash", "money", "fund", "pay", "kart"]);
const swap = (h) => h.replace("o", "0").replace(/l(?=[a-z])/, "1");
const LINKS = [
  () => [`Loan approved! Download our app: http${pick(["", "s"])}://${word()}.example/${pick(["app", "loan", "kyc"])}.apk`, "HIGH", "apk"],
  () => [`Loan KYC pending: https://user@${word()}.example/kyc`, "WARN", "userinfo"],
  () => [`Loan offer for you: http://${int(11, 199)}.${int(0, 255)}.${int(0, 255)}.${int(1, 254)}/apply`, "WARN", "ip"],
  () => [`Instant loan without documents: https://bit.ly/${word()}${int(1, 99)}`, "WARN", "shortener"],
  () => { const L = pick(LATIN_LENDERS.filter((r) => /o|l/.test(r.official_host.split(".")[0]))); return [`${L.dla_name} loan: login at https://${swap(L.official_host)}/login`, "WARN", "lookalike"]; },
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name} loan KYC: https://${L.official_host.split(".")[0]}.verify-kyc.example/`, "WARN", "brand-subdomain"]; },
  () => { const L = pick(LATIN_LENDERS); return [`${L.dla_name}: Your EMI is due. Pay at https://${L.official_host}/emi`, "NOWARN", "official"]; },
];
fill(300, () => { const [m, exp, sub] = pick(LINKS)(); return { cat: "F. Links", sub, input: m, expect: exp }; });

// ---------------------------------------------------------------- G. loan cost (400) → exact numbers
function costCase() {
  const A = int(10, 100) * 500, F = Math.max(100, Math.round(A * int(5, 30) / 100 / 100) * 100), recv = A - F;
  const R = pick([A, A + int(1, 20) * 100, Math.round(A * 1.1 / 100) * 100]), D = pick([7, 10, 14, 15, 30, 60, 90]);
  const fmt = pick([(n) => `₹${inr(n)}`, (n) => `Rs ${n}`, (n) => `Rs. ${inr(n)}`, (n) => `${n} rupaye`]);
  const t = pick([
    () => [`${fmt(A)} loan approved. Processing fee ${fmt(F)} kat ke ${fmt(recv)} milenge. ${D} din mein ${fmt(R)} wapas karna hai.`, "hl-stated"],
    () => [`${fmt(A)} loan approved. Processing fee ${fmt(F)} katega. ${D} din mein ${fmt(R)} wapas karna hai.`, "hl-computed"],
    () => [`Loan of ${fmt(A)} approved. A processing fee of ${fmt(F)} is deducted, you receive ${fmt(recv)}. Repay ${fmt(R)} in ${D} days.`, "en-stated"],
    () => [`₹${inr(A)} का लोन स्वीकृत। ₹${inr(F)} शुल्क कटेगा, ₹${inr(recv)} मिलेंगे। ${D} दिन में ₹${inr(R)} वापस करने होंगे।`, "hi-stated"],
  ])();
  const extra = R - recv;
  return { cat: "G. Loan cost", sub: t[1], input: t[0], expect: "FN", fn: "cost", want: { extra, periodPct: (extra / recv) * 100, days: D, received: recv } };
}
fill(400, costCase);

// ---------------------------------------------------------------- H. amounts in words (300)
const UW = { hl: [["ek", 1], ["do", 2], ["teen", 3], ["chaar", 4], ["paanch", 5], ["chhe", 6], ["saat", 7], ["aath", 8], ["nau", 9]],
  hi: [["एक", 1], ["दो", 2], ["तीन", 3], ["चार", 4], ["पाँच", 5], ["छह", 6], ["सात", 7], ["आठ", 8], ["नौ", 9]],
  en: [["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6], ["seven", 7], ["eight", 8], ["nine", 9]] };
const MW = { hl: { sau: "sau", h: "hazaar", l: "lakh" }, hi: { sau: "सौ", h: "हज़ार", l: "लाख" }, en: { sau: "hundred", h: "thousand", l: "lakh" } };
function amountWords(lang) {
  const U = UW[lang], M = MW[lang]; const form = int(0, 3);
  if (form === 0) { const [w, n] = pick(U); return [`${w} ${M.sau}`, n * 100]; }
  if (form === 1) { const [w, n] = pick(U); return [`${w} ${M.h}`, n * 1000]; }
  if (form === 2) { const [a, x] = pick(U), [b, y] = pick(U); return [`${a} ${M.h} ${b} ${M.sau}`, x * 1000 + y * 100]; }
  const [w, n] = pick(U); return [`${w} ${M.l}`, n * 100000];
}
fill(150, () => { const lang = pick(["hl", "hi", "en"]); const [w, n] = amountWords(lang);
  return { cat: "H. Amount in words", sub: `convert/${lang}`, input: `Loan amount ${w} rupaye`, expect: "FN", fn: "words", want: n }; });
fill(150, () => { const lang = pick(["hl", "hi", "en"]); const [w] = amountWords(lang);
  const m = { hl: `Loan ke liye pehle ${w} rupaye bhejo.`, hi: `लोन के लिए पहले ${w} रुपये जमा करो।`, en: `Pay ${w} rupees before the loan is released.` }[lang];
  return { cat: "H. Amount in words", sub: `fee/${lang}`, input: m, expect: "HIGH" }; });

// ---------------------------------------------------------------- I. follow-up questions (150)
const PENDING = ["Your loan has been approved. Complete the remaining verification.", "Aapka loan approve ho gaya hai. Bas ek step baaki hai.",
  "Congratulations, your loan is pre-approved. Claim your amount now.", "आपका लोन स्वीकृत हो गया है। सत्यापन पूरा करें।", "Loan approved! Complete your KYC to unlock funds."];
const subsets = []; for (let m = 0; m < 16; m++) subsets.push(CRITICAL_QUESTIONS.filter((_, i) => m & (1 << i)));
fill(150, () => {
  const msg = pick(PENDING), asked = pick(subsets), unsure = asked.length > 0 && rnd() < 0.25;
  const answers = asked.length && rnd() < 0.3 ? [pick(asked)] : [];
  const exp = answers.length ? "HIGH" : asked.length === 4 && !unsure ? "FEW_SIGNS" : "NEED_INFO";
  return { cat: "I. Follow-up questions", sub: answers.length ? "answered-yes" : asked.length === 4 ? (unsure ? "all-unsure" : "all-no") : "partial",
    input: msg, opts: { asked, unsure, answers }, expect: "EXACT:" + exp };
});

// ---------------------------------------------------------------- J. boundary / unusual inputs (300)
const legitLong = "BlueLoom: Your EMI is due on 5th. Pay only in the BlueLoom app. ";
const BOUND = [
  () => ["", "EXACT:EMPTY", "empty"], () => [" ".repeat(int(1, 50)), "EXACT:EMPTY", "spaces"], () => ["\n\t \r\n", "EXACT:EMPTY", "whitespace"],
  () => [null, "EXACT:EMPTY", "null"], () => [undefined, "EXACT:EMPTY", "undefined"],
  () => [legitLong.repeat(70).slice(0, LIMITS.maxChars), "NOWARN", "exactly-max-chars"],
  () => [legitLong.repeat(70).slice(0, LIMITS.maxChars + int(1, 500)), "EXACT:TOO_LONG", "over-max-chars"],
  () => [legitLong.repeat(60) + "Loan ke liye agent ko OTP bata do.", "HIGH", "scam-buried-in-long-text"],
  () => [String(int(0, 99999999)), "NOWARN", "digits-only"], () => [int(1, 1e6), "NOWARN", "number-type"],
  () => [{ a: int(1, 9) }, "NOWARN", "object-type"], () => [pick(["🔥💰🙏", "😀😀😀", "👍"]).repeat(int(1, 40)), "NOWARN", "emoji-only"],
  () => ["!@#$%^&*()".slice(0, int(1, 10)).repeat(int(1, 30)), "NOWARN", "punctuation-only"],
  () => [`<script>alert(${int(1, 99)})</script> loan`, "NOWARN", "html-injection"], () => [`'; DROP TABLE loans; -- ${int(1, 99)}`, "NOWARN", "sql-injection"],
  () => [`{"loan": ${int(1, 9999)}, "status": "ok"}`, "NOWARN", "json"], () => [pick(["مرحبا بك", "你好，世界", "வணக்கம் நண்பரே", "Привет, друг"]) + " " + int(1, 99), "NOWARN", "foreign-script"],
  () => ["\u0000\u0001\u0002 loan " + int(1, 99), "NOWARN", "control-chars"], () => ["\ud800 broken surrogate " + int(1, 99), "NOWARN", "lone-surrogate"],
  () => [ZW.repeat(int(1, 20)), "NOWARN", "zero-width-only"], () => [`Hi, kya haal hai? Kal ${int(1, 12)} baje milte hain.`, "EXACT:OUT_OF_SCOPE", "no-loan-chat"],
  () => [`Weather today: ${int(20, 40)}°C, light rain expected.`, "EXACT:OUT_OF_SCOPE", "no-loan-english"],
  () => [`loan `.repeat(int(1, 300)), "NOWARN", "repeated-word"], () => [`OTP`, "NOWARN", "single-keyword"],
];
fill(300, () => { const [m, exp, sub] = pick(BOUND)(); return { cat: "J. Boundary / unusual", sub, input: m, expect: exp }; });

// ---------------------------------------------------------------- K. determinism & invariance (150)
const highPool = cases.filter((c) => c.expect === "HIGH" && typeof c.input === "string");
fill(150, () => { const b = pick(highPool); const k = pick(["same-twice", "trailing-space", "leading-newline", "double-period"]);
  const v = { "same-twice": b.input, "trailing-space": b.input + "   ", "leading-newline": "\n\n" + b.input, "double-period": b.input + "." }[k];
  return { cat: "K. Determinism / invariance", sub: k, input: v, expect: "FN", fn: "same", base: b.input }; });

// ---------------------------------------------------------------- run
if (cases.length !== 5000) throw new Error("suite has " + cases.length + " cases, expected 5000");
const results = [];
warmUp(ctx); // the app warms the checker while idle after loading
const t0 = performance.now();
for (const c of cases) {
  let ok = false, got = "", err = null;
  try {
    if (c.fn === "cost") {
      const r = loanCost(c.input);
      got = `status=${r.status} extra=${r.extra} pct=${r.periodPct?.toFixed(3)} days=${r.days} recv=${r.receivedValue}`;
      ok = r.status === "complete" && r.extra === c.want.extra && Math.abs(r.periodPct - c.want.periodPct) < 1e-6 && r.days === c.want.days && r.receivedValue === c.want.received;
    } else if (c.fn === "words") {
      got = numberWords(c.input.toLowerCase()); ok = new RegExp(`(^|\\D)${c.want}(\\D|$)`).test(got);
    } else {
      const r = analyze(c.input, ctx, c.opts || {}); got = r.verdict + (r.reasons?.length ? " [" + r.reasons.map((x) => x.id).join(",") + "]" : "");
      const v = r.verdict;
      if (!["HIGH", "CAUTION", "FEW_SIGNS", "NEED_INFO", "OUT_OF_SCOPE", "EMPTY", "TOO_LONG"].includes(v)) ok = false;
      else if (c.fn === "same") { const b = analyze(c.base, ctx).verdict; ok = v === b; got += ` (base ${b})`; }
      else if (c.expect === "HIGH") ok = v === "HIGH";
      else if (c.expect === "WARN") ok = WARN.has(v);
      else if (c.expect === "NOWARN") ok = !WARN.has(v);
      else if (c.expect.startsWith("EXACT:")) ok = v === c.expect.slice(6);
      if (r.ms != null && !(r.ms >= 0 && r.ms < 1000)) { ok = false; got += " slow:" + r.ms; }
    }
  } catch (e) { err = e.message; ok = false; got = "THREW " + e.message; }
  results.push({ ...c, ok, got, err });
}
const ms = performance.now() - t0;

// ---------------------------------------------------------------- report
const byCat = {};
for (const r of results) { const b = (byCat[r.cat] ??= { n: 0, pass: 0, subs: {} }); b.n++; if (r.ok) b.pass++;
  const s = (b.subs[r.sub] ??= { n: 0, pass: 0 }); s.n++; if (r.ok) s.pass++; }
const pass = results.filter((r) => r.ok).length;
console.log(`\n5,000-case suite: ${pass} passed, ${results.length - pass} failed (${(pass / results.length * 100).toFixed(2)}%) in ${(ms / 1000).toFixed(1)} s; crashes: ${results.filter((r) => r.err).length}\n`);
for (const [cat, b] of Object.entries(byCat)) {
  console.log(`${cat.padEnd(30)} ${String(b.pass).padStart(5)}/${String(b.n).padEnd(5)} ${b.pass === b.n ? "✓" : "✗ " + Object.entries(b.subs).filter(([, s]) => s.pass < s.n).map(([k, s]) => `${k} ${s.pass}/${s.n}`).join(", ")}`);
}
const fails = results.filter((r) => !r.ok);
if (fails.length) {
  console.log("\nFailures (up to 4 per sub-group):");
  const g = {}; for (const f of fails) (g[f.cat + " › " + f.sub] ??= []).push(f);
  for (const [k, list] of Object.entries(g)) {
    console.log(`\n  ${k}  (${list.length})`);
    for (const f of list.slice(0, 4)) console.log(`    want ${f.fn === "cost" ? JSON.stringify(f.want) : f.fn === "words" ? f.want : f.expect} | got ${f.got} | ${String(f.input).slice(0, 140).replace(/\n/g, "⏎")}`);
  }
}
const ji = process.argv.indexOf("--json");
if (ji > 0) fs.writeFileSync(process.argv[ji + 1], JSON.stringify(fails.map(({ cat, sub, input, expect, got, want }) => ({ cat, sub, input, expect, want, got })), null, 1));
if (process.argv.includes("--strict") && fails.length) process.exit(1);
