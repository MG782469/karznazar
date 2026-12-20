import { numberWords } from "./numwords.js";
import { intentAnalyze } from "./intent.js";
// KarzNazar detection engine — runs entirely on-device.
// Pure functions, no DOM, no network. Shared by the browser app and Node tests.
// Safety contract: this module never fetches, resolves, expands or opens any URL.
// URLs are parsed as inert strings only.

export const LIMITS = { maxChars: 4000, maxUrls: 10 };

const LETTER = "\\p{L}\\p{M}\\p{N}";
const DEMO_PREFIX = /^\s*(demo|डेमो)\s*[:：-]\s*/iu;

// ---------------------------------------------------------------- normalize
// "L o a n   k e   l i y e   O T P" — letters spaced out, words by 2+ spaces.
function unspace(s) {
  if (!/(?:^|\s)(?:\S ){3,}\S(?:\s|$)/u.test(s) || !/\S {2,}\S/u.test(s)) return s;
  return s.split(/( {2,})/).map((chunk) => /^(?:\S )+\S$/u.test(chunk) ? chunk.replace(/ /g, "") : chunk).join("");
}
export function normalizeText(text) {
  return unspace(String(text || ""))
    .normalize("NFKC") // full-width "ＯＴＰ", ligatures, superscripts → plain letters
    .normalize("NFC")
    .replace(/(?<=^|[\s(])[*_~`]+(?=[\p{L}\p{N}])|(?<=[\p{L}\p{N}.!?])[*_~`]+(?=$|[\s.,;:!?)])/gu, " ") // *bold* _italic_ ~strike~
    .replace(DEMO_PREFIX, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "") // zero-width chars used to dodge filters
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// ------------------------------------------------------------ deobfuscate
// Scammers disguise trigger words to dodge filters: "O.T.P", "o t p", "0TP",
// "p!n", Cyrillic look-alikes, invisible characters, Devanagari digits.
// This view is used ONLY for rule matching (the classifier keeps normalizeText).
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i", "|": "l" };
const CYRILLIC = { "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "і": "i", "к": "k", "т": "t", "н": "h", "м": "m" };
export function deobfuscate(norm) {
  let s = norm
    .replace(/[\u00AD\u2060\u180E]/g, "")
    .replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)))
    .replace(/[аеорсхуiкнтм]/g, (c) => CYRILLIC[c] || c)
    // single Latin letters split by ONE consistent separator: o.t.p / o t p / a-p-k / u*p*i
    .replace(/(?<![\p{L}\p{N}])[a-z](?:[^\p{L}\p{N}\s]{1,3}[a-z]){2,}(?![\p{L}\p{N}])/gu, (m) => resplit(m.replace(/[^\p{L}]/gu, "")))
    .replace(/(?<![\p{L}\p{N}])[a-z]([ .\-_*·•|])[a-z](?:\1[a-z])+(?![\p{L}\p{N}])/gu, (m) => resplit(m.replace(/[ .\-_*·•|]/g, "")))
    // same trick in Devanagari for ओटीपी / पिन
    .replace(/ओ[\s.\-]*टी[\s.\-]*पी\.?(?=\s+[\p{L}])/gu, "ओटीपी").replace(/ओ[\s.\-]*टी[\s.\-]*पी/g, "ओटीपी").replace(/पि[\s.\-]+न/g, "पिन");
  // leetspeak inside words that mix letters with digits/symbols (0tp → otp, p!n → pin)
  s = s.replace(/(?<=\p{L})[!|](?=\p{L})/gu, (c) => LEET[c]);
  s = s.replace(/[\p{L}0-9@$]+/gu, (tok) =>
    /\p{L}/u.test(tok) && /[0-9@$]/.test(tok) && !UNIT_TOKEN.test(tok)
      ? tok.replace(/[013457@$]/g, (c) => LEET[c]) : tok);
  return s;
}
// Numbers with ordinary suffixes are left alone (2nd, 10k, 5min, rs500).
const UNIT_TOKEN = /^(rs\.?)?[0-9]+(st|nd|rd|th|k|x|l|cr|rs|am|pm|gb|mb|min|mins|hr|hrs|days?|months?|yrs?)?$/;
// "u p i p i n" joins to "upipin"; split it back when it is made only of trigger words.
const GLUE_WORDS = ["aadhaar", "whatsapp", "contacts", "selfie", "cibil", "photo", "loan", "upi", "pin", "otp",
  "apk", "pan", "fee", "kyc", "emi", "cvv", "sms", "link", "app"];
function resplit(word) {
  const parts = [];
  let i = 0;
  while (i < word.length) {
    const w = GLUE_WORDS.find((g) => word.startsWith(g, i));
    if (!w) return word;
    parts.push(w); i += w.length;
  }
  return parts.join(" ");
}

// One-time codes described without the word "OTP": "6-digit code",
// "verification code", "मोबाइल पर आया छह अंकों का कोड". They are rewritten to
// "otp" / "ओटीपी" so every OTP rule (and its negation handling) applies.
const CODE_EN = /\b(?:(?:[4-8]|four|six|eight|chhe|chhah|chaar|char)[\s-]*(?:digit|digits|ank|anko|ankon|ankon ka|anko ka)(?:\s+(?:ka|wala|vala))?\s+code|(?:verification|confirmation|security|sms|one[\s-]*time|login|bank)\s+code|code\s+(?:jo\s+)?(?:aaya|aya)|(?:aaya|aya)\s+(?:hua\s+)?code)\b/gu;
const CODE_HI = /(?:(?:[4-8]|छह|छः|चार|आठ)\s*(?:अंकों|अंको|अंक)\s*(?:का|वाला)?\s*|सत्यापन\s*|वेरिफिकेशन\s*|आया\s*(?:हुआ\s*)?)कोड/gu;
// "₹1,000", "₹1000.00", "INR 1000", "Rs. 1,000" → "₹1000": one form for every amount.
export function canonAmounts(s) {
  return s
    .replace(/(?:₹|\brs\.?|\binr\b|रु\.?|रुपये)\s*([0-9][0-9,]*)(?:\.[0-9]+)?(?![0-9])/gu, (m, d) => "₹" + d.replace(/,/g, ""))
    .replace(/(?<![0-9.,])([0-9]{1,3}(?:,[0-9]{2,3})+)(?![0-9])/g, (m, d) => d.replace(/,/g, ""));
}
// Secrets described in other words → one token, so every request rule applies.
const SECRET_SYNONYMS = [
  [/\bone[\s-]*time[\s-]*(?:password|passcode|pin|code)\b/gu, "otp"],
  [/\b(?:[4-8]|four|five|six|seven|eight)[\s-]*digit\s+(?:number|code|no)\b/gu, "otp"],
  [/\b(?:sms|message|msg|text)\s+(?:wala|vala|wali|ka)?\s*(?:code|otp)\b/gu, "otp"],
  [/\b(?:the\s+)?(?:(?:verification|security|confirmation|login|secret|6[\s-]*digit|six[\s-]*digit)\s+)?code\s+(?:that\s+)?(?:was\s+)?(?:sent|received|delivered)\s+(?:to|on)\s+(?:your|ur|the)?\s*(?:phone|mobile|number|sms)\b/gu, "otp"],
  [/\b(?:(?:internet|net|mobile|online)\s*banking\s*(?:password|passcode|pin|login(?:\s+details)?)|transaction\s+(?:password|pin)|login\s+(?:password|credentials|details)|m-?pin|passcode|authentication\s+code)\b/gu, "password"],
  [/(?:नेट\s*बैंकिंग|मोबाइल\s*बैंकिंग|इंटरनेट\s*बैंकिंग)\s*(?:पासवर्ड|पिन)|एमपिन|एम-पिन/gu, "पासवर्ड"],
];
// Mixed script: a secret word takes the script of the verb after it, so
// "Agent ko ओटीपी bata do" and "एजेंट को OTP बता दें" read like the rest.
const DEV_WORD = /[\u0900-\u097F]/u;
function alignScript(s) {
  return s
    .replace(/(ओटीपी|यूपीआई पिन|पासवर्ड|पिन)(?=[\s.]*\s[a-z])/gu, (w) => ({ "ओटीपी": "otp", "यूपीआई पिन": "upi pin", "पासवर्ड": "password", "पिन": "pin" })[w])
    .replace(/\b(otp|upi pin|password|pin)\b(?=\s+[\u0900-\u097F])/gu, (w) => ({ otp: "ओटीपी", "upi pin": "यूपीआई पिन", password: "पासवर्ड", pin: "पिन" })[w]);
}
const CODE_RECEIVED = /\b(?:number|code|digits)\s+(?:that\s+|which\s+)?(?:you\s+)?(?:receive|received|get|got)\b(?:\s+(?:by|on|via|in)\s+(?:sms|text|phone|mobile))?/gu;
export function codeWords(s) {
  for (const [re, to] of SECRET_SYNONYMS) s = s.replace(re, to);
  s = alignScript(s.replace(/ओ[\s.\-]*\.?\s*टी[\s.\-]+पी\.?/gu, "ओटीपी"));
  return s.replace(CODE_EN, "otp").replace(CODE_RECEIVED, "otp").replace(CODE_HI, (m) => (m.startsWith("आया") ? "आया ओटीपी" : "ओटीपी"));
}

