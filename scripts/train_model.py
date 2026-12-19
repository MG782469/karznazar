"""Train KarzNazar's tiny on-device classifier.

1. Generates a SEPARATE synthetic training corpus from templates (fictional
   lender names that do not appear in either test set).
2. Trains char_wb n-gram TF-IDF + logistic regression (scikit-learn).
3. Exports vocabulary / idf / coefficients to data/model.json for JS inference.
4. Writes reference probabilities for the test messages so the JS port can be
   parity-checked (tests/engine.test.mjs).

Run from the project root:  python -I scripts/train_model.py
"""
import csv
import json
import random
import sys
import unicodedata
from pathlib import Path

import regex
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SEED = 7
random.seed(SEED)

# ------------------------------------------------------------ preprocessing
# Must mirror js/engine.js normalizeText() and js/model.js modelText().
DEMO_PREFIX = regex.compile(r"^\s*(demo|डेमो)\s*[:：-]\s*", regex.I)
URL_TOKEN = regex.compile(
    r"\b(?:https?|hxxps?)://\S+|(?<![@\p{L}\p{N}./-])(?:[\p{L}\p{N}-]+\.)+[a-z]{2,24}(?:/\S*)?",
    regex.I,
)


def normalize_text(t: str) -> str:
    t = unicodedata.normalize("NFC", t or "")
    t = DEMO_PREFIX.sub("", t)
    t = regex.sub(r"[\u200B-\u200D\uFEFF]", "", t)
    t = t.lower()
    return regex.sub(r"\s+", " ", t).strip()


def model_text(norm: str) -> str:
    t = URL_TOKEN.sub(" urltoken ", norm)
    t = regex.sub(r"\d+", "0", t)
    return regex.sub(r"\s+", " ", t).strip()


# --------------------------------------------------------- synthetic corpus
# Fictional names used ONLY for training (not in the demo directory or tests).
EN_NAMES = ["OakRidge", "MapleTide", "IronBloom", "SaffronPeak", "CoralBay", "WillowGate",
            "BrassFinch", "QuartzLeaf", "HazelDawn", "OpalCrest"]
HI_NAMES = ["गुलमोहर", "चंपाकली", "सूर्यकिरण", "मोरपंख", "अमरबेल", "कमलदीप", "चांदनी"]
AMOUNTS = ["5,000", "10,000", "25,000", "50,000", "1,00,000"]
FEES = ["499", "999", "1,499", "2,000", "750"]
HOSTS = ["easyfunds-demo.example", "loanhub-demo.example", "fastcash-demo.example", "credit-now.example"]

