// Usage: node tests/run-eval.mjs [--verbose]
// Runs the same engine the browser uses on both synthetic test sets.
import { readFileSync, existsSync } from "node:fs";
import { parseCsv } from "../js/engine.js";
import { evaluate, robustness } from "../js/metrics.js";
import { loadModel } from "../js/model.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const rules = JSON.parse(read("data/rules.json"));
const directory = JSON.parse(read("data/directory.json"));
const model = existsSync(new URL("data/model.json", root)) ? loadModel(JSON.parse(read("data/model.json"))) : null;
const verbose = process.argv.includes("--verbose");
const f = (x) => (x == null ? "n/a" : (x * 100).toFixed(1) + "%");

const SETS = ["test-messages.csv", "heldout-messages.csv", "context-pairs.csv", "context-pairs-blind.csv", "language-triplets.csv", "blind-2.csv", "fresh-3.csv", "blind-4.csv", "blind-5.csv"];
console.log("\n=== Keyword baseline vs KarzNazar (actionable = High risk or Needs checking)");
for (const set of SETS) {
  const rows = parseCsv(read("data/" + set));
  const b = evaluate(rows, { rules, directory, model }, { baseline: true });
  const k = evaluate(rows, { rules, directory, model }, { useModel: !!model });
  console.log(`  ${set.padEnd(26)} baseline: caught ${b.cm.TP}/${b.cm.TP + b.cm.FN}, false alarms ${b.cm.FP}/${b.cm.FP + b.cm.TN} | KarzNazar: caught ${k.cm.TP}/${k.cm.TP + k.cm.FN}, false alarms ${k.cm.FP}/${k.cm.FP + k.cm.TN}`);
}
for (const set of SETS) {
  const rows = parseCsv(read("data/" + set));
  for (const useModel of model ? [false, true] : [false]) {
    const ev = evaluate(rows, { rules, directory, model }, { useModel });
    console.log(`\n=== ${set} | ${useModel ? "hybrid (rules + ML)" : "rules only"} | n=${rows.length}`);
    console.log(`CM`, ev.cm, `precision ${f(ev.precision)} recall ${f(ev.recall)} F1 ${f(ev.f1)} FPR ${f(ev.fpr)} acc ${f(ev.accuracy)}`);
    if (ev.mlOnly) console.log(`ML alone (p≥0.5)`, ev.mlOnly.cm, `precision ${f(ev.mlOnly.precision)} recall ${f(ev.mlOnly.recall)} acc ${f(ev.mlOnly.accuracy)}`);
    console.log(`scam→HIGH ${ev.highOnScam}/${ev.scamCount}; borderline→CAUTION ${ev.ambiguous.caution}/${ev.ambiguous.total}; latency p50 ${ev.latency.p50?.toFixed(2)}ms p95 ${ev.latency.p95?.toFixed(2)}ms`);
    if (useModel || !model) {
      const on = robustness(rows, { rules, directory, model }, { useModel, deobfuscate: true });
      const off = robustness(rows, { rules, directory, model }, { useModel, deobfuscate: false });
      for (let i = 0; i < on.length; i++) {
        console.log(`  robustness ${on[i].name.padEnd(34)} caught ${on[i].caught}/${on[i].changed} (without deobfuscation ${off[i].caught}/${off[i].changed}); legit false alarms ${on[i].falseAlarms}/${on[i].legitChanged}`);
      }
    }
    const wrong = ev.results.filter((r) =>
      (r.label === "scam" && !["HIGH", "CAUTION"].includes(r.verdict)) ||
      (r.label === "legit" && ["HIGH", "CAUTION"].includes(r.verdict)));
    for (const r of (verbose ? ev.results : wrong)) {
      console.log(`  ${r.id} [${r.label}] → ${r.verdict} (${r.score}) ${r.reasons.join(",")} ${r.ml ? "p=" + r.ml.p.toFixed(2) : ""} | ${r.message.slice(0, 70)}`);
    }
  }
}
