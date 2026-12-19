// KarzNazar SDK — embed the on-device checker in a bank, NBFC, UPI or messaging app.
//
//   import { createGuard } from "./karznazar/sdk.js";
//   const guard = await createGuard({ lang: "hinglish" });
//   const result = guard.check(messageText);   // runs locally, ~0.3 ms
//
// Nothing is sent anywhere: the partner app passes text in, gets a verdict out.
import { analyze } from "./engine.js";
import { loadModel } from "./model.js";
import { UI, REASONS } from "./i18n.js";

const LEVEL = { HIGH: "high", CAUTION: "check", NEED_INFO: "unclear", FEW_SIGNS: "low", OUT_OF_SCOPE: "n/a", EMPTY: "n/a", TOO_LONG: "n/a" };

export async function createGuard({ base = new URL("../", import.meta.url).href, lang = "en", useModel = true } = {}) {
  const get = (p) => fetch(new URL(p, base)).then((r) => r.json());
  const [rules, directory, model] = await Promise.all([get("data/rules.json"), get("data/directory.json"), useModel ? get("data/model.json") : null]);
  const ctx = { rules, directory, model: model ? loadModel(model) : null };
  return {
    version: "0.1.0",
    check(text, { claim } = {}) {
      const r = analyze(text, ctx, { claim, useModel });
      const [title, advice] = UI[lang].verdict[r.verdict];
      return {
        level: LEVEL[r.verdict], verdict: r.verdict, title, advice,
        reasons: (r.reasons || []).map((e) => ({ id: e.id, text: REASONS[e.id]?.[lang]?.[0] || e.id, hardStop: r.hardStops.includes(e.id) })),
        links: (r.urls || []).map((u) => ({ shown: u.raw, realSite: u.registrable, flags: u.flags })),
        lender: r.directory?.status || null,
        ms: r.ms,
      };
    },
  };
}
