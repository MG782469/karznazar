import { numberWords } from "./numwords.js";
// Loan cost / hidden-charge analyser — on-device, pure function, no network.
// Reads the amounts a message states and works out what the borrower actually
// receives, repays and pays extra. It never guesses a missing number: if a
// figure is not in the message, it is reported as missing.
// High cost is NOT treated as proof of fraud; this is shown for understanding.

const DEV = "०१२३४५६७८९";
const ROLE_WORDS = {
  fee: ["processing fee", "processing charge", "file charge", "fee", "fees", "charge", "charges", "deduct", "deducted", "deduction", "kat ke", "kaat ke", "katega", "kategi", "kat jayega", "gst", "insurance", "शुल्क", "फीस", "चार्ज", "कटेंगे", "कटेगा", "काटकर"],
  received: ["milenge", "milega", "milegi", "receive", "received", "you get", "you will get", "in hand", "haath mein", "credited", "credit hoga", "disbursed", "disburse", "disbursal", "net disbursal", "disbursement", "net amount", "मिलेंगे", "मिलेगा", "मिलेगी", "हाथ में"],
  repay: ["repay", "repayment", "wapas", "vapas", "lautana", "lautane", "chukana", "chukane", "return", "pay back", "total payable", "payable", "वापस", "लौटाने", "लौटाना", "चुकाने", "चुकाना"],
  loan: ["loan", "loan amount", "approved", "sanctioned", "sanction", "offer", "लोन", "ऋण", "स्वीकृत"],
};
const ROLE_RES = Object.entries(ROLE_WORDS).flatMap(([role, words]) =>
  words.map((w) => ({ role, re: new RegExp(`(?<![\\p{L}])${w.replace(/\s+/g, "\\s+")}(?![\\p{L}])`, "gu") })));

const AMOUNT = /(?:₹|rs\.?|inr|रु\.?)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(k|lakh|lac|hazar|hazaar|thousand|हज़ार|हजार|लाख)?(?![0-9\p{L}])/giu;
const DURATION = /([0-9]+)\s*(din|days?|दिन|hafte|hafton|weeks?|सप्ताह|mahine|months?|महीने|महीना)/giu;

function toNumber(raw, unit) {
  let n = parseFloat(raw.replace(/,/g, ""));
  if (!isFinite(n)) return null;
  const u = (unit || "").toLowerCase();
  if (["k", "hazar", "hazaar", "thousand", "हज़ार", "हजार"].includes(u)) n *= 1000;
  if (["lakh", "lac", "लाख"].includes(u)) n *= 100000;
  return n;
}

export function loanCost(text) {
  const t = numberWords(String(text || "").toLowerCase().normalize("NFKC").replace(/[०-९]/g, (d) => String(DEV.indexOf(d))));
  const out = { advertised: null, fees: [], received: null, repay: null, days: null };

  // Duration first, so "7 din" is not read as an amount.
  const durSpans = [];
  for (const m of t.matchAll(DURATION)) {
    const n = parseInt(m[1], 10), u = m[2];
    const days = /hafte|hafton|week|सप्ताह/.test(u) ? n * 7 : /mahine|month|महीने|महीना/.test(u) ? n * 30 : n;
    if (out.days == null && days > 0 && days <= 3650) out.days = days;
    durSpans.push([m.index, m.index + m[0].length]);
  }
  // "Payable: ₹21,000 on day 10" / "by day 30".
  for (const m of t.matchAll(/(?<![\p{L}])(?:on |by |after )?day\s*([0-9]{1,4})(?![0-9])/gu)) {
    const n = parseInt(m[1], 10);
    if (out.days == null && n > 0 && n <= 3650) out.days = n;
    durSpans.push([m.index, m.index + m[0].length]);
  }

  // Each clause is read separately; inside a clause each amount takes the role
  // of the nearest role word.
  let offset = 0;
  for (const seg of t.split(/(?<=[;!?।\n])|(?<=,)(?![0-9])|(?<=(?<!rs)\.)(?![0-9])/u)) {
    const words = [];
    for (const { role, re } of ROLE_RES) {
      re.lastIndex = 0;
      for (const m of seg.matchAll(re)) words.push({ role, start: m.index, end: m.index + m[0].length });
    }
    for (const m of seg.matchAll(AMOUNT)) {
      // Position of the DIGITS (the match may start with a space or "₹"), so a
      // duration like "60 din" is recognised and skipped.
      const abs = offset + m.index + m[0].indexOf(m[1]);
      if (durSpans.some(([a, b]) => abs >= a && abs < b)) continue;
      const after = seg.slice(m.index + m[0].length, m.index + m[0].length + 2);
      if (after.trimStart().startsWith("%")) continue;           // a rate, not an amount
      const digits = m[1].replace(/[,.]/g, "");
      if (digits.length >= 8 && !m[2]) continue;                 // phone-like number
      const n = toNumber(m[1], m[2]);
      if (n == null || n < 50) continue;                         // too small to be a loan figure
      const a = m.index + (m[0].length - m[0].trimStart().length);
      let b = m.index + m[0].trimEnd().length;
      // A currency word after the number ("16400 rupaye milenge") is part of
      // the amount, not distance to the role word.
      const cur = seg.slice(b).match(/^\s*(?:rupaye|rupaiye|rupay|rupees?|rs\.?|inr|रुपये|रुपए|रूपये)(?![\p{L}])/u);
      if (cur) b += cur[0].length;
      // Distance from the number's edge; on a tie the word AFTER wins
      // (Hindi/Hinglish put the verb last: "₹8,000 milenge").
      let best = null;
      for (const w of words) {
        const after = w.start >= b;
        const d = after ? w.start - b : w.end <= a ? a - w.end : 0;
        const key = d * 2 + (after ? 0 : 1);
        if (d <= 40 && (!best || key < best.key)) best = { role: w.role, key };
      }
      if (!best) continue;
      if (best.role === "fee") out.fees.push(n);
      else if (best.role === "loan") { if (out.advertised == null) out.advertised = n; }
      else if (out[best.role] == null) out[best.role] = n;
    }
    offset += seg.length;
  }

  const feeTotal = out.fees.reduce((a, b) => a + b, 0);
  let received = out.received, receivedFrom = "stated";
  if (received == null && out.advertised != null && feeTotal > 0) { received = out.advertised - feeTotal; receivedFrom = "computed"; }
  const repay = out.repay;
  const res = { ...out, feeTotal, receivedValue: received, receivedFrom, status: "none" };
  const found = [out.advertised, feeTotal || null, out.received, repay, out.days].filter((x) => x != null).length;
  if (found < 2) return res;
  res.missing = [];
  if (received == null) res.missing.push("received");
  if (repay == null) res.missing.push("repay");
  if (out.days == null) res.missing.push("days");
  if (received != null && repay != null && received > 0 && repay >= received) {
    res.extra = repay - received;
    res.periodPct = (res.extra / received) * 100;
    if (out.days) res.yearPct = res.periodPct * (365 / out.days); // simple, not compounded, not APR
    res.status = "complete";
  } else res.status = "partial";
  if (out.advertised != null && received != null && received < out.advertised) res.hidden = out.advertised - received;
  return res;
}
