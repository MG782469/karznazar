// Tiny on-device text classifier: char_wb n-gram TF-IDF + logistic regression.
// Weights are trained offline (scripts/train_model.py) on a separate synthetic
// corpus and exported to data/model.json. Inference here mirrors sklearn exactly.
// Its output is a bounded hint (0–2 points), never a fraud probability.

const URL_TOKEN_RE = /\b(?:https?|hxxps?):\/\/\S+|(?<![@\p{L}\p{N}.\/-])(?:[\p{L}\p{N}-]+\.)+[a-z]{2,24}(?:\/\S*)?/giu;

export function modelText(norm) {
  // Same preprocessing as scripts/train_model.py: mask URLs and digits.
  return norm.replace(URL_TOKEN_RE, " urltoken ").replace(/\d+/g, "0").replace(/\s+/g, " ").trim();
}

function charWbNgrams(text, minN, maxN) {
  const grams = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = Array.from(" " + word + " ");
    for (let n = minN; n <= maxN; n++) {
      let offset = 0;
      grams.push(w.slice(offset, offset + n).join(""));
      while (offset + n < w.length) {
        offset++;
        grams.push(w.slice(offset, offset + n).join(""));
      }
      if (offset === 0) break;
    }
  }
  return grams;
}

export function loadModel(json) {
  const vocab = new Map(Object.entries(json.vocabulary));
  const { idf, coef, intercept } = json;
  const [minN, maxN] = json.ngram_range;
  return {
    version: json.model_version,
    meta: json.meta,
    predict(norm) {
      const counts = new Map();
      for (const g of charWbNgrams(modelText(norm), minN, maxN)) {
        const idx = vocab.get(g);
        if (idx !== undefined) counts.set(idx, (counts.get(idx) || 0) + 1);
      }
      let sq = 0;
      const vals = [];
      for (const [idx, c] of counts) { const v = c * idf[idx]; vals.push([idx, v]); sq += v * v; }
      const norm2 = Math.sqrt(sq) || 1;
      let z = intercept;
      for (const [idx, v] of vals) z += coef[idx] * (v / norm2);
      return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
    },
  };
}
