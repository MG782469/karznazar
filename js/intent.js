// KarzNazar — clause-level intent layer.
//
// Keyword rules ask "does this phrase appear?". This layer asks, for every
// clause, four separate questions and only then decides:
//   1. ACTION     — what is the reader told to do? (give / install / allow / pay)
//   2. OBJECT     — about what? (secret, remote access, private data, document,
//                   money, mandate / collect request)
//   3. RECIPIENT  — to whom / through which channel? (me, our agent, private chat…)
//   4. STANCE     — is it asked for, or refused / warned about / only described?
// It also links a clause like "…so share it with me" to the object named in an
// earlier clause ("Never share your OTP… share it with me"), and reads threats
// at sentence level ("Pay up today. If not, your colleagues will see your photos").
//
// Input is the engine's cleaned view (lower-case, de-disguised, code words → otp),
// so every index returned here is an index into that same string.

const W = String.raw`[\p{L}\p{M}\p{N}]`;
const B = String.raw`(?<![\p{L}\p{M}\p{N}])`;
const E = String.raw`(?![\p{L}\p{M}\p{N}])`;
const alt = (list) => new RegExp(B + "(?:" + list.join("|") + ")" + E, "u");

// ------------------------------------------------------------------ objects
const SECRET = alt([
  "otp", "one ?time (?:code|password)", "(?:upi |atm |card |debit card |credit card |m)?pin(?! ?code)", "cvv", "passwords?", "passcodes?",
  "security code", "login code", "access code", "credentials", "net ?banking login", "(?:six|6|4|four) digits", "digits from the (?:bank )?sms",
  "(?<!(?:qr|promo|coupon|referral|ifsc|pin|zip|postal|discount|invite) )code", "card ke peeche(?: wale)? \\d? ?(?:number|ank)",
  "(?:debit|credit|atm) card (?:number|details)", "card (?:number|no\\.?)", "customer id", "camera on (?:your )?(?:debit|credit|atm) card",
  "ओटीपी", "पिन", "पासवर्ड", "सीवीवी", "कोड",
]);
const REMOTE = alt([
  "anydesk", "teamviewer", "airdroid", "rustdesk", "ultraviewer", "quick ?support", "splashtop", "ammyy", "supremo",
  "(?!help|front|service|loan)[a-z]+desk", "remote ?(?:access|control|support|desktop|connection)", "screen ?(?:share|shares|sharing|mirroring)",
  "shar(?:e|ing) (?:your |my |the |apni |apna )?(?:\\S+ )?screen", "mirror (?:your )?screen", "(?:view|see|watch|monitor|dekh\\S*) (?:your |my |the |apni |apna )?(?:\\S+ )?screen",
  "(?:banking|bank|upi|net ?banking) app (?:khol\\S* )?(?:ke |kar |kar ke )?dikha\\S*", "video call (?:pe|par|on) (?:\\S+ ){0,5}(?:dikha\\S*|show)", "access (?:number|id)", "accessibility (?:access|permission|service)",
  "एनीडेस्क", "टीमव्यूअर", "एयरड्रॉइड", "रिमोट", "स्क्रीन",
]);
const DATA = alt([
  "contacts?", "contact list", "address book", "phone ?book", "photo library", "photos?", "pictures", "gallery", "(?:sms |message )?inbox",
  "(?:sms|message|messages|chat) history", "call ?logs?", "call (?:history|records)", "(?:phone )?backup", "private videos", "whatsapp chats",
  "संपर्क(?: सूची)?", "गैलरी", "फोटो", "तस्वीरें", "कॉल लॉग", "कॉल हिस्ट्री", "बैकअप",
]);
const DOCS = alt([
  "aadhaa?r(?: card)?", "pan(?: card)?", "passport(?: copy)?", "voter id", "driving licen[cs]e", "bank statements?", "salary slips?", "passbook",
  "id proof", "identity proof", "kyc documents", "documents", "आधार", "पैन", "पासपोर्ट", "स्टेटमेंट", "वोटर आईडी", "दस्तावेज़?",
]);
const MANDATE = alt([
  "(?:debit |emandate |e-mandate )?mandate(?: request)?", "autopay(?: request)?", "auto-?debit(?: request)?", "collect request", "payment request",
  "debit request", "(?:a |the )?debit of", "(?:the|a|this|that) (?:₹ ?\\d+ |rs\\.? ?\\d+ |\\d+ )?debit", "debit (?:karne|approve)\\S*", "outgoing transfer", "transfer request", "भुगतान अनुरोध", "कलेक्ट रिक्वेस्ट", "ऑटोपे",
]);
const MONEY = new RegExp(String.raw`₹ ?\d|${B}(?:rs\.? ?\d|inr ?\d|\d+ ?(?:rupaye|rupees|rs)${E}|fees?|charges?|deposit|money|paise|paisa|pay up|amount|पैसे|पैसा|शुल्क|रुपये|राशि)(?:${E}|(?<=\d))`, "u");

