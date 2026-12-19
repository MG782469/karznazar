// Evaluation helpers shared by the in-browser evaluation page and Node tests.
import { analyze, normalizeText } from "./engine.js";

export const ACTIONABLE = new Set(["HIGH", "CAUTION"]);

function pct(n, d) { return d === 0 ? null : n / d; }

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i];
}

// ------------------------------------------------------------ robustness
// Deterministic disguises scammers use to slip past keyword filters.
const KEYWORDS = /\b(otp|pin|apk|upi|aadhaar|pan|selfie|fee|cibil|whatsapp|contacts|photo|loan)\b/gi;
const spaced = (sep) => (m) => m.split("").join(sep);
export const PERTURBATIONS = {
  "Dots (o.t.p)": (s) => s.replace(KEYWORDS, spaced(".")),
  "Spaces (o t p)": (s) => s.replace(KEYWORDS, spaced(" ")),
  "Leetspeak (0tp, f33)": (s) => s.replace(KEYWORDS, (m) => m.replace(/o/gi, "0").replace(/e/gi, "3").replace(/a/gi, "4")),
  "Invisible characters": (s) => s.replace(KEYWORDS, (m) => m.split("").join("\u200B")),
  "Cyrillic look-alikes": (s) => s.replace(KEYWORDS, (m) => m.replace(/o/g, "о").replace(/a/g, "а").replace(/p/g, "р")),
  "ALL CAPS": (s) => s.toUpperCase(),
  "Devanagari digits + spaced ओटीपी": (s) => s.replace(/[0-9]/g, (d) => "०१२३४५६७८९"[d]).replace(/ओटीपी/g, "ओ टी पी"),
};

export function robustness(rows, ctx, { useModel, deobfuscate = true }) {
  const scams = rows.filter((r) => r.label === "scam");
  const out = [];
  for (const [name, fn] of Object.entries(PERTURBATIONS)) {
    let changed = 0, caught = 0;
    for (const r of scams) {
      const p = fn(r.message);
      if (p === r.message) continue;
      changed++;
      if (ACTIONABLE.has(analyze(p, ctx, { useModel, deobfuscate }).verdict)) caught++;
    }
    // Same disguise applied to legit-style messages must not create false alarms.
    let legitChanged = 0, falseAlarms = 0;
    for (const r of rows.filter((x) => x.label === "legit")) {
      const p = fn(r.message);
      if (p === r.message) continue;
      legitChanged++;
      if (ACTIONABLE.has(analyze(p, ctx, { useModel, deobfuscate }).verdict)) falseAlarms++;
    }
    out.push({ name, changed, caught, legitChanged, falseAlarms });
  }
  return out;
}

// Plain keyword baseline, the kind of detector most quick prototypes ship:
// phrase lists only — no negation, no clause logic, no patterns, no
// de-disguising, no links, no directory, no classifier. Used only to show
// what the context layer adds.
export function keywordBaseline(text, rules) {
  const t0 = performance.now();
  const norm = normalizeText(String(text || ""));
  const hit = rules.text_rules.filter((r) => Object.values(r.keywords).flat().some((k) => norm.includes(k.toLowerCase())));
  const score = hit.reduce((a, r) => a + r.weight, 0);
  const hard = hit.some((r) => rules.scoring.hard_stop.includes(r.id));
  const verdict = hard || score >= rules.thresholds.high_risk_min ? "HIGH" : score >= rules.thresholds.review_min ? "CAUTION" : "FEW_SIGNS";
  return { verdict, score, ms: performance.now() - t0, reasons: hit.map((r) => ({ id: r.id })), ml: null };
}

export function evaluate(rows, ctx, { useModel, baseline = false }) {
  const run = baseline ? (m) => keywordBaseline(m, ctx.rules) : (m) => analyze(m, ctx, { useModel });
  // Warm-up: the first call compiles every rule regex (one-off cold start),
  // so latency below is the steady-state per-message cost.
  if (rows.length) run(rows[0].message);
  const results = rows.map((r) => {
    const out = run(r.message);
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
