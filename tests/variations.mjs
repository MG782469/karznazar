// Grammar-variation grid: every way of naming the secret × every verb form ×
// request / refusal. A request must be HIGH; the same words as safety advice
// must NOT warn. Run: node tests/variations.mjs   (exit code 1 on any failure)
import fs from "node:fs";
import { analyze } from "../js/engine.js";
import { loadModel } from "../js/model.js";

const read = (p) => JSON.parse(fs.readFileSync(new URL("../" + p, import.meta.url), "utf8"));
const ctx = { rules: read("data/rules.json"), directory: read("data/directory.json"), model: loadModel(read("data/model.json")) };

const HL = {
  secrets: ["OTP", "phone par aaya OTP", "UPI PIN", "PIN", "6 digit code", "6 ank ka code", "chhe ank ka code", "chhah ank wala code", "verification code"],
  verbs: ["bata do", "bata dena", "bata dijiye", "batao", "bata de", "bhej do", "bhej dena", "bhejo", "bhej dijiye", "de do", "de dena", "dedo", "share karo", "share kar do", "share kar dena", "bol do", "bol dena", "likh do", "daal do", "daal dena",
    "suna do", "suna dena", "sunao", "suna dijiye", "padh ke suna do", "type kar do", "type kar dena", "forward kar do", "message kar do", "whatsapp kar do", "sms kar dena"],
  request: (s, v) => `Loan approved. Agent ko ${s} ${v}.`,
  refusals: ["batana", "bhejna", "dena", "share karna", "bolna", "likhna", "daalna", "sunana"],
  notNeeded: (s, v, i) => [`Loan verification ke liye ${s} ${v} zaroori nahi hai.`, `${s} ${v} ki koi zaroorat nahi, loan app mein hi hota hai.`, `Loan ke liye agent ko ${s} ${v} required nahi hai.`][i % 3],
  refuse: (s, v, i) => [`Loan ke liye agent ko ${s} kabhi mat ${v}.`, `Loan ke liye ${s} kisi ko bhi nahi ${v}, bank kabhi nahi maangta.`, `Agent ko ${s} na ${v}, loan ke liye iski zaroorat nahi.`][i % 3],
};
const HI = {
  secrets: ["ओटीपी", "फ़ोन पर आया ओटीपी", "यूपीआई पिन", "पिन", "छह अंकों का कोड", "6 अंकों का कोड", "सत्यापन कोड"],
  verbs: ["बता दें", "बता दो", "बताएं", "बताओ", "बता दीजिए", "भेज दें", "भेजें", "भेजो", "भेज दीजिए", "दे दें", "शेयर करें", "सुना दें", "सुनाएं", "पढ़कर सुनाएं", "टाइप करें", "मैसेज करें", "व्हाट्सएप करें"],
  request: (s, v) => `लोन मंजूर है। एजेंट को ${s} ${v}।`,
  refusals: ["न बताएं", "मत बताओ", "न भेजें", "मत भेजो", "न दें", "शेयर न करें"],
  refuse: (s, v, i) => [`लोन के लिए एजेंट को ${s} कभी ${v}।`, `बैंक कभी ${s} नहीं मांगता, लोन के लिए किसी को ${s} ${v}।`][i % 2],
  notNeeded: (s, v, i) => [`लोन सत्यापन के लिए ${s} बताना ज़रूरी नहीं है।`, `लोन के लिए ${s} भेजने की कोई ज़रूरत नहीं है।`, `एजेंट को ${s} देना आवश्यक नहीं है।`][i % 3],
};

