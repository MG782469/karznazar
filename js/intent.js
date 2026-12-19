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
  "(?:debit|credit|atm) card (?:number|details)", "camera on (?:your )?(?:debit|credit|atm) card",
  "ओटीपी", "पिन", "पासवर्ड", "सीवीवी", "कोड",
]);
const REMOTE = alt([
  "anydesk", "teamviewer", "airdroid", "rustdesk", "ultraviewer", "quick ?support", "splashtop", "ammyy", "supremo",
  "(?!help|front|service|loan)[a-z]+desk", "remote ?(?:access|control|support|desktop|connection)", "screen ?(?:share|shares|sharing|mirroring)",
  "shar(?:e|ing) (?:your |my |the |apni |apna )?screen", "mirror (?:your )?screen", "access (?:number|id)", "accessibility (?:access|permission|service)",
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
  "debit request", "outgoing transfer", "transfer request", "भुगतान अनुरोध", "कलेक्ट रिक्वेस्ट", "ऑटोपे",
]);
const MONEY = new RegExp(String.raw`₹ ?\d|${B}(?:rs\.? ?\d|inr ?\d|\d+ ?(?:rupaye|rupees|rs)${E}|fees?|charges?|deposit|money|paise|paisa|pay up|amount|पैसे|पैसा|शुल्क|रुपये|राशि)(?:${E}|(?<=\d))`, "u");

