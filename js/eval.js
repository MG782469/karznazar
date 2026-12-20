import { parseCsv } from "./engine.js";
import { loadModel } from "./model.js";
import { evaluate, robustness, ACTIONABLE } from "./metrics.js";

const SET_NOTES = {
  "data/heldout-messages.csv": "Written before the engine was tuned.",
  "data/test-messages.csv": "Research fixture, used during development.",
  "data/context-pairs.csv": "20 pairs: a dangerous instruction and the same words as safety advice. Used during development (the engine was fixed using these).",
  "data/language-triplets.csv": "12 situations, each written in English, Hindi and Hinglish. First run: only 5 of 12 got the same verdict in all three languages; the engine was then fixed using this set, so it is not blind.",
  "data/blind-4.csv": "120 messages (60 scam, 60 genuine) written BEFORE the clause-level intent layer was built, to test unfamiliar wording. On the old engine: 23 of 60 scams warned, 15 of 60 genuine wrongly warned. FIRST RUN of the intent layer: 59 of 60 warned, 2 of 60 wrongly warned. The same person wrote the set and the layer, so this is not an independent test; the numbers shown now are after two more general fixes.",
  "data/blind-5.csv": "80 messages (40 scam, 40 genuine) written from the reviewer's 15,000-test report BEFORE the round-3 fixes: quoted scams, EMI sent to a personal account, 'no loan without paying me', revoke vs grant access, disable-protection installs. On the engine before the fixes: 18 of 40 scams warned, 8 of 40 genuine wrongly warned. Written by the same person who then fixed the engine, so this is not an independent test.",
  "data/fresh-3.csv": "48 new messages (24 scam, 24 genuine) written AFTER the fixes for the external 5,000-message review, so they were not used to tune those fixes. FIRST RUN (the honest number): 19 of 24 scams warned, 4 of 24 genuine wrongly warned. The 9 misses had 7 general causes (listed in the README), which were then fixed — so the numbers shown now are no longer blind.",
  "data/blind-2.csv": "20 new messages written after the third review and run once before any change. FIRST RUN (the honest number): 5 of 10 scams warned, 2 of 10 genuine wrongly warned. The engine was then fixed with general rules, so the numbers shown now are no longer blind.",
  "data/context-pairs-blind.csv": "10 new pairs written after development and run once. FIRST RUN (the honest number): 9 of 10 scams warned, 2 of 10 genuine wrongly warned. One miss (B01a, a \"6-digit code\" request) was later fixed, so the numbers shown now are no longer fully blind.",
};

const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const kid of kids.flat()) if (kid != null) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const pct = (x) => (x == null ? "n/a" : (x * 100).toFixed(1) + "%");

let ctx, set = "data/heldout-messages.csv", mode = "hybrid";
const cache = {};

async function load() {
  const [rules, directory, model] = await Promise.all(
    ["data/rules.json", "data/directory.json", "data/model.json"].map((p) => fetch(p).then((r) => r.json())));
  ctx = { rules, directory, model: loadModel(model) };
  for (const seg of ["#setSeg", "#modeSeg"]) {
    $(seg).addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      $(seg).querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      if (b.dataset.set) set = b.dataset.set; else mode = b.dataset.mode;
      run();
    });
  }
  run();
}

function kpi(k, val, d) { return h("div", { class: "kpi" }, h("p", { class: "k" }, k), h("p", { class: "val" }, val), h("p", { class: "d" }, d)); }

