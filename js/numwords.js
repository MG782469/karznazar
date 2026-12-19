// Amounts written in words → digits, so "paanch sau rupaye" is read like "500".
// Only phrases with a multiplier (sau / hazaar / lakh / hundred / thousand) or a
// currency word after them are converted, so ordinary words ("do" = give,
// "ek baar") are never touched.
const UNITS = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4, paanch: 5, panch: 5, five: 5,
  chhe: 6, chhah: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, ten: 10,
  bees: 20, twenty: 20, pachaas: 50, pachas: 50, fifty: 50, dedh: 1.5, dhai: 2.5, dhaai: 2.5,
  "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "सात": 7, "आठ": 8, "नौ": 9,
  "दस": 10, "बीस": 20, "पचास": 50, "डेढ़": 1.5, "ढाई": 2.5,
};
const MULT = { sau: 100, hundred: 100, "सौ": 100, hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000,
  "हज़ार": 1000, "हजार": 1000, lakh: 100000, "लाख": 100000 };
const CURRENCY = /^\s+(rupaye|rupaiye|rupees?|rs|रुपये|रुपए|रूपये)\b/u;
const WORD = Object.keys({ ...UNITS, ...MULT }).sort((a, b) => b.length - a.length).join("|");
const RUN = new RegExp(`(?<![\\p{L}\\p{M}])(?:(?:${WORD})(?:\\s+|$))+`, "gu");

export function numberWords(text) {
  return text.replace(RUN, (m, at, all) => {
    const words = m.trim().split(/\s+/);
    const hasMult = words.some((w) => MULT[w]);
    if (!hasMult && !CURRENCY.test(all.slice(at + m.trimEnd().length))) return m;
    let total = 0, cur = 0;
    for (const w of words) {
      if (UNITS[w] != null) cur += UNITS[w];
      else { cur = (cur || 1) * MULT[w]; if (MULT[w] >= 1000) { total += cur; cur = 0; } }
    }
    return String(Math.round(total + cur)) + (m.endsWith(" ") ? " " : "");
  });
}