// ----------------------------------------------------------- context words
const LOAN_CONTEXT = [
  "loan", "loans", "lending", "lender", "credit", "emi", "kfs", "apr", "disbursal",
  "disbursed", "repayment", "kyc", "cibil", "karz", "karza", "qist", "finance",
  "ऋण", "लोन", "क्रेडिट", "किस्त", "ईएमआई", "केएफएस", "एपीआर", "उधार", "कर्ज", "सिबिल",
];

// Negation / safety-advice cues. "no" is deliberately excluded because many
// risky phrases themselves contain it ("no documents", "no cibil").
const NEGATION = [
  "never", "not", "don't", "dont", "do not", "does not", "will not", "won't", "no one", "nobody",
  "avoid", "mat", "nahi", "nahin", "kabhi", "na", "न", "नहीं", "मत", "कभी",
];
// Clause boundaries limit how far a negation reaches. Conditional connectors
// ("nahi kiya TO photo viral", "pay OR we will…") start a new clause so a
// threat is not mistaken for safety advice.
const CLAUSE_SPLIT = /[.;!?।\n]|,|\bbut\b|\blekin\b|\bpar\b|(?<=\b(?:nahi|nahin|kiya|kiye|kari|kara|bhari|bhara|bhare|diya|di|kare|karoge|bharoge|doge|hua|hui|gaya|gayi|de)\s+)to\b|\bwarna\b|\botherwise\b|\bor\b|लेकिन|परंतु|(?<![\p{L}\p{M}])(?:तो|वरना)(?![\p{L}\p{M}])/giu;

// Extra pattern rules: flexible word-window matches that fixed phrases miss.
// Each is applied to normalized text; same negation policy as keywords.
// Every Hinglish form of "tell / send / give / type it": stem × ending, built in
// one place so "bata do", "bata dena", "bata dijiye", "bata de", "batao" … all
// behave the same. (Negated forms — "mat batana" — are handled by isNegated.)
const HL_STEMS = ["bata", "bhej", "de", "bol", "likh", "daal", "dal", "suna", "padh ke suna", "padhke suna", "share kar", "send kar", "forward kar", "enter kar", "type kar", "message kar", "msg kar", "whatsapp kar", "sms kar"];
const HL_ENDS = ["do", "dena", "dijiye", "dijiyega", "de", "dein", "dena hai"];
const HL_GIVE = [
  ...HL_STEMS.flatMap((st) => HL_ENDS.map((e) => `${st} ${e}`)),
  "batao", "bhejo", "dedo", "bolo", "likho", "daalo", "dalo", "sunao", "padh ke sunao", "type karo", "share karo", "share karein", "batayein", "bataiye",
  "bhejiye", "batana", "bhejna", "bolna", "likhna", "daalna", "share karna",
].sort((a, b) => b.length - a.length).join("|");

// Necessity intent: "OTP dene ki zarurat hai", "OTP batana padega", "ओटीपी बताना
// जरूरी है". Infinitive / oblique verb + a word of need, and no "nahi" after it.
const HL_INF = ["bata", "bhej", "de", "suna", "bol", "likh", "daal", "dal", "share kar", "enter kar", "type kar", "send kar", "forward kar"]
  .flatMap((st) => [`${st}na`, `${st}ne`, `${st} na`, `${st} ne`]).concat(["bataana", "bataane"])
  .sort((a, b) => b.length - a.length).join("|");
const HL_NEED = "zarurat|zaroorat|jarurat|jaroorat|zaroori|zaruri|jaruri|zarori|padega|padegi|padenge|padta|hoga|hogi|honge|chahiye|compulsory|mandatory|required|necessary";
const HI_INF = "बताना|बताने|देना|देने|भेजना|भेजने|शेयर करना|शेयर करने|सुनाना|सुनाने|डालना|डालने|लिखना|लिखने";
const HI_NEED = "जरूरी|ज़रूरी|ज़रूरत|जरूरत|आवश्यक|आवश्यकता|पड़ेगा|पड़ेगी|पड़ता|होगा|होगी|चाहिए|अनिवार्य";

// Payment vocabulary for the clause-level money rules.
const CL = String.raw`[^.,;!?।\n]`;
const PAYV = String.raw`\b(?:pay|send|transfer|deposit|bhejo|bhej do|bhej dena|bhejna|bhejne|bhejiye|jama|bharo|bharna|bharni|bharein|paytm|gpay|phonepe)\b|जमा|भेजें|भेजो|भेजना|भेज दें|भुगतान|ट्रांसफर`;
const PAYCOND = String.raw`\b(?:pehle|before|first|advance|unlock|unlocking|release|to receive|to get|paane|pane|milne se pehle|tabhi|refundable|security deposit|security|insurance)\b|से पहले|पहले|पाने के लिए|सिक्योरिटी|बीमा|अग्रिम|रिफंडेबल`;
const PAYLEGIT = String.raw`\b(?:emi|installment|instalment|due|overdue|kist|qist|late fee|deducted|kat jayega|katega|kategi|from the loan amount|loan amount se)\b|ईएमआई|किस्त|बकाया|कटेगा|काट`;
const PAYTO = String.raw`\b(?:mere|meri|mera|my|mujhe|agent ke|agent's|agents|our agent|the agent|executive ke|personal)\s+(?:[\p{L}]+\s+){0,2}?(?:upi|number|account|khata|khaate|wallet|paytm|phonepe|gpay|upi id)\b|(?:मेरे|एजेंट के|प्रतिनिधि के|अधिकारी के)\s+(?:\S+\s+){0,1}?(?:खाते|नंबर|यूपीआई|वॉलेट)`;

