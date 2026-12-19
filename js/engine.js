import { numberWords } from "./numwords.js";
// KarzNazar detection engine — runs entirely on-device.
// Pure functions, no DOM, no network. Shared by the browser app and Node tests.
// Safety contract: this module never fetches, resolves, expands or opens any URL.
// URLs are parsed as inert strings only.

export const LIMITS = { maxChars: 4000, maxUrls: 10 };

const LETTER = "\\p{L}\\p{M}\\p{N}";
const DEMO_PREFIX = /^\s*(demo|डेमो)\s*[:：-]\s*/iu;

// ---------------------------------------------------------------- normalize
export function normalizeText(text) {
  return String(text || "")
    .normalize("NFC")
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
    .replace(/(?<![\p{L}\p{N}])[a-z]([ .\-_*·•|])[a-z](?:\1[a-z])+(?![\p{L}\p{N}])/gu, (m) => resplit(m.replace(/[ .\-_*·•|]/g, "")))
    // same trick in Devanagari for ओटीपी / पिन
    .replace(/ओ[\s.\-]*टी[\s.\-]*पी/g, "ओटीपी").replace(/पि[\s.\-]+न/g, "पिन");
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
const CODE_RECEIVED = /\b(?:number|code|digits)\s+(?:that\s+|which\s+)?(?:you\s+)?(?:receive|received|get|got)\b(?:\s+(?:by|on|via|in)\s+(?:sms|text|phone|mobile))?/gu;
export function codeWords(s) {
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
  { id: "ADVANCE_FEE", re: /\b(pay|deposit|transfer|send)\b(?:\W+[\p{L}\p{N}]+){0,4}?\W+before\b(?:\W+[\p{L}]+){0,3}?\W+(loan|disbursal|disbursement|release|released|approval|credit|credited)\b/u },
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
const POST_NEG = /^(?:[^\p{L}\p{M}\p{N}]+[\p{L}\p{M}\p{N}]+){0,3}?[^\p{L}\p{M}\p{N}]+(mat|nahi|nahin|na|मत|न|नहीं)\s+(padega|padegi|padta|padti|padenge|hoga|hogi|honge|पड़ेगा|पड़ेगी|पड़ता|पड़ती|होगा|होगी|होंगे|karni|karne|karni hogi|bharni|bharna|bhejne|deni|dene|jama|li|lete|leti|liya|lagti|lagta|chahiye|lagta|hota|dena|do|dijiye|dein|bhejna|bhejo|bhejiye|karna|karo|karein|batana|batao|batayein|share|daalna|daalo|install|दें|दीजिए|देना|देनी|भेजें|भेजना|भेजने|बताएं|बताना|करें|करना|करनी|करने|डालें|जमा)(?![\p{L}])/u;
const REFUSE_ADVICE_WHO = /\b(koi bhi|agar koi|if anyone|if someone|anyone who|whoever|jo bhi)\b|कोई भी|अगर कोई/u;
const REFUSE_ADVICE_DO = /\b(mana kar|mana karo|mana karein|refuse|reject|ignore|report|block|shikayat|hang up|phone kaat)\w*|मना कर|शिकायत|रिपोर्ट करें|ब्लॉक करें/u;
// "OTP batana zaroori nahi hai", "OTP bhejne ki koi zaroorat nahi", "ओटीपी
// बताना ज़रूरी नहीं है", "not required" — a statement that it is NOT needed.
const NOT_NEEDED_AFTER = /^(?:[^\p{L}\p{M}\p{N}.,;!?।]+[\p{L}\p{M}\p{N}]+){0,3}?[^\p{L}\p{M}\p{N}.,;!?।]+(?:ki\s+|की\s+)?(?:koi\s+|कोई\s+)?(?:bhi\s+|भी\s+)?(zaroori|zaruri|jaruri|zarori|zaroorat|zarurat|jarurat|jaroorat|required|needed|necessary|ज़रूरी|जरूरी|ज़रूरत|जरूरत|आवश्यक|आवश्यकता)\s+(?:hi\s+|ही\s+)?(nahi|nahin|not|नहीं)/u;
const NOT_NEEDED_BEFORE = /\b(no need to|not required to|not need to|don't need to|do not need to|need not|never need to|never required to)\b[^.!?।]*$/u;
function isNegated(text, matchIndex, matchText) {
  const before = text.slice(clauseStart(text, matchIndex), matchIndex);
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
  const end = after.search(/[.;!?।\n]|(?<=\b(?:nahi|nahin|kiya|kiye|kari|kara|bhari|bhara|bhare|diya|di|kare|karoge|bharoge|doge|hua|hui|gaya|gayi|de)\s+)to\b|\bwarna\b|(?<![\p{L}])तो(?![\p{L}])/u);
  return POST_NEG.test(end < 0 ? after : after.slice(0, end));
}

export function matchTextRules(norm, rules) {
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
      if (isNegated(norm, m.index, m[0])) {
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
    if (!KNOWN_TLDS.has(m[1].toLowerCase())) continue;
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
    return { raw: item.raw, host: null, registrable: null, flags: ["MALFORMED"], scheme, defanged };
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
  if (path.toLowerCase().endsWith(".apk")) flags.push("APK_URL");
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
  const enRe = /\b([A-Z][\p{L}]+(?:\s[A-Z][\p{L}]+)?)\s+(?:Loans?|Lending|Credit|Finance|Finserv|Capital)\b/gu;
  let m;
  while ((m = enRe.exec(text)) !== null) {
    const words = m[1].split(" ").filter((w) => !GENERIC_EN.has(w.toLowerCase()));
    if (words.length) add(words.join(" "), "text");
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
      if (!u.official) items.push({ claim: u.registrable, status: "NOT_FOUND", fromLink: true });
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
const SAFETY_ADVICE = /\b(never|kabhi nahi|kabhi bhi nahi|do not|don't|mat)\b[^.!?।]{0,30}?\b(ask|asks|maang|maangte|maangta|share|send|bhej|batao|batana)|कभी\s+(?:भी\s+)?(?:\S+\s+){0,3}?नहीं\s+(?:मांग|माँग)/u;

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
  const plainView = codeWords(numberWords(norm));
  const clean = opts.deobfuscate === false ? plainView : codeWords(numberWords(deobfuscate(norm)));
  const { hits, negated } = matchTextRules(clean, rules);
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
  if (verdict === "FEW_SIGNS" && evidence.size === 0 && negated.size === 0 && !SAFETY_ADVICE.test(clean) && ml && ml.p >= ML_NET) {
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