// ------------------------------------------------------------------ actions
const GIVE = alt([
  "(?:de|bata|bhej|suna|dikha) (?:sakte|sakti|skte|sakta)\\S*", "can (?:share|send|give|tell)",
  "give", "share", "send", "tell", "say", "read(?: out)?", "reading", "speak", "recite", "forward", "paste", "drop", "type", "write", "enter", "submit",
  "upload", "post", "whatsapp", "sms (?:kar\\S*|to|me|us)", "dm", "email", "reply(?: with)?", "show", "let \\S+(?: \\S+)? know", "note down", "record", "screenshot",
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
  "allow", "grant", "give (?:\\S+ )?(?:access|control)", "accept", "approve", "authori[sz]e", "confirm", "manzoor", "approve kar\\S*", "accept kar\\S*",
  "स्वीकार", "मंज़ूर", "मंजूर", "अनुमति",
]);
const PAY = alt([
  "pay", "paid", "transfer", "deposit", "send", "bhej\\S*", "jama", "bhar\\S*", "daal\\S*", "dal do", "डाल\\S*", "जमा", "भेज\\S*", "भुगतान", "ट्रांसफर", "transfer kar\\S*",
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
  "scam", "scams", "scammers?", "fraud(?:sters?|s)?", "thag", "safe rakho", "surakshit", "savdhan", "bachein", "bacho", "no reason",
  "training example", "for example", "example only", "awareness",
  "सावधान", "बचें", "सुरक्षित", "गोपनीय", "धोखा", "फ्रॉड",
]);
// Third-party / hypothetical framing: "if someone asks…", "anyone who asks…",
// "messages that say…", "does a real lender ask…?", "kya bank maangta hai?"
const FRAME = new RegExp(B + "(?:" + [
  "if (?:someone|anyone|any \\S+|a caller|an agent|a lender|an app|one does)",
  "if (?:a|an|any|some|the)\\s[^,.;]{0,24}?(?:asks?|says?|tells?|demands?|wants?|requests?|calls?|messages?)", "agar \\S+(?: \\S+){0,2} (?:maange|mange|bole|kahe|bolta|maangta)", "someone who", "anyone who", "whoever", "any (?:message|call|request) that",
  "messages? that", "calls? that", "(?:apps?|agents?|lenders?|callers?) (?:asking|who ask|that ask)", "asking (?:for|you)", "did (?:someone|anyone)",
  "(?:does|do|will|would|can|is|are) (?:a |any |the |your )?(?:real |genuine |legit |registered )?(?:bank|lender|loan app|app|agent|rbi|nbfc)s?",
  "do you (?:need|have) to", "agar koi", "jo koi", "koi bhi", "koi (?:bole|kahe|maange)", "kya (?:asli|koi|bank|lender|loan app|rbi)",
  "अगर कोई", "कोई भी", "क्या (?:असली|कोई|बैंक)", "किसी के कहने पर",
].join("|") + ")" + E, "u");
// Pressure that keeps a request a request even with a "not" in it:
// "The loan won't be released unless you share the code".
const COERCE = alt(["unless", "until", "otherwise", "or else", "if not", "if (?:you|u) (?:do not|don'?t|dont|fail to|can'?t)", "agar \\S+(?: \\S+){0,3} nahi", "jab tak", "tabhi", "warna", "varna", "nahi to", "वरना", "जब तक", "तभी", "नहीं तो"]);
// Words saying "this is a genuine, already-done EMI / disbursal", not a demand.
const LEGIT_PAY = alt(["emi", "due date", "installment", "instalment", "kist", "deducted", "credited", "received", "ईएमआई", "किस्त", "जमा कर दिए", "भेज दिया"]);
const BEFORE = alt([
  "before", "first", "prior", "unlock", "activate", "release", "released", "disburs\\S*", "to receive", "to get", "approval", "approve your loan",
  "pehle", "paane", "pane", "milne", "unlock kar\\S*", "पहले", "पाने", "मिलने", "जारी होने",
  // "…charge bharna padega, phir amount aayega": pay first, money after.
  "phir (?:amount|loan|paisa|paise|payment)", "then (?:the |your )?(?:loan|amount|money|funds)", "uske baad", "tabhi", "फिर (?:लोन|पैसा|राशि)",
]);
const PERSONAL_TO = new RegExp(String.raw`${B}(?:me|us|mujhe|humein|hume|my|mere|meri|mera|our (?:agent|officer|executive|team|rider|admin|expert)|(?:the |our )?(?:agent|officer|executive|rider|caller)(?:'s)?|agent ke|personal|private|निजी|मेरे|हमारे|एजेंट)${E}|[a-z0-9._-]+@[a-z]+`, "u");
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
  "badnaam", "beizzat", "bata denge", "daal denge", "bhej denge", "call karenge", "phone karenge", "viral kar\\S*", "anjaam",
  "बता देंगे", "भेज देंगे", "डाल देंगे", "बदनाम", "वायरल", "अंजाम",
]);
const TARGET = alt([
  "classmates", "colleagues", "relatives", "family", "parents", "friends", "contacts", "office", "boss", "neighbou?rs", "college", "school",
  "everyone", "social media", "online", "photos?", "pictures", "videos?", "consequences", "live",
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
const CLAUSE = new RegExp(String.raw`[,;:—–]|\s-\s|${B}(?:but|however|instead|though|and|lekin|magar|kintu|aur|haan|so)${E}|लेकिन|परंतु|मगर|किंतु|और`, "gu");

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
const QUOTE = /(?<=^|[\s:(])(['"“‘])([^'"“”‘’]{3,240})(['"”’])(?=[\s.,;:!?)]|$)/gu;
const SAYS = alt(["say", "says", "said", "write", "writes", "like", "such as", "e\\.?g", "bolte", "kehte", "likhte", "message", "messages", "कहते", "लिखते", "tell you"]);

function protectedQuotes(text) {
  const out = [];
  for (const m of text.matchAll(QUOTE)) {
    const before = text.slice(Math.max(0, m.index - 60), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 80);
    if (SAYS.test(before) || PROTECT.test(after) || /(?:aisa|aise) mat|don'?t fall|is a scam/u.test(after)) out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

// ------------------------------------------------------------------ main
export function intentAnalyze(text) {
  const { sents, clauses } = segments(text);
  const quotes = protectedQuotes(text);
  const inQuote = (i) => quotes.some(([a, b]) => i >= a && i < b);
  const requests = new Map(); // id -> span
  const protectedRanges = [...quotes];
  let lastObj = null, prevProtected = false, prevSi = -1;
  const sentText = (si) => text.slice(sents[si][0], sents[si][1]);

  const add = (id, span) => { if (!requests.has(id)) requests.set(id, span.trim()); };

  for (const c of clauses) {
    const t = text.slice(c.start, c.end);
    const sent = sentText(c.si);
    const quoted = inQuote(c.start + (t.length - t.trimStart().length));
    const coerced = COERCE.test(t);
    const protective = quoted || (!coerced && (NEG.test(t) || PROTECT.test(t) || FRAME.test(t) || FRAME.test(sent) && /\?/.test(sent)));
    const obj = {
      secret: SECRET.test(t), remote: REMOTE.test(t), data: DATA.test(t), docs: DOCS.test(t), mandate: MANDATE.test(t), money: MONEY.test(t),
    };
    const any = Object.values(obj).some(Boolean);
    const give0 = GIVE.test(t) || OPEN.test(t) || ALLOW.test(t) || PAY.test(t) || NEED.test(t);
    // "…cannot demand your photo library, SMS inbox or call log": a verb-less list
    // item continues the clause before it, warning included.
    const continues = !give0 && prevProtected && c.si === prevSi;
    prevSi = c.si;
    prevProtected = protective || continues;
    if (protective || continues) {
      protectedRanges.push([c.start, c.end]);
      if (any) lastObj = obj;
      continue;
    }
    const give = GIVE.test(t), open = OPEN.test(t), allow = ALLOW.test(t), pay = PAY.test(t), need = NEED.test(t);
    let o = obj;
    // "…so share it with me", "mujhe bhej do", "approve it": the object was named earlier.
    const short = t.split(/\s+/).length <= 12;
    if (lastObj && short && (give || allow || pay) && (POINTED.test(t) || (!any && (POINTER.test(t) || PERSONAL_TO.test(t))))) {
      o = Object.fromEntries(Object.keys(obj).map((k) => [k, obj[k] || lastObj[k]]));
    }

    if (o.secret && (give || need || (allow && /pin|पिन/u.test(t)))) add("SECRET_REQUEST", t);
    if (o.remote && (give || open || allow || need)) add("REMOTE_ACCESS", t);
    if (o.mandate && (allow || give) && (RECEIVE.test(sent))) add("COLLECT_REQUEST", t);
    if (o.secret && /pin|पिन/u.test(t) && RECEIVE.test(sent) && !LEGIT_PAY.test(sent)) add("COLLECT_REQUEST", t);
    if (o.docs && (give || need) && (CHANNEL.test(t) || PERSONAL_TO.test(t)) && !/official|आधिकारिक/u.test(t)) add("SENSITIVE_CHAT", t);
    // "tell your contacts" = contacts as the people told (a threat), not data asked for.
    else if (o.data && !o.docs && (give || need) && !/(?:photo|फोटो|तस्वीर)\S* (?:of|ki|का|की)/u.test(t) &&
      !/(?:tell|call|message|inform|visit|shame|bata\S*|call kar\S*) (?:all |every |each )?(?:of )?(?:your |tumhare |aapke )?(?:\S+ )?(?:contacts|friends|family|relatives)/u.test(t)) add("ACCESS_CONTACTS", t);
    if (o.money && (pay || need) && !LEGIT_PAY.test(sent) && (BEFORE.test(sent) || PERSONAL_TO.test(t))) add("ADVANCE_FEE", t);
    if (any) lastObj = o;
  }

  // Threats, per sentence: harm + target + a future / "or else" cue, not a warning about threats.
  for (let si = 0; si < sents.length; si++) {
    const s = sentText(si);
    const prev = si > 0 ? sentText(si - 1) : "";
    const ctxS = (/^\s*(?:if not|otherwise|or else|warna|nahi to)/u.test(s) ? prev + " " : "") + s;
    if (HARM.test(s) && TARGET.test(s) && THREAT_CUE.test(ctxS) && !THREAT_SAFE.test(ctxS) && !inQuote(sents[si][0])) add("THREAT", s);
  }

  const protectiveOnly = protectedRanges.length > 0 && requests.size === 0;
  return { requests, protectedRanges, protectiveOnly, isProtected: (i, j = i) => protectedRanges.some(([a, b]) => (i >= a && i < b) || (j - 1 >= a && j - 1 < b)) };
}
