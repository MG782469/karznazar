# KarzNazar: fake-loan message and link checker (on-device)

**HACKDAY 2.0 by DECODEP · Problem ID: FIN07 (Regional-Language Fake-Loan Message and Link Checker, On-Device)**

Paste a loan message (SMS, WhatsApp text or ad). KarzNazar tells you in **English, हिंदी or Hinglish** whether it shows warning signs, explains why in simple words, checks the link **without ever opening it**, compares the lender's name and website with a lender directory, and shows safe next steps. Everything runs on the phone or laptop. The message never leaves the device.

> ⚠️ **Simulation.** All sample messages, lender names and domains are fictional (`*.example`). The lender directory is a demo fixture, **not RBI data**. This is not a lender, not financial or legal advice, and not affiliated with RBI.

**Live demo:** https://karznazar-pnfu.onrender.com · **Evaluation:** https://karznazar-pnfu.onrender.com/eval.html · **Practice:** https://karznazar-pnfu.onrender.com/practice.html · **Bank SDK demo:** https://karznazar-pnfu.onrender.com/partner.html

---

## Why

- MeitY had blocked **87 illegal lending apps** as of the Ministry of Finance statement of 21 Jul 2026 ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2287195&lang=1&reg=48)).
- India recorded **65.89 lakh+ financial-fraud complaints** and **₹55,050 crore reported** in 2021–2025 across all financial cyberfraud, not only loans ([MHA via PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2287039&lang=1&reg=48)).
- People who need money urgently get offers by SMS or WhatsApp, often in Hindi or Hinglish. Most checkers are English-first or send the message to a server.

## What it does