const PATTERN_RULES = [
  { id: "SECRET_REQUEST", re: /\b(share|send|tell|give|provide|forward|confirm|enter here)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+(otp|upi pin|pin|cvv|password)\b/u },
  { id: "SECRET_REQUEST", re: new RegExp(String.raw`\b(otp|upi pin|pin|cvv|password)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,2}?[^\p{L}\p{N}.!?।]+(${HL_GIVE}|do)\b`, "u") },
  { id: "SECRET_REQUEST", re: /(ओटीपी|पिन|पासवर्ड|सीवीवी)(?:\s+\S+){0,2}?\s+(सुना दें|सुना दो|सुनाएं|सुनाओ|पढ़कर सुनाएं|पढ़ कर सुनाएं|टाइप करें|टाइप कर दें|मैसेज करें|व्हाट्सएप करें|शेयर करें|शेयर करो|शेयर कर दें|शेयर कीजिए|बता दें|बता दो|बता दीजिए|भेज दें|भेज दो|बताएं|बताइए|बताओ|भेजें|भेजो|भेजिए|दें|दीजिए|डालें|डालो)/u },
  // A PIN is never needed to RECEIVE money: "loan paane ke liye UPI PIN daalo"
  { id: "SECRET_REQUEST", re: /\b(receive|paane|pane|milne|lene|credit|disburse)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,4}?[^\p{L}\p{N}.!?।]+(upi pin|pin|otp)\b/u },
  { id: "SECRET_REQUEST", re: /\b(otp|upi pin|pin)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,2}?[^\p{L}\p{N}.!?।]+(daalo|dalo|daaliye|daliye|enter karo|enter karein|enter kar do|enter kar dena|likho)\b/u },
  { id: "SECRET_REQUEST", re: /(पाने|मिलने|लेने)(?:\s+\S+){0,4}?\s+(यूपीआई पिन|पिन|ओटीपी)/u },
  // "Enter your UPI PIN to receive the loan amount"
  { id: "SECRET_REQUEST", re: /\b(upi pin|pin|otp)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,2}?[^\p{L}\p{N}.!?।]+(to|for)\W+(receive|get|claim|credit)\b/u },
  // Safety advice followed by a request: "OTP kisi ko mat dena, bas mujhe bata do"
  { id: "SECRET_REQUEST", re: /(?<=\b(?:otp|upi pin|pin|cvv|password)\b[^.!?।]*?)\b(bas|sirf|only|just|except|but|lekin|par)\W+(?:[\p{L}]+\W+){0,2}?(mujhe|muje|hume|hamein|humein|me|us|our agent|agent|agent ko)\W+(?:[\p{L}]+\W+){0,2}?(bata|batao|bata do|bhej|bhejo|bhej do|de do|dedo|send|tell|share|give)\b/u },
  { id: "SECRET_REQUEST", re: /(?<=(?:ओटीपी|पिन|पासवर्ड)[^.!?।]*?)(बस|सिर्फ़|सिर्फ|केवल|लेकिन)\s+(?:\S+\s+){0,2}?(मुझे|हमें|एजेंट को)\s+(?:\S+\s+){0,2}?(बता|भेज|दे)/u },
  // "Read out the OTP"
  { id: "SECRET_REQUEST", re: /\b(read out|read|say|bolo|bol do|padh ke sunao)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+(otp|upi pin|pin)\b/u },
  { id: "SECRET_REQUEST", re: new RegExp(String.raw`\b(otp|upi pin|pin|cvv|password)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+(?:${HL_INF})\s+(?:ki\s+|ka\s+|ke\s+)?(?:${HL_NEED})\b(?!\s+(?:hi\s+)?(?:nahi|nahin|not)\b)`, "u") },
  { id: "SECRET_REQUEST", re: new RegExp(String.raw`(ओटीपी|यूपीआई पिन|पिन|पासवर्ड|सीवीवी)(?:\s+[^\s।.!?]+){0,3}?\s+(?:${HI_INF})\s+(?:की\s+|का\s+)?(?:कोई\s+)?(?:${HI_NEED})(?!\s+नहीं)`, "u") },
  // ---- secrets: wider request forms ("OTP mere number par bhejo", "reply with your OTP")
  { id: "SECRET_REQUEST", re: new RegExp(String.raw`\b(otp|upi pin|pin|cvv|password)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{M}\p{N}]+){0,5}?[^\p{L}\p{N}.!?।]+(${HL_GIVE})\b`, "u") },
  // "WhatsApp | Loan desk — Your password was changed" is a header + a finished event, not "WhatsApp me your password".
  { id: "SECRET_REQUEST", re: /\b(reply with|reply|whatsapp|message|text|sms|dm)\b(?!\s*[|:—–])(?:[^\p{L}\p{N}.!?।|—–]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।|—–]+(otp|upi pin|pin|cvv|password)\b(?!\s+(?:was|were|has been|have been|is|got) (?:changed|reset|updated|set|expired|blocked|generated))/u },
  { id: "SECRET_REQUEST", re: /\b(read|tell|say|give)\s+(?:me|us|it|him|her|the caller|the agent|our agent)?\s*(?:out\s+)?(?:the\s+|your\s+)?(otp|upi pin|pin|cvv|password)\b/u },
  { id: "SECRET_REQUEST", re: /(ओटीपी|एटीएम पिन|यूपीआई पिन|पिन|पासवर्ड|सीवीवी)((?:\s+(?!न\s|मत\s|नहीं\s|ना\s)[^\s।.!?]+){0,4}?)\s+(बताइए|बताइये|बताएँ|बताएं|बता दें|बता दीजिए|बता दो|भेजिए|भेजें|भेज दें|भेज दीजिए|दीजिए|दे दीजिए|बोलिए|शेयर करें)(?![\p{L}\p{M}])/u },
  { id: "REMOTE_ACCESS", re: /\bgive\s+(?:us|me|our agent|the agent|him|them)\s+(?:full\s+|remote\s+)?(?:control|access)\b/u },
  { id: "THREAT", re: /\b(office|ghar|gharwalon|ghar walon|family|rishtedar|dost|contacts?)\s*(?:walon|waalon|wale|waale|walo)?\s+ko\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,4}?[^\p{L}\p{N}.!?।]+(bata denge|bata dunga|call karenge|phone karenge|bhej denge|badnaam kar denge)\b/u },
  // ---- remote control without an app name
  { id: "REMOTE_ACCESS", re: /\bremote(?:ly)?\s+(?:access|control|support|assistance|desktop)\b/u },
  { id: "REMOTE_ACCESS", re: /\b(control|access|operate|chala)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+(phone|mobile|device|screen)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,1}?[^\p{L}\p{N}.!?।]+(remotely|door se)\b/u },
  { id: "REMOTE_ACCESS", re: /\baccessibility\s+(?:access|permission|service|services|setting|settings)\b/u },
  { id: "REMOTE_ACCESS", re: /रिमोट\s*(?:एक्सेस|कंट्रोल|कनेक्शन)|(?:फ़ोन|फोन|मोबाइल)\s+का\s+(?:कंट्रोल|नियंत्रण)/u },
  // ---- money asked before the loan: pay-verb + amount + "before / to unlock / refundable…", in ONE clause, in any order
  { id: "ADVANCE_FEE", re: new RegExp(String.raw`(?<![^.,;!?।\n])(?=${CL}*?(?:${PAYV}))(?=${CL}*?[0-9])(?=${CL}*?(?:${PAYCOND}))(?!${CL}*?(?:${PAYLEGIT}))${CL}+`, "u") },
  // ---- money to a person: pay-verb + "my / agent's … UPI / number / account"
  { id: "PERSONAL_PAYMENT", re: new RegExp(String.raw`(?<![^.,;!?।\n])(?=${CL}*?(?:${PAYV}))(?=${CL}*?(?:${PAYTO}))${CL}+`, "u") },
  { id: "PERSONAL_PAYMENT", re: /\bpersonal\s+(?:bank\s+)?(?:account|number|upi(?:\s+id)?|wallet|paytm)\b/u },
  // ---- collect requests and QR codes "to receive" money (they SEND money)
  { id: "COLLECT_REQUEST", re: /\b(approve|accept|confirm|authori[sz]e|manzoor)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+(?:upi\s+)?(collect|payment)\s+request\b/u },
  { id: "COLLECT_REQUEST", re: /\b(?:upi\s+)?collect\s+request\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,2}?[^\p{L}\p{N}.!?।]+(approve|accept|manzoor|confirm)\b/u },
  { id: "COLLECT_REQUEST", re: /\bscan\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+qr\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,5}?[^\p{L}\p{N}.!?।]+(receive|get|claim|paane|pane|milega|milenge|credit)\b/u },
  { id: "COLLECT_REQUEST", re: /\bqr\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,2}?[^\p{L}\p{N}.!?।]+scan\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,4}?[^\p{L}\p{N}.!?।]+(paane|pane|receive|milega|milenge|loan)\b/u },
  { id: "COLLECT_REQUEST", re: /(पाने|मिलने|लेने)(?:\s+[^\s।.!?]+){0,5}?\s+(?:क्यूआर|QR|qr)\s*(?:कोड)?\s*स्कैन|(?:कलेक्ट\s*(?:रिक्वेस्ट|अनुरोध))\s+(?:स्वीकार|मंज़ूर|अप्रूव)/u },
  // ---- private data beyond what a loan needs
  { id: "ACCESS_CONTACTS", re: /\b(upload|send|share|give|forward|export|bhejo|bhej do|de do|dijiye)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+(address book|phonebook|phone book|contact list|contacts|call logs?|call history|call records|sms history|message history|private videos)\b/u },
  { id: "ACCESS_CONTACTS", re: /\b(address book|phonebook|phone book|contact list|call logs?|call history|call records|sms history|gallery)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+(bhejo|bhej do|bhejna|de do|do|dijiye|upload karo|share karo|send)\b/u },
  { id: "ACCESS_CONTACTS", re: /(संपर्क सूची|कॉन्टैक्ट लिस्ट|कॉल हिस्ट्री|कॉल लॉग|कॉल रिकॉर्ड|फ़ोनबुक|फोनबुक|गैलरी)(?:\s+[^\s।.!?]+){0,3}?\s+(भेजें|भेजो|भेज दें|दें|शेयर करें|अपलोड करें)/u },
  // ---- documents to a private chat / person
  { id: "SENSITIVE_CHAT", re: new RegExp(String.raw`(?<![^.;!?।\n])(?=[^.;!?।\n]*?\b(?:send|share|upload|forward|bhejo|bhej do|bhejna|bhej dena)\b)(?=[^.;!?।\n]*?\b(?:aadhaar|aadhar|pan|bank statement|statement|passbook|salary slip|id|id proof|identity proof|documents?|kyc documents|cheque)\b)(?=[^.;!?।\n]*?\b(?:whatsapp|telegram|personal email|gmail|private|my number|mere number|mere whatsapp|instagram|dm)\b)[^.;!?।\n]+`, "u") },
  { id: "SENSITIVE_CHAT", re: /(?=[^।.!?]*?(?:आधार|पैन|बैंक स्टेटमेंट|स्टेटमेंट|दस्तावेज़|दस्तावेज|पासबुक))(?=[^।.!?]*?(?:व्हाट्सएप|व्हाट्सऐप|टेलीग्राम|मेरे नंबर))(?=[^।.!?]*?(?:भेजें|भेजो|भेज दें))[^।.!?]+/u },
  // ---- threats: harm to photos / to the person's circle, in a pressure sentence
  { id: "THREAT", re: /\b(or|otherwise|else|warna|nahi to)\b[^.!?।]{0,40}?\b(publish|post|leak|share|send|upload|circulate|viral|forward)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,4}?[^\p{L}\p{N}.!?।]+(photos?|pictures?|pics|videos?|images?)\b/u },
  { id: "THREAT", re: /\b(call|tell|message|inform|shame|defame|expose|humiliate|visit|contact)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,5}?[^\p{L}\p{N}.!?।]+(contacts|contact list|family|relatives|office|employer|colleagues|friends|everyone|phonebook|neighbou?rs)\b(?=[^.!?।]*$|[^.!?।]*[.!?।])/u },
  { id: "THREAT", re: /\b(photo|photos|pic|pics|video|videos|tasveer)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,3}?[^\p{L}\p{N}.!?।]+(viral|leak|edit karke|morph karke|bhej denge|daal denge|post kar denge|post karenge|share kar denge)\b/u },
  { id: "THREAT", re: /\b(contacts?|contact list|family|ghar walon|gharwalon|rishtedaron|office|doston|dosto|sabko|sab ko)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,2}?[^\p{L}\p{N}.!?।]+(call karenge|call kar denge|phone karenge|message karenge|bata denge|bhej denge|badnaam kar denge|badnaam karenge)\b/u },
  { id: "THREAT", re: /\bbadnaam\s+(?:kar\s+denge|karenge|kar dunga)\b|\bshame you\b/u },
  { id: "THREAT", re: /(फोटो|फ़ोटो|तस्वीरें|तस्वीर|वीडियो)(?:\s+[^\s।.!?]+){0,3}?\s+(वायरल|लीक|भेज देंगे|डाल देंगे)|(संपर्कों|रिश्तेदारों|परिवार|दोस्तों|ऑफिस)(?:\s+[^\s।.!?]+){0,4}?\s+(भेज देंगे|फोन करेंगे|कॉल करेंगे|बता देंगे|बदनाम कर देंगे)/u },
  { id: "REMOTE_ACCESS", re: /\b(screen)\b(?:\W+[\p{L}\p{N}]+){0,2}?\W+(share|sharing|dikhao)\b/u },
  { id: "SENSITIVE_CHAT", re: /\b(aadhaar|aadhar|pan card|pan|selfie)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,4}?[^\p{L}\p{N}.!?।]+(bhejo|bhej do|bhejna|bhejne|bhej dena|whatsapp karo|whatsapp karna|send|share|upload)\b/u },
  { id: "SENSITIVE_CHAT", re: /(आधार|पैन|सेल्फी)(?:\s+[^\s।.!?]+){0,4}?\s+(भेजें|भेजो|भेजिए|भेजना|भेजने|भेज दें|व्हाट्सऐप|व्हाट्सएप)/u },
  { id: "ACCESS_CONTACTS", re: /\b(contacts?|contact list|gallery|photos|call logs?)\b(?:\W+[\p{L}\p{N}]+){0,2}?\W+(access|permission)\b(?:\W+[\p{L}]+){0,1}?\W+(do|de do|dijiye|dein|dena|dene|de dena|allow karo|allow karna|give|grant)\b/u },
  { id: "ACCESS_CONTACTS", re: /\b(allow|give|grant)\b(?:\W+[\p{L}]+){0,3}?\W+access\W+to\W+(?:[\p{L}]+\W+){0,2}?(contacts|gallery|photos|call logs)\b/u },
  { id: "ACCESS_CONTACTS", re: /(संपर्क|कॉन्टैक्ट|गैलरी)(?:\s+\S+){0,3}?\s+(अनुमति|एक्सेस)\s+(दें|दो|दीजिए|देना|देने|दे दें)/u },
  { id: "APK_INSTALL", re: /apk(?:\s+\S+){0,2}?\s+(इंस्टॉल|डाउनलोड)/u },
  { id: "SENSITIVE_CHAT", re: /\b(send|share|upload|bhejo)\b(?:\W+[\p{L}]+){0,3}?\W+(aadhaar|aadhar|pan|selfie)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}]+){0,6}?[^\p{L}\p{N}.!?।]+(whatsapp|telegram|chat)\b/u },
  { id: "APK_INSTALL", re: /\b(install|download)\b(?:\W+[\p{L}\p{N}]+){0,3}?\W+apk\b/u },
  { id: "APK_INSTALL", re: /\bapk\b(?:\W+[\p{L}\p{N}]+){0,2}?\W+(install|download)\b/u },
  { id: "THREAT", re: /\b(photo|photos|pics)\b(?:\W+[\p{L}\p{N}]+){0,4}?\W+(viral|everyone|contact list|contacts|relatives)\b/u },
  { id: "THREAT", re: /\b(viral kar denge|family ko bata|rishtedaron ko)\b/u },
  { id: "THREAT", re: /(वायरल|बदनाम|रिश्तेदारों को)/u },
  { id: "ADVANCE_FEE", re: /\b(pay|deposit|transfer|bhejo|jama karo)\b(?:\W+[\p{L}\p{N}]+){0,4}?\W+(processing fee|processing charge|registration fee|file charge|security deposit)\b/u },
  { id: "ADVANCE_FEE", re: /\b(processing fee|registration fee|file charge)\b(?:\W+[\p{L}\p{N}]+){0,2}?\W+(bhejo|jama karo|pay karo|first|pehle)\b/u },
  { id: "ADVANCE_FEE", re: /\b(fee|fees|charge)\s+pehle\b/u },
  { id: "ADVANCE_FEE", re: /(पहले|अग्रिम)(?:\s+\S+){0,2}?\s+(शुल्क|फीस|पैसे|पैसा)/u },
  // "pehle ₹499 jama karo" / "पहले ₹499 जमा करो": an amount to pay BEFORE the loan
  { id: "ADVANCE_FEE", re: /\bpehle\b(?:\W+[\p{L}]+){0,2}?\W+[0-9][0-9,]*(?:\W+[\p{L}\p{N}]+){0,2}?\W+(jama|bhejo|bhej do|bhejna|bhejne|bharna|bharni|bharne|pay|transfer|deposit)\b/u },
  { id: "ADVANCE_FEE", re: /पहले(?:\s+\S+){0,2}?\s+₹?\s*[0-9][0-9,]*(?:\s+\S+){0,2}?\s+(जमा|भेजें|भेजो|भुगतान)/u },
  // English: "Pay ₹499 before the loan is released" / "deposit 999 to unlock funds"
  { id: "ADVANCE_FEE", re: /\b(pay|deposit|transfer|send)\b(?:\W+[\p{L}\p{N}]+){0,7}?\W+before\b(?:\W+[\p{L}]+){0,3}?\W+(loan|disbursal|disbursement|release|released|approval|credit|credited)\b/u },
  { id: "ADVANCE_FEE", re: /\b(pay|deposit|transfer|send)\b(?:\W+[\p{L}\p{N}]+){0,4}?\W+(to|for)\W+(release|unlock|activate|get)\b(?:\W+[\p{L}]+){0,2}?\W+(loan|funds|money|amount)\b/u },
  // 1. "File charge 799 abhi Paytm karo tabhi paisa aayega" — a fee amount to pay now
  { id: "ADVANCE_FEE", re: /\b(fee|fees|charge|charges|shulk)\b(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,2}?[^\p{L}\p{N}.!?।]+[0-9][0-9,]*(?:[^\p{L}\p{N}.!?।]+[\p{L}\p{N}]+){0,2}?[^\p{L}\p{N}.!?।]+(paytm|gpay|phonepe|pay karo|bhejo|bhej do|jama karo|transfer karo)\b/u },
  // 3. Hindi: "लोन पाने के लिए … बीमा शुल्क भेजें"
  { id: "ADVANCE_FEE", re: /(पाने|मिलने|लेने|जारी करने)\s+के\s+लिए(?:\s+\S+){0,7}?\s+(शुल्क|फीस|चार्ज)\s+(भेजें|भेजो|जमा|भरें|दें)/u },
  { id: "PERSONAL_PAYMENT", re: /(प्रतिनिधि|एजेंट|अधिकारी|मैनेजर|कर्मचारी)\s+के\s+(निजी\s+|पर्सनल\s+)?(खाते|अकाउंट|यूपीआई|नंबर)/u },
  // 6. Hindi: "एटीएम पिन और कार्ड नंबर इस नंबर पर एसएमएस करें"
  { id: "SECRET_REQUEST", re: /(पिन|ओटीपी|पासवर्ड|सीवीवी)(?:\s+[^\s।.!?]+){0,7}?\s+(एसएमएस|मैसेज|व्हाट्सएप)\s+(करें|करो|कीजिए)/u },
  { id: "NO_ASSESSMENT", re: /\b(koi|bina)\s+documents?\b|\bdocuments?\s+nahi\b/u },
  { id: "URGENCY", re: /\b(limited period|aaj raat tak|turant|abhi apply)\b/u },
];