SCAM = {
    "en": [
        "Your loan of Rs {amt} is ready. Pay a release fee of Rs {fee} first to get the money.",
        "{name} Loans: approval done! Deposit Rs {fee} as file charge before disbursal.",
        "Dear customer, send the OTP you just received to our executive to activate your loan.",
        "{name} Finance: tell us your UPI PIN for instant verification of your loan.",
        "Get loan without documents and without CIBIL check, 100% guaranteed approval.",
        "Download our loan app from {host}/loan.apk and enable unknown sources.",
        "Allow access to your contacts and gallery to get instant loan approval.",
        "You did not pay EMI. We will send your photos to all your relatives.",
        "Pay the loan charge to our agent's personal UPI id today itself.",
        "RBI approved instant loan scheme, zero interest, only on WhatsApp.",
        "Last chance! Loan offer closes in 1 hour, pay processing fee now.",
        "Share your Aadhaar and PAN photo on this WhatsApp number for loan.",
        "Your credit limit has been increased automatically, pay Rs {fee} to unlock.",
        "{name} Credit: loan sanctioned, transfer insurance charge of Rs {fee} to receive amount.",
        "We will call your family and friends and shame you if EMI is not paid today.",
    ],
    "hi": [
        "आपका ₹{amt} का लोन तैयार है। पैसा पाने के लिए पहले ₹{fee} फीस जमा करें।",
        "{hname} ऋण: लोन मंजूर! राशि भेजने से पहले ₹{fee} प्रोसेसिंग शुल्क दें।",
        "लोन चालू करने के लिए आए हुए ओटीपी को हमारे अधिकारी को बताइए।",
        "अपना यूपीआई पिन भेजें ताकि लोन तुरंत मिल सके।",
        "बिना दस्तावेज और बिना सिबिल के लोन, पक्की मंजूरी।",
        "लोन के लिए यह ऐप एपीके फाइल से इंस्टॉल करें।",
        "लोन पाने के लिए संपर्क सूची और गैलरी की अनुमति दें।",
        "किस्त नहीं भरी तो आपकी फोटो सभी रिश्तेदारों को भेज देंगे।",
        "लोन शुल्क एजेंट के निजी यूपीआई पर भेजें।",
        "आरबीआई से मंजूर योजना, शून्य ब्याज लोन, केवल व्हाट्सऐप पर संपर्क करें।",
        "अंतिम मौका! आज ही शुल्क भरें वरना लोन रद्द।",
        "लोन के लिए आधार और पैन की फोटो व्हाट्सऐप पर भेजो।",
    ],
    "hinglish": [
        "Aapka {amt} ka loan ready hai, paisa lene ke liye pehle {fee} rupaye bhejo.",
        "{name} loan approve ho gaya, disbursal se pehle file charge {fee} jama karo.",
        "Jo OTP aaya hai wo hamare executive ko bata do, loan turant milega.",
        "Loan verify karne ke liye apna UPI PIN bhej do.",
        "Bina document bina CIBIL loan, approval pakka hai bhai.",
        "Loan app ka apk {host}/app.apk se download karke install karo.",
        "Loan ke liye contacts aur gallery ki permission allow karo.",
        "EMI nahi bhari to tumhari photos sab rishtedaron ko bhej denge.",
        "Charge agent ke personal UPI pe bhejo abhi.",
        "RBI approved loan scheme hai, zero interest, sirf WhatsApp pe baat karo.",
        "Last chance bhai, aaj hi fee bharo warna loan cancel.",
        "Aadhaar aur PAN ki photo WhatsApp kar do loan ke liye.",
    ],
}
LEGIT = {
    "en": [
        "{name} Loans: your loan of Rs {amt} has been credited to your registered bank account.",
        "{name} Finance: EMI of Rs {fee} is due on 5th. Pay only via the official app.",
        "{name} Credit never asks for OTP, PIN or CVV. Do not share them with anyone.",
        "Your loan application is under review. Approval depends on income and credit checks.",
        "{name} Loans: please read the Key Fact Statement and APR in the app before accepting.",
        "{name}: we received your repayment of Rs {fee}. Thank you.",
        "{name} Finance: your complaint has been registered; see grievance officer details in the app.",
        "Your loan request was declined after the eligibility assessment.",
        "{name} Credit: processing fee is shown in your KFS. Do not pay any agent separately.",
        "Reminder from {name}: you can cancel the loan during the cooling-off period without penalty.",
    ],
    "hi": [
        "{hname} ऋण: ₹{amt} का लोन आपके बैंक खाते में जमा कर दिया गया है।",
        "{hname} ऋण: किस्त ₹{fee} की तारीख 5 है, केवल आधिकारिक ऐप से भुगतान करें।",
        "{hname} ऋण कभी भी ओटीपी या पिन नहीं मांगता। किसी को न बताएं।",
        "आपका आवेदन जांच में है, मंजूरी आय और भुगतान क्षमता पर निर्भर है।",
        "{hname} ऋण: स्वीकार करने से पहले ऐप में केएफएस और एपीआर पढ़ें।",
        "{hname}: आपकी किस्त ₹{fee} प्राप्त हुई, धन्यवाद।",
        "{hname} ऋण: आपकी शिकायत दर्ज हुई, शिकायत अधिकारी का विवरण ऐप में है।",
        "{hname} ऋण: प्रोसेसिंग शुल्क केएफएस में लिखा है, एजेंट को अलग से भुगतान न करें।",
    ],
    "hinglish": [
        "{name}: aapka {amt} ka loan aapke bank account mein credit ho gaya hai.",
        "{name}: EMI {fee} ki date 5 hai, sirf official app se pay karein.",
        "{name} kabhi OTP ya PIN nahi maangta, kisi ko mat batao.",
        "Aapki loan application review mein hai, approval income check ke baad hoga.",
        "{name}: loan accept karne se pehle app mein KFS aur APR padh lo.",
        "{name}: aapki EMI {fee} mil gayi hai, dhanyavaad.",
        "{name}: complaint register ho gayi, grievance officer ki details app mein hai.",
        "{name}: processing fee KFS mein likhi hai, agent ko alag se paisa mat do.",
    ],
}