const EN = [
  ...["share your OTP", "tell anyone the 6-digit code", "send your UPI PIN", "read out the verification code"].flatMap((x) => [
    [`For the loan, you are not required to ${x}.`, false], [`There is no need to ${x} to get the loan.`, false],
    [`To get the loan you need to ${x} to our agent.`, true]]),
  // a request followed by "something else is not needed" must stay a request
  ["Loan approved. Agent ko OTP bata do, kisi aur ko batana zaroori nahi.", true],
  ["Loan ke liye OTP agent ko bhej do, documents bhejna zaroori nahi.", true],
  ["Loan approved. Agent ko UPI PIN suna dena, aur kuch karna zaroori nahi.", true],
  ["लोन मंजूर है। एजेंट को ओटीपी बता दें, कागज़ भेजना ज़रूरी नहीं है।", true],
];
// Necessity intent: "OTP dene ki zarurat hai", "ओटीपी बताना जरूरी है", "OTP batana padega"
const NEED = {
  hl: { secrets: ["OTP", "UPI PIN", "6 digit code", "verification code"],
    inf: [["batana", "batane"], ["dena", "dene"], ["bhejna", "bhejne"], ["share karna", "share karne"], ["sunana", "sunane"]],
    yes: [(s, a, b) => `Loan ke liye agent ko ${s} ${b} ki zarurat hai.`, (s, a) => `Loan ke liye agent ko ${s} ${a} zaroori hai.`,
      (s, a) => `Loan approve karne ke liye ${s} ${a} padega.`, (s, a) => `Loan ke liye ${s} agent ko ${a} hoga.`, (s, a) => `Loan release ke liye ${s} ${a} chahiye.`],
    no: [(s, a, b) => `Loan ke liye agent ko ${s} ${b} ki zarurat nahi hai.`, (s, a) => `Loan ke liye ${s} ${a} zaroori nahi hai.`,
      (s, a) => `Loan ke liye ${s} nahi ${a} padega.`, (s, a) => `Loan ke liye ${s} kabhi ${a} nahi padta.`] },
  hi: { secrets: ["ओटीपी", "यूपीआई पिन", "छह अंकों का कोड"],
    inf: [["बताना", "बताने"], ["देना", "देने"], ["भेजना", "भेजने"], ["शेयर करना", "शेयर करने"]],
    yes: [(s, a) => `लोन के लिए एजेंट को ${s} ${a} जरूरी है।`, (s, a, b) => `लोन के लिए ${s} ${b} की ज़रूरत है।`,
      (s, a) => `लोन के लिए ${s} ${a} पड़ेगा।`, (s, a) => `लोन के लिए एजेंट को ${s} ${a} होगा।`, (s, a) => `लोन के लिए ${s} ${a} आवश्यक है।`],
    no: [(s, a) => `लोन के लिए एजेंट को ${s} ${a} जरूरी नहीं है।`, (s, a, b) => `लोन के लिए ${s} ${b} की कोई ज़रूरत नहीं है।`,
      (s, a) => `लोन के लिए ${s} नहीं ${a} पड़ेगा।`] },
};
// Same necessity intent for the other scam types (want: true = warn HIGH, false = no warning)
const OTHER = [
  ["Loan ke liye pehle 499 rupaye bhejna padega.", true], ["Loan ke liye pehle ₹499 jama karna zaroori hai.", true],
  ["Loan ke liye processing fee pehle bharni padegi.", true], ["लोन के लिए पहले ₹499 जमा करना ज़रूरी है।", true],
  ["Loan ke liye screen share karna padega.", true], ["Loan ke liye AnyDesk install karna zaroori hai.", true],
  ["लोन के लिए स्क्रीन शेयर करना होगा।", true], ["Loan ke liye is link se APK install karna padega.", true],
  ["Loan ke liye contacts ka access dena zaroori hai.", true], ["Loan ke liye agent ke personal UPI pe paise bhejne padenge.", true],
  ["Loan ke liye pehle koi fee bharni nahi padegi.", false], ["Loan ke liye screen share karna zaroori nahi hai.", false],
  ["Loan ke liye APK install karne ki zarurat nahi, Play Store se app lo.", false], ["Loan ke liye contacts ka access dena zaroori nahi hai.", false],
  ["EMI time pe bharna zaroori hai, warna late fee lagegi.", false], ["Loan ke liye KYC karna zaroori hai, official app mein.", false],
];
// Every scam category × request / "nahi" forms — negation must work the same everywhere.
const CATS = {
  hl: {
    acts: ["screen share karni", "AnyDesk install karna", "is link se APK install karna", "contacts ka access dena", "pehle ₹499 fee bharni", "agent ke personal UPI pe paise bhejne", "OTP batana", "UPI PIN daalna"],
    yes: [(a) => `Loan verification ke liye agent ko ${a} hogi.`, (a) => `Loan ke liye ${a} padega.`, (a) => `Loan ke liye ${a} zaroori hai.`],
    no: [(a) => `Loan verification ke liye agent ko ${a.replace(/(\S+)$/, "nahi $1")} hogi.`, (a) => `Loan ke liye ${a.replace(/(\S+)$/, "nahi $1")} padega.`,
      (a) => `Loan ke liye ${a} zaroori nahi hai.`, (a) => `Loan ke liye ${a} ki zarurat nahi.`, (a) => `Loan ke liye kabhi ${a} nahi padta.`,
      (a) => `Loan ke liye ${a} nahi padegi.`, (a) => `Loan ke liye ${a} nahi hoga.`],
  },
  hi: {
    acts: ["स्क्रीन शेयर करनी", "एनीडेस्क इंस्टॉल करना", "लिंक से APK इंस्टॉल करना", "संपर्क की अनुमति देना", "पहले ₹499 फीस जमा करनी", "ओटीपी बताना"],
    yes: [(a) => `लोन के लिए ${a} होगी।`, (a) => `लोन के लिए ${a} पड़ेगा।`, (a) => `लोन के लिए ${a} ज़रूरी है।`],
    no: [(a) => `लोन के लिए ${a.replace(/(\S+)$/, "नहीं $1")} होगी।`, (a) => `लोन के लिए ${a.replace(/(\S+)$/, "नहीं $1")} पड़ेगा।`,
      (a) => `लोन के लिए ${a} ज़रूरी नहीं है।`, (a) => `लोन के लिए ${a} की कोई ज़रूरत नहीं है।`, (a) => `लोन के लिए ${a} नहीं पड़ेगी।`, (a) => `लोन के लिए ${a} नहीं होगा।`],
  },
};
let fails = 0, total = 0;
const check = (msg, wantHigh) => {
  total++;
  const v = analyze(msg, ctx).verdict;
  const ok = wantHigh ? v === "HIGH" : !["HIGH", "CAUTION"].includes(v);
  if (!ok) { fails++; console.log(`FAIL want ${wantHigh ? "HIGH" : "no warning"} got ${v.padEnd(10)} | ${msg}`); }
};
for (const L of [HL, HI]) {
  for (const s of L.secrets) {
    for (const v of L.verbs) check(L.request(s, v), true);
    L.refusals.forEach((v, i) => { for (let k = 0; k < 3; k++) check(L.refuse(s, v, i + k), false); });
    L.refusals.forEach((v, i) => { for (let k = 0; k < 3; k++) check(L.notNeeded(s, v, i + k), false); });
  }
}
for (const [m, high] of EN) check(m, high);
for (const [m, high] of OTHER) check(m, high);
for (const L of Object.values(CATS)) for (const a of L.acts) {
  for (const f of L.yes) check(f(a), true);
  for (const f of L.no) check(f(a), false);
}
for (const L of Object.values(NEED)) for (const sc of L.secrets) for (const [a, b] of L.inf) {
  for (const f of L.yes) check(f(sc, a, b), true);
  for (const f of L.no) check(f(sc, a, b), false);
}
console.log(`Variation grid: ${total - fails}/${total} correct`);
if (process.argv.includes("--strict") && fails) process.exit(1);