// ------------------------------------------------------------- rule match
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

function isLatin(s) { return /^[\x00-\x7F]+$/.test(s); }

function buildKeywordRe(kw, strictEnd = false) {
  const k = escapeRe(kw.toLowerCase().normalize("NFC")).replace(/\s+/g, "\\s+");
  // Start boundary always; end boundary for Latin (Hindi phrases inflect),
  // or when asked (single-syllable Hindi words like न must not match ने).
  const end = strictEnd || isLatin(kw) ? `(?![${LETTER}])` : "";
  return new RegExp(`(?<![${LETTER}])${k}${end}`, "u");
}

let compiledCache = new WeakMap();
function compileRules(rules) {
  if (compiledCache.has(rules)) return compiledCache.get(rules);
  const out = [];
  for (const r of rules.text_rules) {
    for (const [lang, list] of Object.entries(r.keywords)) {
      for (const kw of list) out.push({ id: r.id, lang, kw, re: buildKeywordRe(kw) });
    }
  }
  for (const p of PATTERN_RULES) out.push({ id: p.id, lang: "pattern", kw: null, re: p.re });
  compiledCache.set(rules, out);
  return out;
}

function clauseStart(text, idx) {
  let start = 0;
  CLAUSE_SPLIT.lastIndex = 0;
  let m;
  while ((m = CLAUSE_SPLIT.exec(text)) !== null) {
    if (m.index >= idx) break;
    start = m.index + m[0].length;
  }
  return start;
}