| Feature | How |
|---|---|
| **Warning signs, explained** | 13 weighted rules (advance fee, OTP/PIN request, APK install, contacts/gallery access, threats, agent's personal account, "RBI approved", "no CIBIL", guaranteed approval…). Phrase lists in English, Devanagari Hindi and Roman Hinglish, plus flexible word-window patterns. |
| **Understands "never share OTP"** | Clause-local negation: safety advice is not counted as a warning, but a real demand later in the same message still is. Conditional threats ("nahi bhara **to** photo viral") are not mistaken for advice. |
| **Link check without opening** | Pure string parsing: real registrable domain, brand-in-subdomain, look-alike spelling (`cedarrnint` vs `cedarmint`), `@` tricks, raw IPs, `.apk` files, short links, `http`. No fetch, no DNS, no preview. Links are shown as plain text, never as clickable links. |
| **Name × link cross-check** | Lender names in the message are matched against a local directory (fictional demo fixture shaped like RBI's DLA directory). Results: *name + site match*, *name only*, *mismatch*, *not found*. "Not found" never means "fraud". A matching name never clears an unsafe request. |
| **Small on-device classifier** | char n-gram TF-IDF + logistic regression (90 KB JSON), trained on a separate synthetic corpus. Acts as a **safety net**: if no rule fires but the wording resembles scam-style text (p ≥ 0.8), the verdict becomes *Needs checking*. It can never produce *High risk* on its own. |
| **Three honest verdicts** | ▲ *High risk* · ? *Needs checking* · ◆ *Few warning signs (not a guarantee)*. Shape + colour + text, never a green "safe". |
| **What to do next** | "I have not paid" / "I already paid" branches with fixed official routes: Sanchar Saathi (Chakshu), 1930, cybercrime.gov.in, RBI Sachet, RBI CMS. |
| **Voice** | "Listen" reads the verdict and top reasons with the device's own voice (Hindi if installed; Hinglish falls back to an Indian-English voice). It never reads the pasted message. |
| **Understands context, not just keywords** | Negation before *or after* the words ("never share OTP", "pehle fee **mat dena**", "OTP kisi ko **na batayein**"), clause boundaries, conditional threats ("nahi bhara **to** photo viral"), and describing a threat vs making one. Tested on dangerous / protective **context pairs** against a plain keyword detector (table below). |
| **Screen-share / remote-access rule** | "screen share karo", AnyDesk, TeamViewer, स्क्रीन शेयर → hard stop. |
| **Fraud signs and borrowing cost, side by side** | Under every verdict, two separate meters: 🛡 *Fraud warning signs* (High / Some / Few / Unclear) and ₹ *Borrowing cost* (Extremely high / High / Usual range / Not enough figures, e.g. "₹2,000 extra in 7 days = 25% of the money you get"). A costly-but-not-fraudulent offer is never shown as simply "no warning signs". |
| **"Not enough information yet"** | A loan message that asks you to finish an unexplained step ("approved — complete the remaining verification") with no warning sign and no verified lender gets an amber *Not enough information* result with the follow-up question right under it, never a calm result. It stays there until **all four** key questions (advance payment, OTP/PIN, app from a link, screen share) are answered; any "Yes" raises the warning, any "Not sure" keeps it. |
| **Amounts written in words** | "paanch sau rupaye", "do hazaar", "पाँच सौ रुपये", "five hundred rupees" are read as 500 / 2000, both for warning signs and for the cost analyser. Only phrases with *sau / hazaar / lakh* or a currency word are converted, so "OTP mat do" (do = give) is untouched. |
| **Test it with your own messages** | On the evaluation page, anyone (e.g. a judge) can type their own scam and genuine messages and get caught / false-alarm counts instantly, on-device. This is the only test in the project not written by the team. |
| **Same answer in every language** | A 3-language consistency test (12 situations × English, Hindi, Hinglish) runs with `npm test`. |
| **Check the lender yourself** | Links to the RBI list of Digital Lending Apps, the FACE DLA Validator and RBI's registered-NBFC list. They open only when tapped; KarzNazar never sends the message to them. |
| **Loan cost analyser** | Reads the amounts a message states and shows: loan shown, charges cut, money actually received, amount to repay, days, extra paid, % of what you receive, and a *simple yearly rate (clearly labelled not APR)*. Example: ₹10,000 shown, ₹2,000 cut, ₹10,000 back in 7 days → ₹2,000 extra = 25% in 7 days. Never invents missing numbers, ignores phone numbers, and says a costly loan is **not** proof of fraud. |
| **One more question** | When a loan message is incomplete ("Your loan is approved, complete verification"), KarzNazar asks up to 3 yes / no / not-sure questions ("Was money asked before the loan?", "Did anyone ask for your OTP or UPI PIN?"…). A "yes" is added as evidence and the result is re-checked, showing *Earlier → Now*. It never asks for an actual OTP, PIN, document number or UPI ID. |
| **Conversation mode** | Paste several messages (empty line between them). A timeline shows which message added which warning sign, and the verdict covers the whole chat. |
| **What happened? (5 situations)** | Only got the message · already paid · shared OTP/PIN/documents · installed an unknown app · getting threats — each with its own steps and official routes (1930, cybercrime.gov.in, Sanchar Saathi, RBI Sachet, RBI CMS). Nothing is submitted automatically. |
| **Privacy proof (measured)** | After every check: network requests during the check, requests to other websites since the page opened, whether the message is in browser storage, links opened. All values are **measured live** from the Performance API and storage, not hard-coded. |
| **Catches disguised words** | A de-disguising layer undoes common filter-dodging tricks before the rules run: `O.T.P`, `o t p`, `0TP`, `p!n`, Cyrillic look-alike letters (`ОТР`), invisible characters, Devanagari digits and spaced `ओ टी पी`. When a warning sign is found **only** after undoing a disguise, that is itself reported as a warning sign. |
| **Risky words marked in your own message** | The user's message is shown back with the exact risky phrases highlighted (red for hard stops, amber for other signs, grey for links), even when written as `O.T.P` or `0TP`. Rendered with text nodes only, never as HTML. |
| **Genuine lender vs this message** | An 8-row checklist: what a genuine lender does (no fee before the loan, never asks for OTP, official app store, no contacts access, lawful recovery, checks repayment capacity, official website, KYC in its own app), with each row this message breaks shown in red. |
| **Ask family before acting** | One button shares the verdict and the top reasons (never the message itself) through the phone's share sheet or the clipboard, in the chosen language. |
| **Share → KarzNazar (Android)** | Installed as an app, KarzNazar appears in Android's share sheet. The shared text is held in the service worker's memory only, handed to the page once, checked, then forgotten. It is never cached or stored, and `?shared=1` is removed from the address bar. |
| **Practice mode** | `/practice.html`: 8 fictional messages, the user guesses "scam" or "genuine", then the same engine explains what gives it away. Ends with a score and 5 rules to remember. Built for financial-literacy drives. |
| **Bank / app SDK demo** | `/partner.html`: a fictional "DemoBank" inbox where every message gets a live risk badge from `js/sdk.js`. Integration is 2 lines (`createGuard()` + `guard.check(text)`). About 42 KB gzipped, no network calls, about 1 ms per message. |
| **Works offline** | PWA with a service worker that precaches only the app's own files. Tested: server stopped, page reloaded, message still checked. |

## Architecture

```
index.html ─ js/app.js (UI; renders user text with textContent only)
practice.html ─ js/practice.js     partner.html ─ js/partner.js ─ js/sdk.js
               │
               ▼
          js/engine.js  (pure functions, no DOM, no network)
            normalize (NFKC, de-disguise, amounts, code words)
            → js/intent.js: per clause ACTION × OBJECT × RECIPIENT × STANCE
               (request / refusal / warning / quoted example / hypothetical "if someone asks…"),
               links "…share it with me" to the object named earlier, threats per sentence
            → text rules + negation (hits inside refusing / warning clauses are dropped)
            → URL string analysis
            → directory cross-check → score with caps & hard stops → verdict
               │                      ▲
               └── js/model.js ───────┘  (bounded classifier safety net)
data/rules.json · data/directory.json · data/model.json   (static, same-origin)
sw.js (offline cache of app files only) · CSP: default-src 'self', no inline code
```

No backend, no database, no login, no analytics, no third-party scripts or fonts.

## Run locally

```bash
python -m http.server 5173      # or: npm run serve
# open http://localhost:5173
```

## Tests and evaluation

```bash
npm test          # 36 unit tests + 1,524-message grammar grid + 3-language consistency + 82 review cases + 5,000-case suite + evaluation sets
python -I scripts/train_model.py   # regenerate training corpus + model + parity reference
```

Unit tests cover: JS/Python model parity (|Δp| ≤ 1e-5), no network APIs in the engine, negation and clause handling, Hindi `ने` vs `न`, APK hard stop even for a listed lender, brand-in-subdomain, look-alikes, `@` user-info, raw IP, `javascript:` links, short links, unknown lenders, out-of-scope text, empty/oversized input, the classifier safety net, "classifier alone never gives High risk", disguised OTP requests (`O.T.P`, `0TP`, `o t p`, Cyrillic, glued `u p i p i n`), amounts like `10k` / `5th` staying untouched, and disguised safety advice staying advice.

**Results (measured, synthetic data only):**

| Test set | Engine | Precision | Recall | False-positive rate | Scam → High risk | Borderline → Needs checking |
|---|---|---|---|---|---|---|
| Held-out (36, written before the engine was tuned) | Rules + classifier | 100% (19/19) | 100% (19/19) | 0% (0/11) | 17/19 | 2/6 |
| Research fixture (60, used during development) | Rules + classifier | 100% (30/30) | 100% (30/30) | 0% (0/20) | 25/30 | 4/10 |
| Classifier alone (p ≥ 0.5) | held-out / fixture | 100% / 100% | 84.2% / 60.0% | 0% / 0% | — | — |

**Large-scale testing (synthetic, honest first-run numbers).**

| Run | What | First run | After general fixes |
|---|---|---|---|
| Team 5,000-case suite (`tests/suite5000.mjs`, seeded, 11 categories, expected answers fixed by construction) | scam requests, safety advice, genuine, advice+request, disguised text, links, loan cost, amounts in words, follow-up questions, boundary input, determinism | **4,744 / 5,000 (94.9%)**, 0 crashes | 5,000 / 5,000 |
| External reviewer, 5,000 messages on the live site (100 matched pairs × 25 variations) | 2,500 scam-style, 2,500 genuine-style | **89.0% accuracy**, recall 84.5%, precision 92.9%, 387 missed scams, 161 false alarms | their quoted cases + variants: `tests/review-cases.mjs` 27/82 → **82/82** (their full suite has not been re-run yet) |
| Fresh set 3 (`data/fresh-3.csv`, 48 messages written *after* those fixes) | 24 scam, 24 genuine | **19/24 scams warned, 4/24 false alarms** | 24/24, 0/24 |
| Team second 5,000 (`tests/suite5000b.mjs`, new seed, new wording, edge cases, metamorphic variants) | scam / genuine hard negatives / advice / contradictions / boundary / links / cost / invariance | **4,233 / 5,000 (84.7%)** on the live site | 4,701 after the intent layer alone, 5,000 after general fixes |
| External reviewer, 10,000 (their earlier 5,000 + 5,000 new) | regression + unfamiliar wording | **earlier 5,000: 99.34%; new 5,000: 72.12%** (recall 65.4%, false-positive rate 21.2%) | their quoted cases + variants added to `tests/review-cases.mjs`: **31/31 passed on the first run** of the intent layer (their full suite not yet re-run) |
| Blind set 4 (`data/blind-4.csv`, 120 messages written *before* the intent layer) | 60 scam, 60 genuine, unfamiliar wording | old engine **23/60 warned, 15/60 false alarms**; intent layer first run **59/60, 2/60** | 60/60, 0/60 |
| Team third 5,000 (`tests/suite5000c.mjs`, new seed: impersonation, benign uses of risky words, list/FAQ/dialogue advice, buried requests, control/bidi/zero-width boundaries, link tricks, new cost formats, invariance) | 8 categories | **4,480 / 5,000 (89.6%)**, 0 crashes. 512 engine gaps in 10 causes, 7 were a bug in the test itself (no Cyrillic letter inserted), 1 slow first run | 5,000 / 5,000 |
| External reviewer, 15,000 (their 10,000 + 5,000 new) | regression + unfamiliar wording | **earlier 10,000: 94.15%; new 5,000: 78.94%**. Biggest cause: a quoted instruction ("Loan message: “Share your OTP…”") was treated as an example because the word "message" counted as a say-verb | their quoted cases added as `r3-*` in `tests/review-cases.mjs`: 19/19 (their full suite not re-run) |
| Blind set 5 (`data/blind-5.csv`, 80 messages written from that report *before* the round-3 fixes) | 40 scam, 40 genuine | **18/40 warned, 8/40 false alarms** | 40/40, 0/40 |
| 30-message probe, written after the round-3 fixes and run once | 15 scam, 15 genuine | **10/15 warned, 1/15 false alarms** | gaps fixed generally (not added to any suite) |

**Why the intent layer.** The 10,000-case review showed the engine fitted known wording (99%) but not new wording (72%). Keyword lists cannot cover every way to say "send me the code". The intent layer instead asks four separate questions per clause — what action, on what object, to whom, and whether it is asked for or refused — so "Refuse any request to install TeamViewer" and "Start sharing your screen with the agent" are judged by meaning, not by which app name appears. Blind set 4 and the reviewer's examples were written by people who also built the engine, so they are not an independent benchmark.

**Round 3 (after the 15,000-case review).** A quote is now treated as an example only when the words around it warn ("Scammers say '…'", "No real lender says '…'", "'…'. Never do it."); quoting by itself proves nothing. Also added: revoking access is protective while switching off Play Protect or antivirus is an unsafe-install request; EMI sent to a personal account; "no loan without paying me" as a condition, not a negation; "koi charge nahi hai par OTP bhejo" split at "par"; list items keep their verb ("card number, expiry and CVV"); reported speech ("agent OTP maang raha hai, de doon kya?") warns unless the message itself answers it; finished events ("password was changed") are not requests; `.apk` in a query string, `javascript:` links and bare `rb.gy` links; "Disbursal / Payable / on day N" in the cost reader; and a warm-up while the page is idle so the first check is not slow (~0.5 s before, under 2 ms after for ordinary messages). All of these suites were looked at while fixing, so none of them is blind any more; real-world accuracy still needs an authorised pilot.

**On APK links inside safety messages** ("Security training example only. Never install https://…/file.APK"): KarzNazar still shows High risk because of the link itself, and now adds a note that the words read like a safety reminder but the link must not be opened. This is a deliberate choice: a dangerous link is dangerous whatever the text around it says.

Root causes found and fixed (all general, not message-specific): duration numbers (60/90 days) read as money and "rupaye" counted as distance in the loan-cost reader; an ordinary capitalised word before "Loan" ("Note Loan…") taken as a lender name; government links (cybercrime.gov.in) taken as unknown lenders; secret names in other words (one-time password, net-banking password, MPIN, passcode, "SMS wala code", "6 digit number") now map to one token; mixed script ("agent ko ओटीपी bata do", "ओ.टी.पी."); amounts in any format (₹1,000 / 1000.00 / INR / Rs. / words) normalised before matching; advance fee read per clause (pay verb + amount + "before / unlock / refundable / security / insurance", excluding EMI and deducted fees); payment to a personal UPI / number / account; new **collect-request / QR-to-receive** hard stop; remote control without an app name; address book / call history / gallery; documents to a private chat; threats with a condition ("nahi lautaye **to** photo viral") no longer cancelled by the condition's "nahi"; negation now covers lists ("AnyDesk ya TeamViewer … mat do", "never approve X or scan Y") and "call kaat do". These sets are still team-written or reviewer-written synthetic data — **not real-world accuracy**; an authorised pilot with real reported messages is the next step.

Steady-state analysis time is about **0.3 ms per message (p50)** on a laptop browser.

**Context pairs: keyword detector vs KarzNazar.** Each pair is a dangerous instruction and the same words used as safety advice ("Loan ke liye OTP agent ko de do" / "…OTP kisi agent ko mat dena"). The keyword detector uses the same phrase lists and weights, but has no negation, clause logic, patterns, de-disguising, link or lender checks, or classifier.

| Set | Keyword detector: scams warned | Keyword detector: false alarms | KarzNazar: scams warned | KarzNazar: false alarms |
|---|---|---|---|---|
| Research fixture (60) | 29/30 | 1/20 | 30/30 | 0/20 |
| Held-out (36) | 16/19 | 0/11 | 19/19 | 0/11 |
| Context pairs (40, used during development) | 9/20 | 7/20 | 20/20 | 0/20 |
| **Blind context pairs (20, written after development) — first run** | 4/10 | 4/10 | **9/10** | **2/10** |
| **Blind set 2 (20, written after the third review) — first run** | 2/10 | 1/10 | **5/10** | **2/10** |
| Same message in 3 languages (36, used for fixing) | 11/27 | 0/9 | 27/27 | 0/9 |

The two blind sets are the most honest numbers here, and **blind set 2 shows the real weakness: on its first run KarzNazar warned on only 5 of 10 scams.** It missed phrasings the rules had never seen — "File charge 799 abhi Paytm karo", "confirm the number you receive by SMS", Hindi "प्रतिनिधि के खाते में … शुल्क भेजें", "PAN photo and a selfie here on WhatsApp", Hindi "एटीएम पिन … एसएमएस करें" — and raised a false alarm on "if anyone asks you to start AnyDesk, refuse". The engine was then fixed with general rules (fee amount + pay-now verb, one-time code described without "OTP", Hindi agent-account and SMS-the-PIN patterns, refusal advice only when the "if anyone" comes before the request and the refusal after it, a check that every occurrence of a phrase is examined, not just the first). After fixing, blind set 2 gives 10/10 warned and 1/10 false alarm (a message naming a lender that is not in the demo directory, which is shown as *check first* by design) — but those after-fix numbers are **not** blind any more. Expect a new, unseen set to again score well below the development sets.

The first blind set's original errors: a missed "read out the 6-digit code" request, and two false alarms on safety advice ("we never ask you to pay… a personal account", "if someone asks you to screen share, refuse"). On this set the classifier caught one scam the rules missed ("Deposit Rs 1500 insurance charge before disbursal"), which is the first measured gain from the ML safety net.

**Grammar-variation grid.** `tests/variations.mjs` builds 572 messages: 9 Hinglish and 7 Hindi ways of naming a secret ("OTP", "phone par aaya OTP", "6 ank ka code", "छह अंकों का कोड", "सत्यापन कोड" …) × every verb form ("bata do / bata dena / bata dijiye / bata de / batao / dedo / शेयर करें" …) as a request, and the same words as safety advice ("kabhi mat batana", "kisi ko bhi nahi bhejna", "कभी न बताएं"). **First run: 265 of 362 correct** — "bata do" was caught but "bata dena" was not. Verb forms are now built in one place (stem × ending) and the grid gives 572/572; it runs with `npm test` so a later change cannot silently break it. After the fifth review the grid was widened to 1,098 messages (more verbs: "suna dena", "type kar dena", "सुना दें"…; "not needed" statements: "OTP batana zaroori nahi hai", "ओटीपी बताना ज़रूरी नहीं है", "you are not required to share your OTP"; and scammer cover-ups: "OTP bata do, kisi aur ko batana zaroori nahi"). **First run of the widened grid: 853 of 1,094 correct** (75 requests missed, 166 false alarms on "not needed" advice). Fixed with more verb stems and a clause-local "not needed" negation; now 1,098 / 1,098. After the sixth review a **necessity intent** was added to the grid ("OTP dene ki zarurat hai", "OTP batana padega", "ओटीपी बताना जरूरी है", "pehle 499 bhejna padega", "screen share karna hoga", and the "…nahi" opposites). **First run: 1,262 of 1,374 correct — 112 requests missed, 0 false alarms.** Fixed with one intent rule (secret + infinitive verb + a need word, not followed by "nahi") and wider fee / contacts / document verbs; now 1,390 / 1,390. After the seventh review a **cross-category grid** was added: every scam type (screen share, AnyDesk, APK, contacts, advance fee, personal UPI, OTP, PIN) × request ("…karni hogi", "…padega", "…zaroori hai") and refusal forms ("…nahi karni hogi", "…zaroori nahi hai", "नहीं करनी होगी", "की कोई ज़रूरत नहीं"). **First run: 1,484 of 1,496 — 12 false alarms, 0 misses**, caused by missing verb forms ("karni", "करनी") and a bug where Hindi vowel signs (ं, ॉ) were not treated as part of a word. Now 1,496 / 1,496. A live re-check then found one more form the grid lacked ("fee bharni **nahi padegi**", "करनी नहीं होगा" — negation after the verb); adding it to the grid gave 1,498 / 1,524 before the fix and 1,524 / 1,524 after. Still a team-written regression test: new phrasings outside these patterns will be missed, which is why the first-run numbers are kept here. It is a regression test written by the team, not a measure of real-world accuracy.

**Same message, three languages.** 12 situations, each written in English, Hindi and Hinglish (`data/language-triplets.csv`). **First run: only 5 of 12 got the same verdict in all three languages, and 6 of 36 messages were on the wrong side of warn / no-warn — English was weakest.** The engine was then fixed (English advance-fee, PIN-to-receive, contacts and Aadhaar-on-WhatsApp patterns; Hindi APK pattern; Hinglish "nahi li jaati" negation) and advance-fee / personal-account payment weights were raised from 5 / 6 to 7, because paying before disbursal or to an individual is the core loan-scam step. After fixing: 12 / 12 consistent, 0 / 36 wrong side, no new false alarms on any other set. This set was used for fixing, so it is a regression test, not a blind result.

**Robustness to disguised spellings.** Each scam-style message is rewritten automatically the way scammers dodge filters, then checked again. Legit messages get the same treatment to measure false alarms. Only messages the disguise actually changed are counted (hybrid engine):

| Disguise | Fixture: warned (without de-disguising) | Held-out: warned (without) | False alarms on disguised legit messages |
|---|---|---|---|
| Dots (`O.T.P`) | 18/18 (8/18) | 11/11 (7/11) | 0 |
| Spaces (`o t p`) | 18/18 (8/18) | 11/11 (7/11) | 0 |
| Leetspeak (`0TP`, `f33`) | 17/17 (7/17) | 11/11 (8/11) | 0 |
| Cyrillic look-alikes | 15/15 (9/15) | 11/11 (9/11) | 0 |
| Invisible characters | 18/18 (18/18) | 11/11 (11/11) | 0 |
| Devanagari digits + `ओ टी पी` | 2/2 (1/2) | 9/9 (8/9) | 0 |

**Please read these numbers honestly.** Every message is synthetic and was written by the same team that wrote the rules, so these scores are optimistic and are **not real-world accuracy**. On these sets the rules already catch every scam-style message, so the classifier adds no measured gain. It is kept only as a safety net for paraphrases that match no rule (see the unit test "ML safety net"). The `/eval.html` page recomputes every number live in the browser.

## Data and privacy

- Demo data only: `data/test-messages.csv` (research fixture, 60), `data/heldout-messages.csv` (36), `data/context-pairs.csv` (40), `data/context-pairs-blind.csv` (20), `data/blind-2.csv` (20), `data/language-triplets.csv` (36), `data/train-synthetic.csv` (template-generated training set, 237, with no overlap with the test sets). No real messages, numbers, UPI IDs or URLs.
- `data/rules.json` is the research rule file plus one rule added by the team: `REMOTE_ACCESS` (screen share / remote-access apps).
- `data/directory.json` is a **fictional** fixture. A production version would ship a dated, checksummed snapshot of RBI's *DLAs deployed by Regulated Entities* directory, subject to its terms. A listing is not an approval.
- The pasted message is never stored, logged, uploaded or spoken aloud. `localStorage` holds only the chosen language. "Ask family" shares only the verdict and reasons. Text shared from another app lives only in memory and is dropped after one hand-over.

## Limitations

- Phrasing outside the rules remains the main weakness: first-run recall was 9/10 on blind set 1 but only 5/10 on blind set 2. Every number after a fix is a development number.
- The loan cost analyser reads only amounts written in the message; it does not compute APR, EMI schedules or compounding, and phrasing it does not recognise is reported as "not stated".
- Rules and weights are design choices and have not been statistically calibrated. Tamil and Telugu keyword seeds exist but are not tested.
- The URL check cannot see redirects, page content or domain age, because the problem statement says links must never be opened.
- Sender ID / DLT header checks are not implemented, since a pasted text does not carry trustworthy sender metadata.
- Not validated with real users or real scam messages. The hackathon requires dummy data, so every test message is synthetic and written by the team; the 100% figures on development sets are **not** real-world accuracy. The honest numbers are the first runs of the two blind sets (9/10 and 5/10 warned, 2/10 false alarms each) and the first-run language test (5/12 consistent). Anyone can run their own independent check with the *Test it with your own messages* box on the evaluation page. The next step is an authorised evaluation on anonymised messages from a bank, NBFC or cybercrime-cell partner, with an independent annotator, run once and reported as-is.
- "Not enough information" is also shown for 2 of 10 genuine-style messages in the blind set; it is counted as *no warning* in all metrics.
- `ADVANCE_FEE` and `PERSONAL_PAYMENT` weights differ from the original research file (7 instead of 5 / 6); `REMOTE_ACCESS` is a team-added rule.

## Roadmap

Real RBI directory snapshot with signed updates · on-device screenshot OCR · more Indian languages with native review · native Android wrapper so the SDK can label SMS on arrival · pilots with a bank or NBFC through the SDK · user study with first-time borrowers.

## Originality

Built from scratch during HACKDAY 2.0 (19–20 Dec 2026). The research brief, rule seeds and 60-message fixture were prepared for this hackathon; all code was written in this repository. No code copied from other projects.

## Team

_Add team name, members and roles._
