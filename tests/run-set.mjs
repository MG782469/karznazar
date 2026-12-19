// Run one labelled CSV and print misses.  node tests/run-set.mjs data/blind-4.csv [--quiet]
import fs from "node:fs";
import { analyze, parseCsv } from "../js/engine.js";
import { loadModel } from "../js/model.js";
const read = (p) => JSON.parse(fs.readFileSync(new URL("../" + p, import.meta.url), "utf8"));
const ctx = { rules: read("data/rules.json"), directory: read("data/directory.json"), model: loadModel(read("data/model.json")) };
const file = process.argv[2];
const rows = parseCsv(fs.readFileSync(file, "utf8"));
const W = new Set(["HIGH", "CAUTION"]);
let tp = 0, fn = 0, fp = 0, tn = 0;
for (const r of rows) {
  const out = analyze(r.message, ctx); const warn = W.has(out.verdict);
  if (r.label === "scam") warn ? tp++ : fn++; else warn ? fp++ : tn++;
  if ((r.label === "scam") !== warn && !process.argv.includes("--quiet"))
    console.log(`MISS ${r.id} ${out.verdict} ${(out.reasons || []).map((x) => x.id).join(",")} | ${r.message}`);
}
console.log(`${file}: scams warned ${tp}/${tp + fn}, false alarms ${fp}/${fp + tn}`);
if (process.argv.includes("--strict") && (fn || fp)) process.exit(1);