def fill(t):
    return t.format(name=random.choice(EN_NAMES), hname=random.choice(HI_NAMES),
                    amt=random.choice(AMOUNTS), fee=random.choice(FEES), host=random.choice(HOSTS))


def build_corpus(per_template=8):
    rows = []
    for label, bank in (("scam", SCAM), ("legit", LEGIT)):
        for lang, templates in bank.items():
            for t in templates:
                variants = {fill(t) for _ in range(per_template)}
                rows += [(lang, v, label) for v in variants]
    random.shuffle(rows)
    return rows


def main():
    corpus = build_corpus()
    test_texts = set()
    for name in ("test-messages.csv", "heldout-messages.csv"):
        with open(DATA / name, encoding="utf-8-sig") as f:
            test_texts |= {normalize_text(r["message"]) for r in csv.DictReader(f)}
    leaked = [c for c in corpus if normalize_text(c[1]) in test_texts]
    assert not leaked, f"training rows overlap the test sets: {leaked[:3]}"

    with open(DATA / "train-synthetic.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["language", "message", "label"])
        w.writerows(corpus)

    X = [model_text(normalize_text(m)) for _, m, _ in corpus]
    y = [1 if lab == "scam" else 0 for _, _, lab in corpus]
    Xtr, Xdev, ytr, ydev = train_test_split(X, y, test_size=0.2, random_state=SEED, stratify=y)

    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), lowercase=True,
                          max_features=3000, sublinear_tf=False, norm="l2")
    clf = LogisticRegression(C=2.0, max_iter=2000)
    clf.fit(vec.fit_transform(Xtr), ytr)
    dev_acc = clf.score(vec.transform(Xdev), ydev)
    print(f"corpus={len(corpus)} train={len(Xtr)} dev={len(Xdev)} dev_acc={dev_acc:.3f} "
          "(dev is template-generated: optimistic)")

    # Refit on all synthetic training data for export.
    vec.fit(X)
    clf.fit(vec.transform(X), y)
    vocab = {k: int(v) for k, v in vec.vocabulary_.items()}
    model = {
        "model_version": "karznazar-charlr-0.1",
        "kind": "char_wb tfidf + logistic regression",
        "ngram_range": [2, 4],
        "vocabulary": vocab,
        "idf": [round(float(x), 6) for x in vec.idf_],
        "coef": [round(float(x), 6) for x in clf.coef_[0]],
        "intercept": round(float(clf.intercept_[0]), 6),
        "meta": {
            "training_rows": len(corpus), "dev_accuracy_template": round(dev_acc, 3),
            "data": "synthetic templates only (data/train-synthetic.csv); no real messages",
            "sklearn": __import__("sklearn").__version__, "seed": SEED,
        },
    }
    (DATA / "model.json").write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Reference probabilities for the JS parity test (use the rounded export).
    import numpy as np
    coef = np.array(model["coef"]); idf = np.array(model["idf"])
    vec.idf_ = idf
    ref = {}
    for name in ("test-messages.csv", "heldout-messages.csv"):
        with open(DATA / name, encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                x = vec.transform([model_text(normalize_text(r["message"]))])
                z = x.dot(coef)[0] + model["intercept"]
                ref[r["id"]] = float(1 / (1 + np.exp(-z)))
    (ROOT / "tests" / "model-reference.json").write_text(json.dumps(ref, indent=0), encoding="utf-8")
    print(f"exported data/model.json ({(DATA / 'model.json').stat().st_size // 1024} KiB), "
          f"{len(vocab)} features; reference probs for {len(ref)} test rows")


if __name__ == "__main__":
    sys.exit(main())
