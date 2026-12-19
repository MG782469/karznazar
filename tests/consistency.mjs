// Usage: node tests/consistency.mjs — same message in English, Hindi and Hinglish
// should get the same verdict. Prints per-group results and the consistency rate.
import { readFileSync } from "node:fs";
import { analyze, parseCsv } from "../js/engine.js";
import { loadModel } from "../js/model.js";
const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const ctx = { rules: JSON.parse(read("data/rules.json")), directory: JSON.parse(read("data/directory.json")), model: loadModel(JSON.parse(read("data/model.json"))) };
const rows = parseCsv(read("data/language-triplets.csv"));
const groups = {};
for (const r of rows) (groups[r.id.slice(0, 3)] ??= []).push({ ...r, out: analyze(r.message, ctx) });
let same = 0, total = 0, wrong = 0;
for (const [g, rs] of Object.entries(groups)) {
  const vs = rs.map((r) => r.out.verdict);
  const ok = new Set(vs).size === 1; total++; if (ok) same++;
  for (const r of rs) if ((r.label === "scam") !== ["HIGH", "CAUTION"].includes(r.out.verdict)) wrong++;
  console.log(`${ok ? "same" : "DIFF"} ${g} ${rs.map((r) => `${r.language}:${r.out.verdict}(${r.out.reasons.map((e) => e.id).join("+")})`).join("  ")}`);
}
console.log(`Same verdict in all 3 languages: ${same}/${total}; wrong side of warn/no-warn: ${wrong}/${rows.length}`);
if (process.argv.includes("--strict") && (same !== total || wrong)) process.exitCode = 1;