async function run() {
  cache[set] ??= parseCsv(await fetch(set).then((r) => r.text()));
  const rows = cache[set];
  const ev = evaluate(rows, ctx, { useModel: mode === "hybrid" });
  const other = evaluate(rows, ctx, { useModel: mode !== "hybrid" });
  const base = evaluate(rows, ctx, { baseline: true });
  const { cm } = ev;
  const out = [];
  out.push(h("p", { class: "note" }, SET_NOTES[set] || ""));
  out.push(h("div", { class: "kpis" },
    kpi("Precision", pct(ev.precision), `${cm.TP} of ${cm.TP + cm.FP} warnings were scam-style`),
    kpi("Recall", pct(ev.recall), `${cm.TP} of ${cm.TP + cm.FN} scam-style messages warned`),
    kpi("False-positive rate", pct(ev.fpr), `${cm.FP} of ${cm.FP + cm.TN} legit-style messages warned`),
    kpi("F1", pct(ev.f1), `${cm.TP + cm.FP + cm.FN + cm.TN} labelled messages`),
    kpi("Scam → High risk", `${ev.highOnScam}/${ev.scamCount}`, "rest got Needs checking"),
    kpi("Borderline → Needs checking", `${ev.ambiguous.caution}/${ev.ambiguous.total}`, "honest uncertainty"),
    kpi("Shown “Not enough information”", `${ev.results.filter((x) => x.verdict === "NEED_INFO").length}`,
      `scam ${ev.results.filter((x) => x.verdict === "NEED_INFO" && x.label === "scam").length} · legit ${ev.results.filter((x) => x.verdict === "NEED_INFO" && x.label === "legit").length} — counted as no warning`),
    kpi("Speed (p50 / p95)", `${ev.latency.p50.toFixed(2)} / ${ev.latency.p95.toFixed(2)} ms`, "per message, this device")));

  out.push(h("h3", {}, "Confusion matrix"), h("div", { class: "tbl-wrap" }, h("table", { class: "cm" },
    h("tr", {}, h("th", {}, ""), h("th", {}, "Label: scam-style"), h("th", {}, "Label: legit-style")),
    h("tr", {}, h("th", {}, "Warning shown"), h("td", {}, `TP ${cm.TP}`), h("td", {}, `FP ${cm.FP}`)),
    h("tr", {}, h("th", {}, "Few warning signs"), h("td", {}, `FN ${cm.FN}`), h("td", {}, `TN ${cm.TN}`)))));

  const bc = base.cm;
  out.push(h("h3", {}, "Simple keyword detector vs KarzNazar"), h("div", { class: "tbl-wrap" }, h("table", {},
    h("tr", {}, h("th", {}, ""), h("th", {}, "Keyword detector"), h("th", {}, "KarzNazar (this mode)")),
    h("tr", {}, h("td", {}, "Scam-style messages warned"), h("td", {}, `${bc.TP}/${bc.TP + bc.FN}`), h("td", {}, `${cm.TP}/${cm.TP + cm.FN}`)),
    h("tr", {}, h("td", {}, "False alarms on legit-style messages"), h("td", {}, `${bc.FP}/${bc.FP + bc.TN}`), h("td", {}, `${cm.FP}/${cm.FP + cm.TN}`)))),
    h("p", { class: "note" }, "The keyword detector uses the same phrase lists and weights but no negation, no clause logic, no flexible patterns, no de-disguising, no link or lender checks and no classifier. It cannot tell “share OTP” from “never share OTP”."));

  const cmp = mode === "hybrid" ? [other, ev] : [ev, other];
  out.push(h("h3", {}, "Rules only vs rules + classifier"), h("div", { class: "tbl-wrap" }, h("table", {},
    h("tr", {}, h("th", {}, ""), h("th", {}, "Rules only"), h("th", {}, "Rules + classifier")),
    h("tr", {}, h("td", {}, "Recall"), h("td", {}, pct(cmp[0].recall)), h("td", {}, pct(cmp[1].recall))),
    h("tr", {}, h("td", {}, "False-positive rate"), h("td", {}, pct(cmp[0].fpr)), h("td", {}, pct(cmp[1].fpr))),
    h("tr", {}, h("td", {}, "Scam → High risk"), h("td", {}, `${cmp[0].highOnScam}/${cmp[0].scamCount}`), h("td", {}, `${cmp[1].highOnScam}/${cmp[1].scamCount}`)),
    h("tr", {}, h("td", {}, "Classifier alone (p ≥ 0.5)"), h("td", {}, "—"),
      h("td", {}, cmp[1].mlOnly ? `recall ${pct(cmp[1].mlOnly.recall)}, precision ${pct(cmp[1].mlOnly.precision)}` : "—")))),
    h("p", { class: "note" }, "On most sets the rules already catch every scam-style message. On the blind context pairs the classifier caught one extra message the rules missed. It is kept as a safety net for paraphrases that match no rule (it can raise a message to Needs checking, never to High risk). The classifier alone is weaker than the rules."));

  const rob = robustness(rows, ctx, { useModel: mode === "hybrid", deobfuscate: true });
  const robOff = robustness(rows, ctx, { useModel: mode === "hybrid", deobfuscate: false });
  out.push(h("h3", {}, "Robustness: scam messages disguised the way scammers do"), h("div", { class: "tbl-wrap" }, h("table", {},
    h("tr", {}, h("th", {}, "Disguise"), h("th", {}, "Scams still warned"), h("th", {}, "Without de-disguising"), h("th", {}, "False alarms on disguised legit messages")),
    rob.map((r, i) => h("tr", {}, h("td", {}, r.name), h("td", {}, `${r.caught}/${r.changed}`),
      h("td", {}, `${robOff[i].caught}/${robOff[i].changed}`), h("td", {}, `${r.falseAlarms}/${r.legitChanged}`))))),
    h("p", { class: "note" }, "Each scam-style message is rewritten automatically (e.g. “share OTP” → “share O.T.P” / “0TP” / Cyrillic “ОТР”) and checked again. Only messages the disguise actually changed are counted."));

  out.push(h("h3", {}, "By language"), h("div", { class: "tbl-wrap" }, h("table", {},
    h("tr", {}, h("th", {}, "Language"), h("th", {}, "TP"), h("th", {}, "FN"), h("th", {}, "FP"), h("th", {}, "TN")),
    Object.entries(ev.byLang).map(([l, m]) => h("tr", {}, h("td", {}, l), h("td", {}, m.TP), h("td", {}, m.FN), h("td", {}, m.FP), h("td", {}, m.TN))))),
    h("p", { class: "note" }, "Very small groups (6–20 messages per language): treat as a smoke test, not a statistic."));

  out.push(h("h3", {}, `All ${rows.length} messages`), h("div", { class: "tbl-wrap" }, h("table", {},
    h("tr", {}, h("th", {}, "ID"), h("th", {}, "Lang"), h("th", {}, "Message"), h("th", {}, "Label"), h("th", {}, "Verdict"), h("th", {}, "Reasons")),
    ev.results.map((r) => {
      const wrong = (r.label === "scam" && !ACTIONABLE.has(r.verdict)) || (r.label === "legit" && ACTIONABLE.has(r.verdict));
      return h("tr", { class: wrong ? "wrong" : null }, h("td", {}, r.id), h("td", {}, r.language), h("td", {}, r.message),
        h("td", {}, r.label), h("td", {}, h("span", { class: `pill ${r.verdict}` }, r.verdict.replace("_", " "))),
        h("td", {}, r.reasons.join(", ") || "—"));
    }))));
  $("#out").replaceChildren(...out);
}