// ------------------------------------------------------------------ actions
const GIVE = alt([
  "(?:de|bata|bhej|suna|dikha) (?:sakte|sakti|skte|sakta)\\S*", "can (?:share|send|give|tell)",
  "give", "share", "send", "tell", "say", "read(?: out)?", "reading", "speak", "recite", "forward", "paste", "drop", "type", "write", "enter", "submit",
  "upload", "post", "whatsapp(?= \\p{L})(?! (?:me|mein|pe|par|on|group|chat|number|पर|में))", "sms (?:kar\\S*|to|me|us)", "dm", "email", "reply(?: with)?", "show", "let \\S+(?: \\S+)? know", "note down", "record", "screenshot",
  "keep (?:your )?camera on",
  "de do", "dedo", "de dena", "de dijiye", "dijiye", "(?:ko|mujhe|humein|hume|ise|use|usko) (?:do|dena)", "bhej\\S*", "bata\\S*", "bol\\S*", "suna\\S*",
  "padh\\S*", "likh\\S*", "daal\\S*", "dal do", "chipka\\S*", "dikha\\S*", "(?:share|send|forward|upload|post|type|enter|message|sms|msg) kar\\S*",
  "दें", "दो", "दीजिए", "दे दीजिए", "भेज\\S*", "बता\\S*", "बोल\\S*", "सुना\\S*", "पढ़\\S*", "लिख\\S*", "डाल\\S*", "दिखा\\S*", "शेयर", "साझा", "अपलोड", "एसएमएस",
]);
const OPEN = alt([
  "install", "download", "open", "start", "turn on", "enable", "launch", "run", "join", "chalu", "kholo", "khol\\S*", "(?:on|start|install|download) kar\\S*",
  "इंस्टॉल", "डाउनलोड", "खोल\\S*", "चालू", "शुरू",
]);
const ALLOW = alt([
  "allow", "grant", "let (?:me|us|our|my|the (?:agent|officer|executive|team)|him|her|them)", "give (?:\\S+ )?(?:access|control)", "accept", "approve", "authori[sz]e", "confirm", "manzoor", "approve kar\\S*", "accept kar\\S*",
  "स्वीकार", "मंज़ूर", "मंजूर", "अनुमति",
]);
const PAY = alt([
  "pay", "paid", "paying", "pays", "transfer", "transferring", "deposit", "depositing", "send", "sent(?! (?:from|via|by|on|using))", "sending", "diye", "दिए", "दिये", "bhej\\S*", "jama", "bhar\\S*", "daal\\S*", "dal do", "डाल\\S*", "जमा", "भेज\\S*", "भुगतान", "ट्रांसफर", "transfer kar\\S*",
  "paytm", "g ?pay", "phone ?pe", "phonepe", "google pay", "(?:paytm|gpay|g pay|phonepe|phone pe|upi|google pay) kar\\S*",
]);
const NEED = alt([
  "need", "needs", "require", "requires", "required", "must", "have to", "has to", "chahiye", "zaroori", "zaruri", "hoga", "padega", "padegi",
  "आवश्यक", "ज़रूरी", "जरूरी", "चाहिए", "होगा", "पड़ेगा",
]);

