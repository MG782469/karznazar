// Usage: node tests/engine.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { analyze, parseCsv, normalizeText, registrableDomain } from "../js/engine.js";
import { loadModel } from "../js/model.js";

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
  const msg = "Loan chahiye? Pehle 2000 ka GST charge bharna padega phir amount aayega.";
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

console.log(`${passed} tests passed${process.exitCode ? " (with failures)" : ""}`);
