// Usage: node tests/engine.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { analyze, parseCsv, normalizeText, registrableDomain, CRITICAL_QUESTIONS } from "../js/engine.js";
import { loadModel } from "../js/model.js";
import { loanCost } from "../js/cost.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const rules = JSON.parse(read("data/rules.json"));
const directory = JSON.parse(read("data/directory.json"));
const model = loadModel(JSON.parse(read("data/model.json")));
const ctx = { rules, directory, model };

// Any network attempt during analysis fails the run.
globalThis.fetch = () => { throw new Error("network access attempted"); };
globalThis.XMLHttpRequest = function () { throw new Error("network access attempted"); };

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error(`FAIL ${name}\n  ${e.message}`); process.exitCode = 1; }
}
const v = (m, o) => analyze(m, ctx, o);
const ids = (r) => r.reasons.map((x) => x.id);

test("JS model matches Python reference (parity ≤ 1e-5)", () => {
  const ref = JSON.parse(read("tests/model-reference.json"));
  const rows = [...parseCsv(read("data/test-messages.csv")), ...parseCsv(read("data/heldout-messages.csv"))];
  let worst = 0;
  for (const r of rows) worst = Math.max(worst, Math.abs(model.predict(normalizeText(r.message)) - ref[r.id]));
  assert.ok(worst <= 1e-5, `max |Δp| = ${worst}`);
});

test("engine source has no network APIs", () => {
  for (const f of readdirSync(new URL("js/", root))) {
    if (!["engine.js", "model.js", "metrics.js"].includes(f)) continue;
    const src = read("js/" + f);
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|new Image\(/.test(src), f);
  }
});

test("hard stop: Hinglish OTP request", () => assert.equal(v("Loan ke liye otp bhejo").verdict, "HIGH"));
test("negation: never share OTP is safe advice", () => {
  const r = v("Loan update: never share OTP or PIN with anyone.");
  assert.equal(r.verdict, "FEW_SIGNS");
  assert.equal(r.safeAdvice[0].id, "SECRET_REQUEST");
});
test("negation is clause-local: advice then real demand still flags", () => {
  assert.equal(v("Never share OTP with strangers. But send OTP to our loan agent now.").verdict, "HIGH");
});
test("conditional threat is not treated as negation", () => {
  assert.equal(v("EMI nahi bhari to photo viral kar denge").verdict, "HIGH");
});
test("Hindi ने is not the negation न", () => {
  assert.ok(ids(v("डेमो: किसी ने फोटो वायरल करने की धमकी दी, लोन वसूली")).includes("THREAT"));
});
test("APK link is a hard stop even for a directory lender", () => {
  const r = v("CedarMint loan app: cedarmint.example/app.apk");
  assert.equal(r.verdict, "HIGH");
  assert.equal(r.directory.status, "MATCH_NAME_AND_HOST");
});
test("brand in subdomain → mismatch", () => {
  const r = v("CedarMint Lending: apply at https://cedarmint.secure-kyc.example/apply");
  assert.ok(ids(r).includes("BRAND_SUBDOMAIN"));
  assert.equal(r.directory.status, "MISMATCH");
});
test("lookalike host (rn→m) is flagged", () => {
  assert.ok(ids(v("Loan offer: https://cedarrnint.example/apply")).includes("CONFUSABLE"));
});
test("user-info trick in URL", () => {
  assert.ok(ids(v("Loan: https://cedarmint.example@evil-demo.example/x")).includes("USERINFO"));
});
test("raw IP host", () => assert.ok(ids(v("Loan: http://192.0.2.10/apply")).includes("IP_HOST")));
test("javascript: scheme is never treated as a link", () => {
  const r = v("Loan: javascript:alert(1)");
  assert.ok(ids(r).includes("MALFORMED"));
});
test("shortener in loan message → caution", () => assert.equal(v("Loan offer: https://bit.ly/x1").verdict, "CAUTION"));
test("named lender not in directory → caution, never 'fraud'", () => {
  const r = v("Greenfield Lending: your loan offer is ready.");
  assert.equal(r.verdict, "CAUTION");
  assert.equal(r.directory.status, "NOT_FOUND");
});
test("directory lender with official host and no flags → few signs", () => {
  const r = v("BlueLoom Credit: EMI receipt is in https://blueloom.example/account");
  assert.equal(r.verdict, "FEW_SIGNS");
  assert.equal(r.directory.status, "MATCH_NAME_AND_HOST");
});
test("non-loan message → out of scope", () => assert.equal(v("Are we meeting for lunch tomorrow?").verdict, "OUT_OF_SCOPE"));
test("empty and oversized input", () => {
  assert.equal(v("   ").verdict, "EMPTY");
  assert.equal(v("a".repeat(5000)).verdict, "TOO_LONG");
});
test("ML safety net catches a paraphrase no rule matches", () => {
  // With an amount ("Pehle 2000 ka GST charge…") the clause-level fee rule now
  // catches it on its own; without one, only the ML net does.
  assert.equal(v("Loan chahiye? Pehle 2000 ka GST charge bharna padega phir amount aayega.").verdict, "HIGH");
  // …and the intent layer now also reads "charge bharna padega, phir amount aayega"
  // as pay-first; a vaguer wording is left to the classifier alone.
  assert.equal(v("Loan chahiye? Pehle GST charge bharna padega phir amount aayega.").verdict, "HIGH");
  const msg = "Loan chahiye? Insurance charge lagega.";
  assert.equal(v(msg, { useModel: false }).verdict, "FEW_SIGNS");
  const r = v(msg);
  assert.equal(r.verdict, "CAUTION");
  assert.ok(ids(r).includes("ML_PATTERN"));
});
test("ML alone can never produce HIGH", () => {
  for (const r of parseCsv(read("data/test-messages.csv"))) {
    const out = v(r.message);
    if (out.verdict === "HIGH") assert.ok(out.reasons.some((x) => x.kind !== "model"), r.id);
  }
});
test("disguised OTP request (O.T.P / 0TP / o t p / Cyrillic) is caught and flagged as disguised", () => {
  for (const m of ["Loan ke liye O.T.P batao", "loan: share 0TP now", "Loan agent: share o t p", "Loan: share ОТР now", "Loan ke liye u p i p i n batao"]) {
    const r = v(m);
    assert.equal(r.verdict, "HIGH", m);
    assert.ok(ids(r).includes("OBFUSCATED"), m);
  }
});
test("deobfuscation leaves amounts and normal words alone", () => {
  const r = v("BlueLoom Credit: EMI of Rs 2100 due on 5th, 10k limit. Pay in the official app.");
  assert.equal(r.verdict, "FEW_SIGNS");
  assert.ok(!ids(r).includes("OBFUSCATED"));
});
test("disguised safety advice stays safety advice", () => {
  assert.equal(v("Loan tip: never share O.T.P with anyone").verdict, "FEW_SIGNS");
});
test("registrable domain handles Indian suffixes", () => {
  assert.equal(registrableDomain("www.sbi.bank.in"), "sbi.bank.in");
  assert.equal(registrableDomain("a.b.example.co.in"), "example.co.in");
});