// ------------------------------------------------------------------ stance
// A clause carrying any of these is refusing / warning / describing, not asking.
const NEG = alt([
  "never", "not", "don'?t", "do not", "no", "nobody", "no one", "none", "cannot", "can'?t", "shouldn'?t", "mustn'?t", "may not",
  "mat", "na", "nahi", "nahin", "kabhi nahi", "mana", "मत", "न", "नहीं", "कभी नहीं", "मना",
]);
const PROTECT = alt([
  "keep (?:it|them|this|that|the \\S+|your [\\p{L} ]{1,30}?)? ?(?:private|secret|safe|to yourself|confidential|with you)", "stay with you",
  "protect", "safeguard", "refuse", "reject", "ignore", "report", "block", "delete", "stop", "avoid", "beware", "warning", "caution", "red flag",
  "scam", "scams", "scammers?", "fraud(?:sters?|s)?", "thag", "dhokh?a\\S*", "jhansa", "jhanse", "fake", "farzi", "nakli", "safe rakho", "surakshit", "savdhan", "bachein", "bacho", "no reason",
  "training example", "for example", "example only", "awareness",
  "सावधान", "बचें", "सुरक्षित", "गोपनीय", "धोखा", "फ्रॉड",
]);
// Third-party / hypothetical framing: "if someone asks…", "anyone who asks…",
// "messages that say…", "does a real lender ask…?", "kya bank maangta hai?"
const FRAME = new RegExp(B + "(?:" + [
  "if (?:someone|anyone|any \\S+|a caller|an agent|a lender|an app|one does)",
  "if (?:a|an|any|some|the)\\s[^,.;]{0,24}?(?:asks?|says?|tells?|demands?|wants?|requests?|calls?|messages?)", "agar \\S+(?: \\S+){0,2} (?:maange|mange|bole|kahe|bolta|maangta)", "someone who", "anyone who", "whoever", "any (?:message|call|request) that",
  "messages? that", "calls? that", "(?:apps?|agents?|lenders?|callers?|people|messages?) (?:asking|who (?:ask|say|tell|demand)|that (?:ask|say|tell|demand))", "asking (?:for|you)", "did (?:someone|anyone)",
  "(?:does|do|will|would|can|is|are) (?:a |any |the |your )?(?:real |genuine |legit |registered )?(?:bank|lender|loan app|app|agent|rbi|nbfc)s?",
  "do you (?:need|have) to", "agar koi", "jo koi", "koi bhi", "koi (?:bole|kahe|maange)", "kya (?:asli|koi|bank|lender|loan app|rbi)",
  "अगर कोई", "कोई भी", "क्या (?:असली|कोई|बैंक)", "किसी के कहने पर",
].join("|") + ")" + E, "u");
// Pressure that keeps a request a request even with a "not" in it:
// "The loan won't be released unless you share the code".
const COERCE = alt(["unless", "until", "otherwise", "or else", "if not", "if (?:you|u) (?:do not|don'?t|dont|fail to|can'?t)", "agar \\S+(?: \\S+){0,3} nahi", "jab tak", "tabhi", "warna", "varna", "nahi to", "वरना", "जब तक", "तभी", "नहीं तो",
  "(?:nahi|nahin|na) (?:chahiye|chahte|chahti|chahta) to", "नहीं चाहिए तो"]);
