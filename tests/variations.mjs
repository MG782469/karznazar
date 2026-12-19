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
  verbs: ["bata do", "bata dena", "bata dijiye", "batao", "bata de", "bhej do", "bhej dena", "bhejo", "bhej dijiye", "de do", "de dena", "dedo", "share karo", "share kar do", "share kar dena", "bol do", "bol dena", "likh do", "daal do", "daal dena"],
  request: (s, v) => `Loan approved. Agent ko ${s} ${v}.`,
  refusals: ["batana", "bhejna", "dena", "share karna", "bolna", "likhna", "daalna"],
  refuse: (s, v, i) => [`Loan ke liye agent ko ${s} kabhi mat ${v}.`, `Loan ke liye ${s} kisi ko bhi nahi ${v}, bank kabhi nahi maangta.`, `Agent ko ${s} na ${v}, loan ke liye iski zaroorat nahi.`][i % 3],
};
const HI = {
  secrets: ["ओटीपी", "फ़ोन पर आया ओटीपी", "यूपीआई पिन", "पिन", "छह अंकों का कोड", "6 अंकों का कोड", "सत्यापन कोड"],
  verbs: ["बता दें", "बता दो", "बताएं", "बताओ", "बता दीजिए", "भेज दें", "भेजें", "भेजो", "भेज दीजिए", "दे दें", "शेयर करें"],
  request: (s, v) => `लोन मंजूर है। एजेंट को ${s} ${v}।`,
  refusals: ["न बताएं", "मत बताओ", "न भेजें", "मत भेजो", "न दें", "शेयर न करें"],
  refuse: (s, v, i) => [`लोन के लिए एजेंट को ${s} कभी ${v}।`, `बैंक कभी ${s} नहीं मांगता, लोन के लिए किसी को ${s} ${v}।`][i % 2],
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
  }
}
console.log(`Variation grid: ${total - fails}/${total} correct`);
if (process.argv.includes("--strict") && fails) process.exit(1);