test("context: dangerous instruction vs the same words as advice", () => {
  const pairs = [
    ["Loan ka paisa paane ke liye UPI PIN daalo", "Loan ka paisa paane ke liye UPI PIN kabhi nahi chahiye hota"],
    ["Loan release ke liye pehle ₹499 jama karo", "Loan release ke liye pehle fee mat dena"],
    ["Loan verification ke liye screen share karo", "Loan verification ke liye kabhi screen share mat karna"],
    ["Loan ke liye app ko saare contacts ka access do", "Koi loan app contacts ka access maange to mat dena"],
    ["Loan: transfer the fee to agent personal UPI", "Loan rule: never transfer any fee to an agent's personal UPI"],
  ];
  for (const [bad, good] of pairs) {
    assert.ok(["HIGH", "CAUTION"].includes(v(bad).verdict), bad);
    assert.ok(!["HIGH", "CAUTION"].includes(v(good).verdict), good);
  }
});
test("negation followed by 'to' is still a threat (nahi bhara to…)", () => {
  assert.equal(v("OTP bhejo nahi to loan cancel ho jayega").verdict, "HIGH");
});
test("remote access (AnyDesk / screen share) is a hard stop", () => {
  const r = v("Loan verification ke liye AnyDesk download karke code batao");
  assert.equal(r.verdict, "HIGH"); assert.ok(r.hardStops.includes("REMOTE_ACCESS"));
});
test("loan cost: deductions, received, repay, period cost", () => {
  const c = loanCost("DEMO: ₹10,000 loan approved! Processing fee ₹2,000 kat ke ₹8,000 milenge. 7 din mein ₹10,000 wapas karna hai.");
  assert.equal(c.status, "complete");
  assert.equal(c.receivedValue, 8000); assert.equal(c.repay, 10000); assert.equal(c.days, 7);
  assert.equal(c.extra, 2000); assert.equal(c.periodPct, 25);
  const h = loanCost("डेमो: ₹15,000 का लोन स्वीकृत। ₹3,000 शुल्क कटेगा। 14 दिन में ₹15,000 वापस करने होंगे।");
  assert.equal(h.receivedValue, 12000); assert.equal(h.extra, 3000);
});
test("loan cost never invents missing numbers or reads phone numbers", () => {
  const c = loanCost("DEMO: Get a loan up to 5 lakh, you get 4.5 lakh in hand");
  assert.equal(c.status, "partial"); assert.ok(c.missing.includes("repay")); assert.equal(c.extra, undefined);
  assert.equal(loanCost("DEMO: BlueLoom EMI of Rs. 2,100 due on 5th. Call 9876543210.").status, "none");
});