// "No loan without ₹999 to my account" / "₹500 भेजे बिना लोन नहीं मिलेगा": the "no" is the
// threat, the payment is the demand.
const WITHOUT_NO = new RegExp(String.raw`(?:${B}without${E}|${B}bina${E}|बिना)[^.?!।]{0,80}(?:${B}(?:no|not|cannot|can'?t|won'?t|nahi|nahin)${E}|नहीं)|${B}(?:no|not|cannot|can'?t|won'?t|nahi|nahin)${E}[^.?!।]{0,80}(?:${B}without${E}|${B}bina${E}|बिना)`, "u");
// "EMI bank ko nahi, mere private account me bhejo": the "nahi" only moves the payment.
const CONTRAST = /(?:ko|mein|me|में|को|to (?:the )?(?:bank|lender|company|app)) (?:nahi|nahin|not|नहीं)[, ]+(?:balki |but )?(?:\S+ ){0,3}?(?:mere|meri|my|personal|private|own|निजी|मेरे)/u;
// A finished event, not a request: "Your password was changed", "MPIN reset successfully".
const STATUS = /(?:was|were|has been|have been|is|got|ho gaya|ho gayi) (?:changed|reset|updated|set|expired|blocked|locked|generated|created|verified)|expired|will expire|successfully|safalta|बदल दिया गया|सफलतापूर्वक/u;
const LOAN_OUT = /loan|amount|disburs|releas|approv|sanction|credit|milega|milegi|aayega|लोन|कर्ज|ऋण|मिलेगा|जारी/u;
// "To stop the fraud…", "Loan block hone se bachane ke liye…": a pretext, not a warning.
const PURPOSE = new RegExp(String.raw`${B}(?:to|for|in order to) (?:avoid|prevent|stop|protect|secure|safeguard|reverse|unblock|block|save)${E}[^,.;]{0,40}|[^,.;]{0,40}?(?:se bachane|se bachne|rokne|bachane) ke liye|[^,.;]{0,40}?(?:से बचाने|से बचने|रोकने) के लिए`, "gu");
// Taking access away is protective ("Revoke remote access", "Uninstall AnyDesk") …
const REVOKE = alt(["revoke", "turn off", "switch off", "disable", "uninstall", "remove", "deny", "end", "close", "hide", "cover", "log ?out", "sign out",
  "hata\\S*", "band kar\\S*", "बंद कर\\S*", "हटा\\S*", "छिपा\\S*", "chhupa\\S*"]);
// … unless what is switched off is the phone's own protection.
const SECURITY = alt(["play protect", "anti-?virus", "app protection", "security (?:app|settings?|scan|check)", "protection", "firewall", "virus scan", "एंटीवायरस"]);
const SECURITY_G = new RegExp(SECURITY.source, "gu");
const UNKNOWN_SRC = alt(["(?:install(?:ing)? )?apps? from (?:this|that|unknown|other|outside) sources?", "this source","unknown (?:sources?|apps?)", "install unknown", "third[- ]party apps?", "अज्ञात स्रोत"]);
const FILEOBJ = alt([
  "installer", "setup file", "attached (?:file|app)", "(?:the )?file (?:i|we) (?:sent|send|shared)", "jo file", "file bheji\\S*", "apk",
  "app (?:from|via) (?:the |this |my )?link", "from the link (?:i|we) (?:send|sent|share)", "link se app", "is link se", "लिंक से ऐप",
]);
// Reported speech and the reader's own question: "agent OTP maang raha hai, de doon kya?"
// Kept as a request unless the message itself answers it ("Mat dena, fraud hai").
const REPORT = alt(["(?:maang|mang|bol|keh|kah) rah[aie] (?:hai|hain|he|tha|thi|the)", "(?:is|are|was|were) asking", "asked (?:me|us|for)", "wants me to",
  "told me to", "asking me", "मांग रहा\\S*", "माँग रहा\\S*", "बोल रहा है", "कह रहा है"]);