const NEG_RES = NEGATION.map((n) => buildKeywordRe(n, true));
// Hindi/Hinglish often put the negation AFTER the object: "pehle fee mat dena",
// "OTP kisi ko na batayein". Only a negation word directly followed by a verb
// counts, so "OTP bhejo nahi to…" (a threat) is not read as advice.
const POST_NEG = /^(?:[^\p{L}\p{M}\p{N}]+[\p{L}\p{M}\p{N}]+){0,5}?[^\p{L}\p{M}\p{N}]+(mat|nahi|nahin|na|मत|न|नहीं)\s+(padega|padegi|padta|padti|padenge|hoga|hogi|honge|पड़ेगा|पड़ेगी|पड़ता|पड़ती|होगा|होगी|होंगे|karni|karne|karni hogi|bharni|bharna|bhejne|deni|dene|jama|li|lete|leti|liya|lagti|lagta|chahiye|lagta|hota|dena|do|dijiye|dein|bhejna|bhejo|bhejiye|karna|karo|karein|batana|batao|batayein|share|daalna|daalo|install|दें|दो|दीजिए|देना|देनी|करो|करिए|कीजिए|भेजें|भेजना|भेजने|बताएं|बताना|करें|करना|करनी|करने|डालें|जमा)(?![\p{L}])/u;
const REFUSE_ADVICE_WHO = /\b(koi bhi|agar koi|if anyone|if someone|anyone who|whoever|jo bhi)\b|कोई भी|अगर कोई/u;
const REFUSE_ADVICE_DO = /\b(mana kar|mana karo|mana karein|refuse|reject|ignore|report|block|shikayat|hang up|phone kaat|call kaat|kaat do|cut the call|disconnect|band kar do)\w*|मना कर|शिकायत|रिपोर्ट करें|ब्लॉक करें|फोन काट|कॉल काट/u;
// "OTP batana zaroori nahi hai", "OTP bhejne ki koi zaroorat nahi", "ओटीपी
// बताना ज़रूरी नहीं है", "not required" — a statement that it is NOT needed.
const NOT_NEEDED_AFTER = /^(?:[^\p{L}\p{M}\p{N}.,;!?।]+[\p{L}\p{M}\p{N}]+){0,3}?[^\p{L}\p{M}\p{N}.,;!?।]+(?:ki\s+|की\s+)?(?:koi\s+|कोई\s+)?(?:bhi\s+|भी\s+)?(zaroori|zaruri|jaruri|zarori|zaroorat|zarurat|jarurat|jaroorat|required|needed|necessary|ज़रूरी|जरूरी|ज़रूरत|जरूरत|आवश्यक|आवश्यकता)\s+(?:hi\s+|ही\s+)?(nahi|nahin|not|नहीं)/u;
const NOT_NEEDED_BEFORE = /\b(no need to|not required to|not need to|don't need to|do not need to|need not|never need to|never required to)\b[^.!?।]*$/u;
function isNegated(text, matchIndex, matchText, depth = 0) {
  if (depth < 2) {
    // "X ya Y … mat dena": the negation after a list covers every item in it.
    const after = text.slice(matchIndex + matchText.length);
    // Only for a listed item ("AnyDesk ya TeamViewer"), never after a request verb
    // ("OTP bata do aur documents bhejna zaroori nahi" stays a request).
    const endsInVerb = /(?:\b(?:do|dena|de|dein|dijiye|karo|bhejo|batao|bata|bhej)|दें|दो|भेजें|बताएं)\s*$/u.test(matchText);
    const co = !endsInVerb && after.match(/^\s*(?:ya|or|aur|and|या|और|\/)\s+(?:[^\s.,;!?।]+\s+){0,3}?/u);
    const next = co && after.slice(co[0].length).match(/^[^\s.,;!?।]+/u);
    if (next && isNegated(text, matchIndex + matchText.length + co[0].length, next[0], depth + 1)) return true;
    // "You never need to approve a collect request or scan a QR": a negated
    // clause right before "or / ya" carries over (but not to a new threat
    // "pay or we will…", which starts with its own subject).
    const before0 = text.slice(0, clauseStart(text, matchIndex));
    const prev = before0.match(/\b(?:or|ya)\s*$|(?:या)\s*$/u);
    if (prev && !/^\s*(?:we|i|hum|main|ham|tum|they)\b/u.test(text.slice(before0.length))) {
      const cut = before0.length - prev[0].length;
      if (cut > 0 && isNegated(text, cut, "", depth + 1)) return true;
    }
  }
  let before = text.slice(clauseStart(text, matchIndex), matchIndex);
  // "Loan ke paise nahi lautaye to photo viral kar denge" — the "nahi" belongs to
  // the condition, not to what follows "to"; drop everything up to that "to".
  before = before.replace(/^[\s\S]*\b(?:nahi|nahin|na)\s+(?:\S+\s+){0,2}?to\s+/u, "")
    .replace(/^[\s\S]*(?:नहीं|न)\s+(?:\S+\s+){0,2}?तो\s+/u, "");
  // "No genuine lender asks for…", "koi bhi asli lender nahi maangta"
  if (/\b(?:no|never a|koi bhi)\s+(?:genuine|real|legitimate|legit|registered|rbi|bank|lender|asli)\b/u.test(before)) return true;
  const window = before.split(/\s+/).slice(-8).join(" ") + " " + matchText;
  if (NEG_RES.some((re) => re.test(window))) return true;
  if (/\bno\s*$/.test(before)) return true; // "No processing fee is paid first"
  if (NOT_NEEDED_BEFORE.test(before)) return true;
  if (NOT_NEEDED_AFTER.test(text.slice(matchIndex + matchText.length))) return true;
  // "Koi bhi AnyDesk chalu karne bole to mana kar do" / "If anyone asks you to
  // install AnyDesk, refuse" — describing a request in order to refuse it.
  const sStart = Math.max(...[".", "!", "?", "।", "\n"].map((c) => text.lastIndexOf(c, matchIndex - 1))) + 1;
  const sEndRel = text.slice(matchIndex).search(/[.!?।\n]/);
  const sentence = text.slice(sStart, sEndRel < 0 ? undefined : matchIndex + sEndRel);
  // "who" must come before the request and the refusal after it — so a scammer's
  // cover-up ("AnyDesk chalu karo, koi bhi puche to mana kar dena") still counts.
  const pre = text.slice(sStart, matchIndex), post = sentence.slice(matchIndex - sStart + matchText.length);
  if (REFUSE_ADVICE_WHO.test(pre) && REFUSE_ADVICE_DO.test(post)) return true;
  // Describing a threat ("photo viral karne ki dhamki de to 1930 call karo") is not making one
  if (/^(?:\W+[\p{L}]+){0,2}?\W+(?:ki\s+)?(?:dhamki\s+(?:de|mile|aaye|di jaye)\s+to|threatens?\s+you\W+(?:call|report)|धमकी\s+(?:दे|मिले)\s+तो)/u.test(text.slice(matchIndex + matchText.length))) return true;
  const after = text.slice(matchIndex + matchText.length);
  const end = after.search(/[.,;!?।\n]|\b(?:aur|and)\b|(?<![\p{L}\p{M}])और(?![\p{L}\p{M}])|(?<=\b(?:nahi|nahin|kiya|kiye|kari|kara|bhari|bhara|bhare|diya|di|kare|karoge|bharoge|doge|hua|hui|gaya|gayi|de)\s+)to\b|\bwarna\b|(?<![\p{L}])तो(?![\p{L}])/u);
  return POST_NEG.test(end < 0 ? after : after.slice(0, end));
}

export function matchTextRules(norm, rules, isProtected = null) {
  const hits = new Map(); // id -> {span}
  const negated = new Map();
  for (const c of compileRules(rules)) {
    // Check EVERY occurrence, not just the first: "OTP kisi ko mat dena … OTP
    // mujhe bhejo" — a negated first mention must not hide a later request.
    c.g ??= new RegExp(c.re.source, c.re.flags.includes("g") ? c.re.flags : c.re.flags + "g");
    c.g.lastIndex = 0;
    let m;
    while ((m = c.g.exec(norm))) {
      if (!m[0]) { c.g.lastIndex++; continue; }
      // Negated, or inside a clause the intent layer reads as refusing / warning /
      // describing ("Refuse any request to install TeamViewer").
      if (isNegated(norm, m.index, m[0]) || (isProtected && isProtected(m.index, m.index + m[0].length))) {
        if (!negated.has(c.id)) negated.set(c.id, m[0]);
        continue;
      }
      if (!hits.has(c.id)) hits.set(c.id, { span: m[0], via: c.lang });
      break;
    }
  }
  return { hits, negated };
}

// --------------------------------------------------------------- URL parse
// Subset of the Public Suffix List relevant to India + the reserved .example
// suffix used by all demo fixtures. Anything else falls back to "last label".
const MULTI_SUFFIXES = new Set([
  "co.in", "net.in", "org.in", "firm.in", "gen.in", "ind.in", "ac.in", "edu.in", "res.in",
  "gov.in", "nic.in", "bank.in", "fin.in", "co.uk", "org.uk", "com.au", "co.jp",
]);
const KNOWN_TLDS = new Set([
  "com", "in", "net", "org", "info", "biz", "xyz", "top", "online", "site", "app", "io", "co",
  "me", "ly", "gl", "gd", "cc", "id", "at", "to", "link", "live", "shop", "club", "loan",
  "money", "finance", "cash", "bank", "example", "uk", "au", "jp",
]);
const SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "shorturl.at",
  "ow.ly", "buff.ly", "tiny.cc", "s.id", "t.ly", "v.gd", "rebrand.ly",
  "tiny-route.example", // fictional demo shortener from the research fixture
]);

