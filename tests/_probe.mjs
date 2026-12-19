import fs from "node:fs";
import { analyze } from "../js/engine.js";
import { loadModel } from "../js/model.js";
const j = (p) => JSON.parse(fs.readFileSync(new URL("../" + p, import.meta.url), "utf8"));
const ctx = { rules: j("data/rules.json"), directory: j("data/directory.json"), model: loadModel(j("data/model.json")) };
const msgs = process.argv.slice(2).length ? process.argv.slice(2) : fs.readFileSync(0, "utf8").split("\n").filter(Boolean);
for (const m of msgs) { const r = analyze(m, ctx); console.log(r.verdict.padEnd(12), (r.reasons||[]).map(e=>e.id).join(","), "|", m); }