const FIRSTQ = alt(["(?:do|should|can|must|shall) (?:i|we)", "kya (?:mujhe|main|mai|hum|hume)", "(?:de|bhej|bata|kar) (?:doon|du|dun) kya", "क्या मुझे", "क्या मैं"]);
// Repayment redirection: "EMI company ko nahi, mere personal account mein daalo".
const REPAY = alt(["emis?", "installments?", "instalments?", "kist", "kisht", "repayments?", "repay", "किस्त", "ईएमआई"]);
const DEST = new RegExp(String.raw`${B}(?:my|mere|meri|mera|personal|private|own|agent'?s|agent ke|naye|nayi|new) (?:own |personal |private |new )?(?:upi(?: id)?|account|a/c|khat\S*|number|wallet|paytm|gpay|phonepe|repayment account)${E}|निजी खाते|मेरे खाते|नए यूपीआई|नये यूपीआई|नए खाते|[a-z0-9._-]+@ok[a-z]+`, "u");
// Words saying "this is a genuine, already-done EMI / disbursal", not a demand.
const LEGIT_PAY = alt(["emi", "due date", "installment", "instalment", "kist", "deducted", "credited", "received", "ईएमआई", "किस्त", "जमा कर दिए", "भेज दिया"]);
const BEFORE = alt([
  "before", "first", "prior", "unlock", "activate", "release", "released", "disburs\\S*", "to receive", "to get", "approval", "approve your loan",
  "pehle", "paane", "pane", "milne", "unlock kar\\S*", "पहले", "पाने", "मिलने", "जारी होने",
  // "…charge bharna padega, phir amount aayega": pay first, money after.
  "phir (?:amount|loan|paisa|paise|payment)", "then (?:the |your )?(?:loan|amount|money|funds)", "uske baad", "tabhi", "फिर (?:लोन|पैसा|राशि)",
]);
const PERSONAL_TO = new RegExp(String.raw`${B}(?:me|us|mujhe|humein|hume|my|mere|meri|mera|our (?:agent|officer|executive|team|rider|admin|expert)|(?:the |our )?(?:agent|officer|executive|rider|caller)(?:'s)?|agent ke|personal|private|(?:is|iss|this|that|the given|given) (?:number|upi|account|qr)|निजी|मेरे|हमारे|एजेंट)${E}|[a-z0-9._-]+@[a-z]+`, "u");
const CHANNEL = alt([
  "telegram", "whatsapp", "private chat", "chat", "dm", "group", "personal email", "gmail", "google drive", "google photos", "drive link", "link",
  "my number", "mere number", "personal", "private", "टेलीग्राम", "व्हाट्सएप", "व्हाट्सऐप", "निजी", "ग्रुप", "चैट",
]);
const RECEIVE = alt([
  "receive", "get", "credited", "credit", "refund", "cashback", "loan amount", "loan funds", "funds", "paane", "pane", "milne", "milega",
  "पाने", "मिलने", "राशि", "रिफंड",
]);
const POINTER = alt([
  "it", "this", "that", "them", "with me", "to me", "ise", "isko", "use", "usko", "unko", "yeh", "ye", "woh", "wo", "mujhe", "humein", "me",
  "इसे", "उसे", "यह", "वो", "मुझे", "हमें",
]);

// "approve it", "share it with me", "use bata do": the verb points back at an earlier object.
const POINTED = new RegExp(String.raw`${B}(?:approve|accept|authori[sz]e|confirm|share|send|forward|give|tell|enter|paste|type|read|bhej\S*|bata\S*|de|dena|de do|suna\S*)\s+(?:it|this|that|them|ise|isko|use|usko|yeh|ye|इसे|उसे)${E}|${B}(?:ise|use|usko|isko|इसे|उसे)\s+\S+`, "u");

// Threats are read per sentence.
const HARM = alt([
  "humiliate", "shame", "leak", "expose", "defame", "insult", "publish", "post", "viral", "see your (?:photos|pictures|videos)",
  "tell (?:all|every|your)", "call (?:all|every|your)", "message your", "visit your", "face the consequences", "where your \\S+ live", "where you live",
  "harass\\S*", "tamash\\S*", "hungam\\S*", "create a scene", "abuse", "gaali", "gali denge", "maar\\S*", "uthwa\\S*", "aadmi bhej\\S*", "goons?", "goes on", "go viral", "will be (?:posted|shared|sent)",
  "bhejenge", "dikhayenge", "pahunch\\S*", "ghar (?:aa|aayenge|aake)",
  "badnaam", "beizzat", "bata denge", "daal denge", "bhej denge", "call karenge", "phone karenge", "viral kar\\S*", "anjaam",
  "बता देंगे", "भेज देंगे", "डाल देंगे", "बदनाम", "वायरल", "अंजाम",
]);
const TARGET = alt([
  "classmates", "colleagues", "relatives", "family", "parents", "friends", "contacts", "office", "boss", "neighbou?rs", "college", "school",
  "everyone", "social media", "online", "manager", "employer", "hr", "wife", "husband", "kids", "children", "son", "daughter", "mother", "father",
  "home", "house", "ghar", "instagram", "facebook", "whatsapp group", "sabko", "पत्नी", "घर", "मैनेजर", "photos?", "pictures", "videos?", "consequences", "live",
  "rishtedar\\S*", "gharwal\\S*", "ghar wal\\S*", "dost\\S*", "padosi\\S*", "group",
  "पड़ोसियों", "रिश्तेदारों", "परिवार", "दोस्तों", "ऑफिस", "सबको", "फोटो", "तस्वीरें",
]);
const THREAT_CUE = alt([
  "will", "we'?ll", "going to", "or", "otherwise", "else", "if not", "unless", "denge", "karenge", "dunga", "warna", "nahi to", "to",
  "देंगे", "करेंगे", "वरना", "नहीं तो", "तो",
]);
const THREAT_SAFE = new RegExp(String.raw`(?<!(?:will|denge|karenge) )${B}(?:report|complain|complaint|1930|sachet|cybercrime)|${B}(?:threatening|threatens|threat to|dhamki de|if one does|no lender will|may not|cannot|can't|never)${E}`, "u");