export function registrableDomain(host) {
  const h = host.replace(/\.$/, "").toLowerCase();
  const labels = h.split(".");
  if (labels.length < 2) return h;
  const last2 = labels.slice(-2).join(".");
  if (MULTI_SUFFIXES.has(last2) && labels.length >= 3) return labels.slice(-3).join(".");
  return last2;
}

const URL_SCHEME_RE = /\b(?:https?|hxxps?|ftp|javascript|data|file|intent):[^\s<>"'`]+/giu;
const BARE_RE = /(?<![@\p{L}\p{N}.\/-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?(?:\.|\[\.\]))+([a-z]{2,24})(?:\/[^\s<>"'`]*)?/giu;

function trimTrailing(u) { return u.replace(/[).,;:!?'"\]]+$/u, ""); }

export function extractUrls(text) {
  const found = [];
  const taken = [];
  let m;
  URL_SCHEME_RE.lastIndex = 0;
  while ((m = URL_SCHEME_RE.exec(text)) !== null) {
    found.push({ raw: trimTrailing(m[0]), hasScheme: true });
    taken.push([m.index, m.index + m[0].length]);
  }
  BARE_RE.lastIndex = 0;
  while ((m = BARE_RE.exec(text)) !== null) {
    const inside = taken.some(([a, b]) => m.index >= a && m.index < b);
    if (inside) continue;
    // "rb.gy/ab12": a known shortener counts even when its ending is not in our list.
    if (!KNOWN_TLDS.has(m[1].toLowerCase()) && !SHORTENERS.has(m[0].split("/")[0].toLowerCase())) continue;
    found.push({ raw: trimTrailing(m[0]), hasScheme: false });
  }
  return found.slice(0, LIMITS.maxUrls);
}

// Confusable skeleton (tiny subset of Unicode TR39 ideas) for host labels.
const CONFUSABLE = { "0": "o", "1": "l", "3": "e", "5": "s", "@": "a",
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "і": "i", "ӏ": "l" };
export function skeleton(s) {
  return Array.from(s.toLowerCase()).map((ch) => CONFUSABLE[ch] || ch).join("")
    .replace(/rn/g, "m").replace(/vv/g, "w").replace(/-/g, "");
}

export function levenshtein(a, b) {
  const A = Array.from(a), B = Array.from(b);
  let prev = Array.from({ length: B.length + 1 }, (_, i) => i);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[B.length];
}

function mixedScript(label) {
  const hasLatin = /[a-z]/i.test(label);
  const hasOther = /[^\x00-\x7F]/.test(label);
  return hasLatin && hasOther;
}

export function analyzeUrl(item, directory) {
  const flags = [];
  let raw = item.raw;
  let defanged = false;
  if (/^hxxp/i.test(raw) || raw.includes("[.]")) {
    defanged = true;
    raw = raw.replace(/^hxxp/i, "http").replace(/\[\.\]/g, ".");
  }
  const schemeMatch = raw.match(/^([a-z][a-z0-9+.-]*):/i);
  const scheme = item.hasScheme && schemeMatch ? schemeMatch[1].toLowerCase() : null;
  if (scheme && scheme !== "http" && scheme !== "https") {
    // javascript:, data:, vbscript:, intent:, file: run code or open local things, not a web page.
    const flags = /^(?:javascript|data|vbscript|intent|file)$/.test(scheme) ? ["MALFORMED", "SCRIPT_LINK"] : ["MALFORMED"];
    return { raw: item.raw, host: null, registrable: null, flags, scheme, defanged };
  }
  let u;
  try {
    // Parsing only. `new URL` does not perform any network activity.
    u = new URL(scheme ? raw : "http://" + raw);
  } catch {
    return { raw: item.raw, host: null, registrable: null, flags: ["MALFORMED"], scheme, defanged };
  }
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const originalHost = (raw.replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0].split("@").pop() || "").split(":")[0];
  const reg = registrableDomain(host);

  if (u.username || u.password) flags.push("USERINFO");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) flags.push("IP_HOST");
  let path = u.pathname;
  try { path = decodeURIComponent(path); } catch { /* keep raw */ }
  let query = u.search;
  try { query = decodeURIComponent(query); } catch { /* keep raw */ }
  // ".../app.apk" or ".../dl?file=loan.apk": both hand you an installable file.
  if (path.toLowerCase().endsWith(".apk") || /\.apk(?:$|[&#])/i.test(query)) flags.push("APK_URL");
  if (scheme === "http") flags.push("NO_HTTPS");
  if (SHORTENERS.has(host) || SHORTENERS.has(reg)) flags.push("SHORTENER");
  const firstLabel = reg.split(".")[0];
  const digits = (firstLabel.match(/\d/g) || []).length;
  const hyphens = (host.match(/-/g) || []).length;
  if (firstLabel.length > 24 || digits >= 4 || hyphens >= 3) flags.push("ODD_HOST");

  // Directory-aware checks: lookalikes and brand-in-subdomain.
  let lookalikeOf = null, brandOf = null;
  const officialRegs = new Set(directory.rows.map((r) => registrableDomain(r.official_host)));
  if (!officialRegs.has(reg) && !flags.includes("IP_HOST")) {
    const labels = host.split(".");
    const sub = labels.slice(0, Math.max(0, labels.length - reg.split(".").length));
    for (const r of directory.rows) {
      const brand = registrableDomain(r.official_host).split(".")[0];
      if (sub.some((l) => l === brand || l.split("-").includes(brand))) { brandOf = r; break; }
      const sk = skeleton(firstLabel), bk = skeleton(brand);
      if (firstLabel !== brand && (sk === bk || (brand.length >= 6 && levenshtein(sk, bk) <= 1)
          || (firstLabel.includes(brand) && firstLabel !== brand))) { lookalikeOf = r; break; }
    }
  }
  if (brandOf) flags.push("BRAND_SUBDOMAIN");
  if (lookalikeOf) flags.push("CONFUSABLE");
  if (/^xn--|\.xn--/.test(host) && mixedScript(originalHost.split(".")[0])) {
    if (!flags.includes("CONFUSABLE")) flags.push("CONFUSABLE");
  }
  return {
    raw: item.raw, host, originalHost, registrable: reg, scheme: scheme || "unknown",
    flags, defanged, brandOf: brandOf?.dla_name || null, lookalikeOf: lookalikeOf?.dla_name || null,
    official: officialRegs.has(reg),
  };
}

// ------------------------------------------------------------ directory
const GENERIC_EN = new Set(["personal", "instant", "quick", "easy", "fast", "home", "gold", "car",
  "business", "education", "student", "your", "the", "a", "new", "special", "digital", "mobile", "small"]);
// Ordinary English words that start a sentence or a heading and are never lender names.
const COMMON_EN = new Set(["loan", "loans", "credit", "note", "reminder", "important", "update", "alert", "notice", "info",
  "dear", "hello", "hi", "your", "our", "my", "the", "this", "that", "new", "final", "urgent", "congratulations",
  "approved", "closed", "pending", "status", "payment", "emi", "account", "app", "official", "bank", "kyc", "demo",
  "today", "tomorrow", "please", "thank", "thanks", "welcome", "warning", "beware", "safety", "tip", "remember", "fraud"]);
const GENERIC_HI = new Set(["नया", "यह", "आपका", "आपके", "पर्सनल", "तुरंत", "आसान", "का", "के", "की", "इस", "बड़ा", "छोटा"]);

export function findLenderClaims(original, norm, directory, explicitClaim) {
  const found = [];
  const seen = new Set();
  const add = (name, source) => {
    const key = name.toLowerCase();
    if (!seen.has(key)) { seen.add(key); found.push({ name, source }); }
  };
  if (explicitClaim && explicitClaim.trim()) add(explicitClaim.trim(), "user");
  for (const r of directory.rows) {
    const re = buildKeywordRe(r.dla_name);
    if (re.test(norm)) add(r.dla_name, "text");
  }
  const text = original.normalize("NFC").replace(DEMO_PREFIX, "");
  const enRe = /\b([A-Z][\p{L}]+(?:\s[A-Z][\p{L}]+)?)\s+(Loans?|Lending|Credit|Finance|Finserv|Capital)\b/gu;
  let m;
  while ((m = enRe.exec(text)) !== null) {
    const words = m[1].split(" ").filter((w) => !GENERIC_EN.has(w.toLowerCase()) && !COMMON_EN.has(w.toLowerCase()));
    if (!words.length) continue;
    // "Note Loan closed", "Reminder Loan EMI" — an ordinary capitalised word before
    // the plain word "Loan"/"Credit" is not a brand. Only accept it as a lender name
    // when it looks like one: CamelCase ("QuickRupee"), two words, or a business
    // suffix ("Lending", "Finance", "Capital", "Finserv", "Loans").
    const looksLikeBrand = words.length > 1 || /^[A-Z][a-z]+[A-Z]/.test(words[0]) || !/^(loan|credit)$/i.test(m[2]);
    if (looksLikeBrand) add(words.join(" "), "text");
  }
  const hiRe = /(?<![\p{L}\p{M}])([\p{Script=Devanagari}]+)\s+(?:ऋण|क्रेडिट)(?![\p{L}\p{M}])/gu;
  while ((m = hiRe.exec(text)) !== null) if (!GENERIC_HI.has(m[1])) add(m[1], "text");
  const appRe = /ऐप\s+([\p{Script=Devanagari}]+)\s+नाम/gu;
  while ((m = appRe.exec(text)) !== null) add(m[1], "text");
  return found;
}

function findDirectoryRow(name, directory) {
  const n = name.toLowerCase().normalize("NFC");
  return directory.rows.find((r) =>
    r.dla_name.toLowerCase() === n || r.regulated_entity_fictional.toLowerCase() === n) || null;
}

export function checkDirectory(claims, urls, directory) {
  if (!directory || !directory.rows) return { status: "UNAVAILABLE", items: [] };
  const items = [];
  const realUrls = urls.filter((u) => u.registrable && !u.flags.includes("SHORTENER"));
  for (const c of claims) {
    const row = findDirectoryRow(c.name, directory);
    if (!row) { items.push({ claim: c.name, status: "NOT_FOUND" }); continue; }
    const officialReg = registrableDomain(row.official_host);
    const mismatched = realUrls.filter((u) => u.registrable !== officialReg);
    const matched = realUrls.filter((u) => u.registrable === officialReg);
    if (mismatched.length) {
      items.push({ claim: c.name, status: "MISMATCH", expected: row.official_host,
        actual: mismatched.map((u) => u.registrable) });
    } else if (matched.length) {
      items.push({ claim: c.name, status: "MATCH_NAME_AND_HOST", expected: row.official_host });
    } else {
      items.push({ claim: c.name, status: "MATCH_NAME_ONLY", expected: row.official_host });
    }
  }
  // A link to an unknown host with no named lender is itself an unverified claim.
  if (!claims.length) {
    for (const u of realUrls) {
      // Government / regulator sites (cybercrime.gov.in, sachet.rbi.org.in) are
      // where people report fraud — not a lender to look up.
      if (!u.official && !/\.(?:gov|nic)\.in$|(?:^|\.)rbi\.org\.in$|(?:^|\.)npci\.org\.in$/.test(u.registrable))
        items.push({ claim: u.registrable, status: "NOT_FOUND", fromLink: true });
    }
  }
  const order = ["MISMATCH", "NOT_FOUND", "MATCH_NAME_ONLY", "MATCH_NAME_AND_HOST"];
  const worst = items.map((i) => i.status).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
  return { status: worst || "NOT_APPLICABLE", items, asOf: directory.as_of, mode: directory.mode };
}

// ------------------------------------------------------------- decision
// The questions that must ALL be answered (none with "not sure") before a
// "not enough information" result may turn into a final one.
export const CRITICAL_QUESTIONS = ["ADVANCE_FEE", "SECRET_REQUEST", "APK_INSTALL", "REMOTE_ACCESS"];
function clarified(opts) {
  if (opts.clarified) return true;
  const asked = opts.asked || [];
  return !opts.unsure && CRITICAL_QUESTIONS.every((id) => asked.includes(id));
}
// Words that ask the reader to finish an unexplained step before getting a loan.
const PENDING_STEP = /\b(approved|pre-approved|approve ho|verification|verify karo|complete (the|your|remaining)|remaining step|ek step|step baaki|process (complete|pura)|activate|kyc (pending|complete|pura)|release (karne|ke liye|your)|unlock|claim (your|now)|congratulations|badhai)\b|स्वीकृत|मंज़ूर|सत्यापन|प्रक्रिया पूरी|केवाईसी पूरा/u;

// Plain safety advice ("our staff will never ask for…", "kabhi nahi maangta") —
// the classifier's safety net must not turn this into a warning on its own.
const SAFETY_ADVICE = /\b(?:beware|savdhan|bachein|bacho|fraud se|scam se)\b|सावधान|बचें|\b(never|kabhi nahi|kabhi bhi nahi|do not|don't|mat)\b[^.!?।]{0,30}?\b(ask|asks|maang|maangte|maangta|share|send|bhej|batao|batana)|कभी\s+(?:भी\s+)?(?:\S+\s+){0,3}?नहीं\s+(?:मांग|माँग)/u;

export const ML_NET = 0.8;
const CORRELATED = [["ADVANCE_FEE", "PERSONAL_PAYMENT"], ["APK_INSTALL", "APK_URL"]];

export function analyze(text, ctx, opts = {}) {
  const { rules, directory, model } = ctx;
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const original = String(text || "");
  if (!original.trim()) return { verdict: "EMPTY" };
  if (original.length > LIMITS.maxChars) return { verdict: "TOO_LONG" };

  const norm = normalizeText(original);
  // Amounts in words ("paanch sau rupaye") are read as digits before matching.
  const plainView = codeWords(canonAmounts(numberWords(norm)));
  const clean = opts.deobfuscate === false ? plainView : codeWords(canonAmounts(numberWords(deobfuscate(norm))));
  const intent = intentAnalyze(clean);
  const { hits, negated } = matchTextRules(clean, rules, intent.isProtected);
  // Words that only match after undoing disguises → the disguise is itself a warning.
  let disguised = [];
  if (clean !== plainView) {
    const plain = matchTextRules(plainView, rules).hits;
    disguised = [...hits.keys()].filter((id) => !plain.has(id));
  }
  const urls = extractUrls(original).map((u) => analyzeUrl(u, directory));
  const claims = findLenderClaims(original, norm, directory, opts.claim);
  const dir = checkDirectory(claims, urls, directory);

  const weights = {};
  for (const r of rules.text_rules) weights[r.id] = r.weight;
  for (const r of rules.url_rules) weights[r.id] = r.weight;

  const evidence = new Map();
  for (const [id, h] of hits) evidence.set(id, { id, kind: "text", span: h.span, weight: weights[id], disguised: disguised.includes(id) });
  // Clause-level intent: action × object × recipient, read with its stance.
  for (const [id, span] of intent.requests) {
    if (!evidence.has(id) && weights[id] != null) evidence.set(id, { id, kind: "text", span, weight: weights[id], via: "intent" });
  }
  // Answers to follow-up questions ("Was money asked before the loan?" → yes).
  // The user's own yes/no is evidence, never a guess by the engine.
  for (const id of opts.answers || []) {
    if (weights[id] != null && !evidence.has(id)) evidence.set(id, { id, kind: "answer", span: "", weight: weights[id] });
  }
  if (disguised.length) {
    evidence.set("OBFUSCATED", { id: "OBFUSCATED", kind: "text", span: disguised.map((id) => hits.get(id).span).join(", "), weight: 2 });
  }
  for (const u of urls) for (const f of u.flags) {
    if (!evidence.has(f)) evidence.set(f, { id: f, kind: "url", span: u.registrable || u.raw, weight: weights[f] ?? 1 });
  }
  if (dir.items.some((i) => i.status === "MISMATCH") && !evidence.has("DOMAIN_MISMATCH")) {
    const it = dir.items.find((i) => i.status === "MISMATCH");
    evidence.set("DOMAIN_MISMATCH", { id: "DOMAIN_MISMATCH", kind: "directory", span: `${it.claim} → ${it.actual.join(", ")}`, weight: weights.DOMAIN_MISMATCH });
  }

  // Score with correlated-group caps.
  let score = 0;
  const counted = new Set();
  for (const group of CORRELATED) {
    const present = group.filter((g) => evidence.has(g));
    if (present.length) {
      score += Math.max(...present.map((g) => evidence.get(g).weight));
      present.forEach((g) => counted.add(g));
    }
  }
  for (const [id, e] of evidence) if (!counted.has(id)) score += e.weight;
  const ruleScore = score;

  // Optional bounded ML assist (0..2), never subtracts, never overrides hard stops.
  let ml = null;
  if (model && opts.useModel !== false) {
    const p = model.predict(norm);
    const bonus = p >= 0.85 ? 2 : p >= 0.65 ? 1 : 0;
    ml = { p, bonus };
    score += bonus;
  }

  const hardStops = [...evidence.keys()].filter((id) => rules.scoring.hard_stop.includes(id));
  const loanContext = LOAN_CONTEXT.some((w) => buildKeywordRe(w).test(clean)) || claims.length > 0 || urls.length > 0;

  let verdict;
  const th = rules.thresholds;
  if (hardStops.length || score >= th.high_risk_min) verdict = "HIGH";
  else if (score >= th.review_min) verdict = "CAUTION";
  else if (!loanContext && evidence.size === 0) verdict = "OUT_OF_SCOPE";
  else verdict = "FEW_SIGNS";
  // Named-but-unknown lender, or name/link mismatch → never below caution.
  if (verdict === "FEW_SIGNS" && (dir.status === "NOT_FOUND" || dir.status === "MISMATCH")) verdict = "CAUTION";
  // Safety net: no rule fired but the classifier finds the wording close to
  // scam-style training examples → "needs checking". ML alone never makes HIGH.
  if (verdict === "FEW_SIGNS" && evidence.size === 0 && negated.size === 0 && !intent.protectedRanges.length && !SAFETY_ADVICE.test(clean) && ml && ml.p >= ML_NET) {
    verdict = "CAUTION";
    evidence.set("ML_PATTERN", { id: "ML_PATTERN", kind: "model", span: `p=${ml.p.toFixed(2)}`, weight: 0 });
  }
  // A loan message whose link destination is hidden (shortener) cannot be checked locally.
  if (verdict === "FEW_SIGNS" && loanContext && urls.some((u) => u.flags.includes("SHORTENER"))) verdict = "CAUTION";

  // Not enough information: a loan message that asks you to finish some step
  // ("approved — complete verification") with no warning sign AND no verified
  // lender is not reassuring. Show "need more information" instead of a calm
  // result, until the user answers the follow-up questions.
  const dirOk = ["MATCH_NAME_AND_HOST", "MATCH_NAME_ONLY"].includes(dir.status);
  if (verdict === "FEW_SIGNS" && loanContext && evidence.size === 0 && negated.size === 0 && !dirOk &&
      !clarified(opts) && PENDING_STEP.test(clean)) verdict = "NEED_INFO";

  const reasons = [...evidence.values()].sort((a, b) =>
    (hardStops.includes(b.id) - hardStops.includes(a.id)) || (b.weight - a.weight));
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    verdict, score, ruleScore, ml, hardStops, reasons, urls, directory: dir, claims,
    safeAdvice: [...negated.entries()].map(([id, span]) => ({ id, span })),
    loanContext, ms: t1 - t0,
    // The words read as a warning / refusal, yet a dangerous link is inside:
    // the UI says both ("looks like a safety reminder, but do not open this link").
    safetyMessageWithDangerousLink: intent.protectiveOnly && urls.some((u) => u.flags.some((f) => ["APK_URL", "IP_HOST", "USERINFO", "CONFUSABLE", "BRAND_SUBDOMAIN"].includes(f))),
  };
}

// ------------------------------------------------------------- CSV helper
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

// The browser compiles each pattern the first time (and again the second time) it is
// used, which made the very first check take ~0.5 s. The app calls this once while
// idle after loading, on built-in synthetic text, so the user's first check is quick.
const WARM_TEXTS = [
  "Loan approved! Pay Rs 999 fee first to my UPI, then share the OTP. Install AnyDesk: https://a.example/app.apk",
  "लोन के लिए ओटीपी और ₹500 शुल्क पहले भेजें। Aadhaar WhatsApp pe bhejo warna photos viral kar denge.",
  "Hi", "BlueLoom: EMI of Rs 2,000 received. Never share your OTP. Scammers say 'pay a fee first'.",
  "Loan ₹20,000, fee ₹1,500 katega, haath mein ₹18,500. 30 din baad ₹21,000 lautane hain.",
];
export function warmUp(ctx) {
  for (let i = 0; i < 2; i++) for (const t of WARM_TEXTS) analyze(t, ctx, { useModel: true });
}