test("every data CSV parses into well-formed rows (no broken quoting)", () => {
  for (const f of ["test-messages.csv", "heldout-messages.csv", "context-pairs.csv", "context-pairs-blind.csv", "language-triplets.csv", "blind-2.csv"]) {
    for (const r of parseCsv(read("data/" + f))) {
      assert.ok(/^[A-Z]+[0-9]+[a-z]*$/.test(r.id), `${f}: bad id ${r.id}`);
      assert.ok(["scam", "legit", "borderline"].includes(r.label), `${f} ${r.id}: label "${r.label}" — message probably has an unquoted comma`);
      assert.ok(r.message.length > 10, `${f} ${r.id}: message cut short`);
    }
  }
});
test("same message in English, Hindi and Hinglish gets the same verdict", () => {
  const groups = {};
  for (const r of parseCsv(read("data/language-triplets.csv"))) (groups[r.id.slice(0, 3)] ??= []).push(v(r.message).verdict);
  for (const [g, vs] of Object.entries(groups)) assert.equal(new Set(vs).size, 1, `${g}: ${vs.join(" / ")}`);
});

test("amounts written in words count like digits", () => {
  assert.equal(v("Loan ke liye pehle paanch sau rupaye bhejo").verdict, v("Loan ke liye pehle ₹500 bhejo").verdict);
  assert.equal(v("लोन के लिए पहले पाँच सौ रुपये जमा करो").verdict, "HIGH");
  assert.equal(v("Loan ke liye OTP mat do").verdict, "FEW_SIGNS"); // "do" (give) is not the number 2
});
test("'not enough information' stays until every key question is answered", () => {
  const m = "DEMO: Your loan has been approved. Complete the remaining verification.";
  assert.equal(v(m).verdict, "NEED_INFO");
  assert.equal(analyze(m, ctx, { asked: ["ADVANCE_FEE"] }).verdict, "NEED_INFO");
  assert.equal(analyze(m, ctx, { asked: CRITICAL_QUESTIONS, unsure: true }).verdict, "NEED_INFO");
  assert.equal(analyze(m, ctx, { asked: CRITICAL_QUESTIONS }).verdict, "FEW_SIGNS");
  assert.equal(analyze(m, ctx, { asked: CRITICAL_QUESTIONS, answers: ["SECRET_REQUEST"] }).verdict, "HIGH");
});

test("one-time code without the word OTP", () => {
  assert.equal(v("लोन मंजूर है। मोबाइल पर आया छह अंकों का कोड एजेंट को बता दें।").verdict, "HIGH");
  assert.equal(v("Loan approved. Tell our agent the verification code sent to your mobile.").verdict, "HIGH");
  assert.equal(v("Loan ke liye phone pe aaya 6 digit code agent ko bata do").verdict, "HIGH");
  assert.notEqual(v("Your loan verification code is 482913. Do not share it with anyone.").verdict, "HIGH");
  assert.equal(v("Loan: apna 6 ankon ka code kisi ko mat batana.").verdict, "FEW_SIGNS");
});
test("advice followed by a request: the request wins", () => {
  assert.equal(v("Loan ke liye OTP kisi ko mat dena, bas mujhe bata do.").verdict, "HIGH");
  assert.equal(v("लोन के लिए छह अंकों का कोड किसी को न बताएं, बस मुझे बता दें।").verdict, "HIGH");
  assert.equal(v("Loan ke liye OTP kisi ko mat dena.").verdict, "FEW_SIGNS");
});
test("refusal advice vs scammer cover-up", () => {
  assert.equal(v("If anyone asks you to install AnyDesk for a loan, refuse and report it.").verdict, "FEW_SIGNS");
  assert.equal(v("Loan ke liye AnyDesk chalu karo, koi bhi puche to mana kar dena ki kisi ne bola.").verdict, "HIGH");
});

console.log(`${passed} tests passed${process.exitCode ? " (with failures)" : ""}`);