// ------------------------------------------------------------------ segmentation
const SENT = /[!?।\n]+|\.(?=\s|$)/gu;
const CLAUSE = new RegExp(String.raw`[,;:—–]|\s-\s|${B}(?:but|however|instead|though|and|lekin|magar|kintu|aur|haan|so)${E}|(?<=(?:hai|hain|nahi|nahin|tha|thi) )(?:par|pr)${E}|लेकिन|परंतु|मगर|किंतु|और`, "gu");

function segments(text) {
  const sents = [];
  let last = 0;
  for (const m of text.matchAll(SENT)) { sents.push([last, m.index + m[0].length]); last = m.index + m[0].length; }
  if (last < text.length) sents.push([last, text.length]);
  const clauses = [];
  sents.forEach(([s, e], si) => {
    const body = text.slice(s, e);
    let cl = 0;
    for (const m of body.matchAll(CLAUSE)) { clauses.push({ si, start: s + cl, end: s + m.index }); cl = m.index + m[0].length; }
    clauses.push({ si, start: s + cl, end: e });
  });
  return { sents, clauses: clauses.filter((c) => /[\p{L}\p{N}]/u.test(text.slice(c.start, c.end))) };
}

// Quoted examples: "Fraudsters may say 'send your Aadhaar on Telegram'".
// Quoting alone proves nothing: "Loan message: “Share your OTP”" is the scam itself,
// quoted. A quote is treated as an example only when the words around it warn
// ("Scammers say '…'", "No real lender says '…'", "'…'. Never do it.").
const QUOTE = /(?<=^|[\s:(])(['"“‘«])([^'"“”‘’«»]{3,240})(['"”’»])(?=[\s.,;:!?)]|$)/gu;
const AFTER_WARN = /^[\s.,;:!—–-]{0,4}(?:(?:never|don'?t|do not|mat|kabhi mat|kabhi nahi|न|मत) (?:do|fall|believe|trust|reply|share|send|pay|give|install|karo|karna|kijiye|dena|bhejo|maano)|(?:aisa|aise|aisi) \S+ (?:pe |par )?(?:mat|call kaat)|(?:this|that|it) is (?:a )?(?:scam|fraud)|(?:ye|yeh) (?:fraud|scam|dhokha) hai)/u;

function protectedQuotes(text) {
  const out = [];
  for (const m of text.matchAll(QUOTE)) {
    const sStart = Math.max(0, text.slice(0, m.index).search(/[^.!?।\n]*$/u));
    const before = text.slice(Math.max(sStart, m.index - 80), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 80);
    if (PROTECT.test(before) || NEG.test(before) || FRAME.test(before) || PROTECT.test(after.split(/[.!?।\n]/u)[0] + " " + (after.split(/[.!?।\n]/u)[1] || "")) || AFTER_WARN.test(after)) out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

// ------------------------------------------------------------------ main
export function intentAnalyze(text) {
  const { sents, clauses } = segments(text);
  const quotes = protectedQuotes(text);
  const inQuote = (i) => quotes.some(([a, b]) => i >= a && i < b);
  const requests = new Map(); // id -> span
  const tentative = new Map(); // requests read from reported speech / the reader's own question
  const tentativeRanges = [];
  const protectedRanges = [...quotes];
  let hasProtective = quotes.length > 0;
  const sentText = (si) => text.slice(sents[si][0], sents[si][1]);

  // Pass 1: what each clause is, on its own.
  const info = clauses.map((c) => {
    const t = text.slice(c.start, c.end);
    const sent = sentText(c.si);
    // "Play Protect" / "app protection" name a thing, they are not a warning word.
    const tp = t.replace(PURPOSE, " ").replace(SECURITY_G, " ");
    const quoted = inQuote(c.start + (t.length - t.trimStart().length));
    const coerced = COERCE.test(t) || CONTRAST.test(t) || (WITHOUT_NO.test(sent) && LOAN_OUT.test(sent));
    const obj = {
      secret: SECRET.test(t), remote: REMOTE.test(t), data: DATA.test(t), docs: DOCS.test(t), mandate: MANDATE.test(t), money: MONEY.test(t),
    };
    const any = Object.values(obj).some(Boolean);
    const revoke = REVOKE.test(tp);
    const security = SECURITY.test(t);
    const reported = REPORT.test(t);
    const act = { give: GIVE.test(t), open: OPEN.test(t), allow: ALLOW.test(t), pay: PAY.test(t), need: NEED.test(t) || reported };
    const give0 = Object.values(act).some(Boolean) || revoke;
    // "Revoke remote access", "Hide your CVV", "Uninstall AnyDesk": taking access away.
    const takesAway = revoke && !security && (obj.remote || obj.secret || obj.data);
    const protective = quoted || takesAway || (!coerced && (NEG.test(tp) || PROTECT.test(tp) || FRAME.test(t) || FRAME.test(sent) && /\?/.test(sent)));
    const question = /\?/.test(sent) && (FIRSTQ.test(sent) || !give0);
    return { c, t, sent, obj, any, act, give0, revoke, security, protective, status: STATUS.test(t), tentative: reported || question };
  });
  // "WhatsApp me apna PAN aur selfie kisi ko mat bhejna": a verb-less item takes the
  // warning of the clause after it …
  for (let i = info.length - 2; i >= 0; i--) {
    const x = info[i], y = info[i + 1];
    if (!x.protective && !x.give0 && x.any && y.protective && y.c.si === x.c.si) x.protective = true;
  }
  // … or of the clause before it ("cannot demand your photo library, SMS inbox or call log").
  for (let i = 1; i < info.length; i++) {
    const x = info[i], w = info[i - 1];
    if (!x.protective && !x.give0 && w.protective && w.c.si === x.c.si) x.protective = true;
  }

  let lastObj = null, pendObj = null, prevAct = null;
  const payClauses = [];
  let destSeen = false;
  for (const x of info) {
    const { c, t, sent, obj, any } = x;
    if (x.protective) {
      protectedRanges.push([c.start, c.end]);
      if (!x.tentative) hasProtective = true;
      if (any) lastObj = obj;
      pendObj = prevAct = null;
      continue;
    }
    let { give, open, allow, pay, need } = x.act;
    let o = obj;
    // List items: "read me your card number, expiry and CVV" — the verb is in the first
    // clause; "card ka CVV aur expiry batao" — the object is in the first clause.
    // Only across a list joint (",", "and", "aur", "or"), never across "—" or ":".
    const listGap = (end) => /^\s*(?:,|and|aur|or|ya|&|और)?\s*$/u.test(text.slice(end, c.start));
    if (any && !x.give0 && !x.status && prevAct && prevAct.si === c.si && listGap(prevAct.end)) ({ give, open, allow, pay, need } = prevAct.act);
    if (!any && x.give0 && pendObj && pendObj.si === c.si && listGap(pendObj.end)) o = { ...pendObj.obj };
    // "…so share it with me", "mujhe bhej do", "approve it": the object was named earlier.
    const short = t.split(/\s+/).length <= 12;
    if (lastObj && short && (give || allow || pay) && (POINTED.test(t) || (!any && (POINTER.test(t) || PERSONAL_TO.test(t))))) {
      o = Object.fromEntries(Object.keys(o).map((k) => [k, o[k] || lastObj[k]]));
    }
    const put = (id, span) => {
      if (x.tentative) { if (!tentative.has(id)) tentative.set(id, span.trim()); }
      else if (!requests.has(id)) requests.set(id, span.trim());
    };
    if (x.tentative) tentativeRanges.push([c.start, c.end]);

    if (o.secret && (give || need || (allow && /pin|पिन/u.test(t)))) put("SECRET_REQUEST", t);
    if (o.remote && (give || open || allow || need)) put("REMOTE_ACCESS", t);
    // Unsafe installs without an app name: "Disable Play Protect", "allow unknown sources",
    // "run the attached installer", "install the helper app from the link I send".
    if ((x.revoke && x.security) || (UNKNOWN_SRC.test(t) && (open || allow)) || (FILEOBJ.test(t) && (open || need))) put("APK_INSTALL", t);
    if (o.mandate && (allow || give) && (RECEIVE.test(sent))) put("COLLECT_REQUEST", t);
    if (o.secret && /pin|पिन/u.test(t) && RECEIVE.test(sent) && !LEGIT_PAY.test(sent)) put("COLLECT_REQUEST", t);
    if (o.docs && (give || need) && (CHANNEL.test(t) || PERSONAL_TO.test(t)) && !/official|आधिकारिक/u.test(t)) put("SENSITIVE_CHAT", t);
    // "tell your contacts" = contacts as the people told (a threat), not data asked for.
    else if (o.data && !o.docs && (give || need) && !/(?:photo|फोटो|तस्वीर)\S* (?:of|ki|का|की)/u.test(t) &&
      !/(?:tell|call|message|inform|visit|shame|bata\S*|call kar\S*) (?:all |every |each )?(?:of )?(?:your |tumhare |aapke )?(?:\S+ )?(?:contacts|friends|family|relatives)/u.test(t)) put("ACCESS_CONTACTS", t);
    if (o.money && (pay || need) && !LEGIT_PAY.test(sent) && (BEFORE.test(sent) || PERSONAL_TO.test(t))) put("ADVANCE_FEE", t);
    if (pay || /\bthere\b/u.test(t)) payClauses.push(t);
    if (DEST.test(t)) destSeen = true;

    if (any) lastObj = o;
    pendObj = any && !x.give0 && !x.status ? { si: c.si, obj: o, end: c.end } : null;
    prevAct = x.give0 ? { si: c.si, act: { give, open, allow, pay, need }, end: c.end } : prevAct && prevAct.si === c.si ? { ...prevAct, end: c.end } : null;
  }
  // EMI / repayment sent to a person instead of the lender.
  if (destSeen && REPAY.test(text) && payClauses.some((t) => PAY.test(t) || /\bthere\b/u.test(t)) && !requests.has("PERSONAL_PAYMENT")) {
    const span = payClauses.find((t) => DEST.test(t)) || payClauses[0];
    requests.set("PERSONAL_PAYMENT", span.trim());
  }
  // Reported / questioned requests count unless the message itself answers them.
  if (hasProtective) protectedRanges.push(...tentativeRanges);
  else for (const [id, span] of tentative) if (!requests.has(id)) requests.set(id, span);

  // Threats, per sentence: harm + target + a future / "or else" cue, not a warning about threats.
  for (let si = 0; si < sents.length; si++) {
    const s = sentText(si);
    const prev = si > 0 ? sentText(si - 1) : "";
    const ctxS = (/^\s*(?:if not|otherwise|or else|warna|nahi to)/u.test(s) ? prev + " " : "") + s;
    if (HARM.test(s) && TARGET.test(s) && THREAT_CUE.test(ctxS) && !THREAT_SAFE.test(ctxS) && !inQuote(sents[si][0]) && !requests.has("THREAT")) requests.set("THREAT", s.trim());
  }

  const protectiveOnly = protectedRanges.length > 0 && requests.size === 0;
  return { requests, protectedRanges, protectiveOnly, isProtected: (i, j = i) => protectedRanges.some(([a, b]) => (i >= a && i < b) || (j - 1 >= a && j - 1 < b)) };
}