// ---------------------------------------------- independent test: your own messages
function runYours() {
  const lines = (id) => $(id).value.split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length > 3);
  const rows = [
    ...lines("#yourScam").map((m, i) => ({ id: "S" + (i + 1), language: "-", message: m, label: "scam" })),
    ...lines("#yourLegit").map((m, i) => ({ id: "G" + (i + 1), language: "-", message: m, label: "legit" })),
  ];
  if (!rows.length) { $("#yourOut").replaceChildren(h("p", { class: "note" }, "Write at least one message.")); return; }
  const ev = evaluate(rows, ctx, { useModel: true });
  const scams = ev.results.filter((r) => r.label === "scam"), legit = ev.results.filter((r) => r.label === "legit");
  const caught = scams.filter((r) => ACTIONABLE.has(r.verdict)).length, fa = legit.filter((r) => ACTIONABLE.has(r.verdict)).length;
  const isWrong = (r) => (r.label === "scam" && !ACTIONABLE.has(r.verdict)) || (r.label === "legit" && ACTIONABLE.has(r.verdict));
  const onlyWrong = $("#yourOnlyWrong")?.checked;
  const shown = onlyWrong ? ev.results.filter(isWrong) : ev.results;
  // Results file built on this device (no upload): every row, not just the visible ones.
  const csvCell = (x) => `"${String(x).replace(/"/g, '""')}"`;
  const csv = ["label,verdict,correct,reasons,message", ...ev.results.map((r) =>
    [r.label, r.verdict, isWrong(r) ? "no" : "yes", r.reasons.join(" "), r.message].map(csvCell).join(","))].join("\n");
  const dl = h("a", { class: "btn", download: "karznazar-results.csv", href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })) }, "Download all results (CSV)");
  $("#yourOut").replaceChildren(
    h("div", { class: "kpis" },
      kpi("Scams warned", scams.length ? `${caught}/${scams.length}` : "—", "High risk or Needs checking"),
      kpi("Genuine wrongly warned", legit.length ? `${fa}/${legit.length}` : "—", "false alarms")),
    h("p", { class: "note" }, `Showing ${shown.length} of ${ev.results.length} rows${onlyWrong ? " (only the wrong ones)" : " (all, no limit)"}. Wrong: ${ev.results.filter(isWrong).length}. `, dl),
    h("div", { class: "tbl-wrap" }, h("table", {},
      h("tr", {}, h("th", {}, "Your label"), h("th", {}, "Message"), h("th", {}, "Verdict"), h("th", {}, "Reasons")),
      shown.map((r) => {
        const wrong = isWrong(r);
        return h("tr", { class: wrong ? "wrong" : null }, h("td", {}, r.label), h("td", {}, r.message),
          h("td", {}, h("span", { class: `pill ${r.verdict}` }, r.verdict.replace("_", " "))), h("td", {}, r.reasons.join(", ") || "—"));
      }))),
    h("p", { class: "note" }, "Red rows are ones the checker got wrong by your labels. Small samples are a smoke test, not a statistic."));
}
$("#yourRun").addEventListener("click", runYours);
$("#yourOnlyWrong")?.addEventListener("change", () => { if ($("#yourOut").childElementCount) runYours(); });

load().catch((e) => { $("#out").textContent = "Could not load evaluation: " + e.message; });
