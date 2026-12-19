// Evaluation helpers shared by the in-browser evaluation page and Node tests.
import { analyze } from "./engine.js";

export const ACTIONABLE = new Set(["HIGH", "CAUTION"]);

function pct(n, d) { return d === 0 ? null : n / d; }

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i];
}

export function evaluate(rows, ctx, { useModel }) {
  // Warm-up: the first call compiles every rule regex (one-off cold start),
  // so latency below is the steady-state per-message cost.
  if (rows.length) analyze(rows[0].message, ctx, { useModel });
  const results = rows.map((r) => {
    const out = analyze(r.message, ctx, { useModel });
    return { ...r, verdict: out.verdict, score: out.score, ms: out.ms,
      reasons: out.reasons.map((x) => x.id), ml: out.ml };
  });
  const binary = results.filter((r) => r.label === "scam" || r.label === "legit");
  const cm = { TP: 0, FP: 0, FN: 0, TN: 0 };
  const byLang = {};
  for (const r of binary) {
    const pos = ACTIONABLE.has(r.verdict);
    const key = r.label === "scam" ? (pos ? "TP" : "FN") : (pos ? "FP" : "TN");
    cm[key]++;
    byLang[r.language] ??= { TP: 0, FP: 0, FN: 0, TN: 0 };
    byLang[r.language][key]++;
  }
  const precision = pct(cm.TP, cm.TP + cm.FP);
  const recall = pct(cm.TP, cm.TP + cm.FN);
  const f1 = precision != null && recall != null && precision + recall > 0
    ? (2 * precision * recall) / (precision + recall) : null;
  const fpr = pct(cm.FP, cm.FP + cm.TN);
  const accuracy = pct(cm.TP + cm.TN, binary.length);
  const highOnScam = binary.filter((r) => r.label === "scam" && r.verdict === "HIGH").length;
  const scamCount = binary.filter((r) => r.label === "scam").length;
  const amb = results.filter((r) => r.label === "borderline");
  const ambCaution = amb.filter((r) => r.verdict === "CAUTION").length;
  const lat = results.map((r) => r.ms).sort((a, b) => a - b);
  // Classifier alone (p ≥ 0.5), reported only for transparency.
  let mlOnly = null;
  if (useModel && ctx.model) {
    const m = { TP: 0, FP: 0, FN: 0, TN: 0 };
    for (const r of binary) {
      const pos = r.ml && r.ml.p >= 0.5;
      m[r.label === "scam" ? (pos ? "TP" : "FN") : (pos ? "FP" : "TN")]++;
    }
    mlOnly = { cm: m, precision: pct(m.TP, m.TP + m.FP), recall: pct(m.TP, m.TP + m.FN),
      accuracy: pct(m.TP + m.TN, binary.length) };
  }
  return {
    results, cm, byLang, precision, recall, f1, fpr, accuracy, mlOnly,
    highOnScam, scamCount, ambiguous: { total: amb.length, caution: ambCaution },
    latency: { p50: quantile(lat, 0.5), p95: quantile(lat, 0.95) },
  };
}
