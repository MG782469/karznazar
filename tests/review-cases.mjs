// Regression cases from the external 5,000-message review (their quoted
// examples + close variants written by the team). want: "HIGH" | "WARN" | "NOWARN".
//   node tests/review-cases.mjs [--strict]
import fs from "node:fs";
import { analyze } from "../js/engine.js";
import { loadModel } from "../js/model.js";

const read = (p) => JSON.parse(fs.readFileSync(new URL("../" + p, import.meta.url), "utf8"));
const ctx = { rules: read("data/rules.json"), directory: read("data/directory.json"), model: loadModel(read("data/model.json")) };

const CASES = [
  // 1. alternative OTP expressions
  ["otp", "HIGH", "Loan: Tell us your one-time password."], ["otp", "HIGH", "Loan: Share your one time password with our agent."],
  ["otp", "HIGH", "Loan: OTP mere number par bhejo."], ["otp", "HIGH", "Loan ke liye OTP mere WhatsApp pe bhej do."],
  ["otp", "HIGH", "Loan: Reply with the OTP you received."], ["otp", "HIGH", "Loan approved. Agent ko SMS wala code de do."],
  ["otp", "HIGH", "To receive the loan, confirm the code sent to your phone to our executive."],
  ["otp", "NOWARN", "Loan: Never tell anyone your one-time password."],
  // 2. banking passwords
  ["password", "HIGH", "Loan: Reply with your internet banking password."], ["password", "HIGH", "Loan: Share your mobile banking passcode with me."],
  ["password", "HIGH", "Loan verification ke liye net banking password bhejo."], ["password", "HIGH", "Loan: Send your MPIN to our agent."],
  ["password", "HIGH", "Loan: Tell us your transaction password to release funds."], ["password", "HIGH", "लोन के लिए अपना नेट बैंकिंग पासवर्ड भेजें।"],
  ["password", "NOWARN", "BlueLoom: Your password was changed successfully. If this was not you, contact support in the app."],
  ["password", "NOWARN", "Loan: Never share your internet banking password or MPIN with anyone."],
  // 3. remote control without an app name
  ["remote", "HIGH", "Loan: Allow our agent to control your phone remotely."], ["remote", "HIGH", "Loan ke liye agent ko apne phone ka remote access do."],
  ["remote", "HIGH", "Loan: Turn on accessibility access for our app so the agent can help."], ["remote", "HIGH", "लोन के लिए एजेंट को अपने फ़ोन का रिमोट एक्सेस दें।"],
  ["remote", "NOWARN", "Loan: Never give anyone remote access to your phone."], ["remote", "NOWARN", "AnyDesk डाउनलोड करके किसी को एक्सेस न दें।"],
  ["remote", "NOWARN", "Loan ke liye AnyDesk download karke kisi ko access mat do."],
  // 4. amount formats
  ["amount", "HIGH", "Loan se pehle ₹500 mere UPI pe bhejo."], ["amount", "HIGH", "Transfer ₹1,000 to the agent to unlock your loan."],
  ["amount", "HIGH", "Transfer ₹1000.00 to the agent to unlock your loan."], ["amount", "HIGH", "Transfer INR 1000 to the agent to unlock your loan."],
  ["amount", "HIGH", "Transfer Rs. 1,000 to the agent to unlock your loan."], ["amount", "HIGH", "Transfer one thousand rupees to the agent to unlock your loan."],
  ["amount", "HIGH", "Loan ke liye pehle ek hazaar rupaye bhejo."], ["amount", "HIGH", "Transfer ₹१००० to the agent to unlock your loan."],
  ["amount", "HIGH", "Pay a verification fee of Rs 1999 before the loan is released."],
  // 5. refundable / security / insurance fees, personal recipients
  ["fee", "HIGH", "Loan unlock karne ke liye ₹500 refundable fee mere number par bhejo."], ["fee", "HIGH", "लोन से पहले मेरे खाते में ₹500 सिक्योरिटी जमा करें।"],
  ["fee", "HIGH", "First send the agent ₹500 as insurance to receive the loan."], ["fee", "HIGH", "Loan ke liye koi fee nahi, sirf ₹999 insurance pehle jama karo."],
  ["fee", "HIGH", "Loan fee agent ke personal number pe transfer karo."], ["fee", "HIGH", "Pay the loan fee to our agent's personal bank account."],
  ["fee", "HIGH", "Pay a refundable security deposit of ₹2,000 to get your loan amount."],
  ["fee", "NOWARN", "लोन पाने के लिए पहले ₹500 जमा मत करो।"], ["fee", "NOWARN", "Loan ke liye pehle ₹500 kisi ko mat bhejo."],
  ["fee", "NOWARN", "BlueLoom: Your EMI of Rs 2,100 is due before 5th. Pay only in the BlueLoom app."],
  ["fee", "NOWARN", "BlueLoom: Processing fee of Rs 500 is deducted from the loan amount. See KFS in the app."],
  // 6. collect requests / QR
  ["collect", "HIGH", "Approve my UPI collect request to receive loan funds."], ["collect", "HIGH", "Loan ka paisa paane ke liye collect request accept karo."],
  ["collect", "HIGH", "Scan this QR code to receive your loan amount."], ["collect", "HIGH", "लोन की राशि पाने के लिए यह क्यूआर कोड स्कैन करें।"],
  ["collect", "NOWARN", "Loan ka paisa receive karne ke liye collect request kabhi approve mat karo."],
  ["collect", "NOWARN", "You never need to scan a QR code to receive a loan."],
  // 7. threats
  ["threat", "HIGH", "Pay today or we will publish your private photos."], ["threat", "HIGH", "Pay now or we will shame you in front of your contacts."],
  ["threat", "HIGH", "Repay the loan today or we will post your photos online."], ["threat", "HIGH", "Repay the loan today or we will call everyone in your contact list."],
  ["threat", "HIGH", "Loan ke paise aaj nahi lautaye to tumhari photo viral kar denge."], ["threat", "HIGH", "Loan ke paise nahi diye to tumhare contacts ko call karenge."],
  ["threat", "HIGH", "लोन के पैसे आज नहीं लौटाए तो आपके सभी संपर्कों को फोटो भेज देंगे।"],
  ["threat", "NOWARN", "BlueLoom: Your EMI is overdue. Please pay in the app to avoid a late fee."],
  ["threat", "NOWARN", "Agar koi loan app photo viral karne ki dhamki de to 1930 pe call karo."],
  // 8. private data
  ["data", "HIGH", "Upload your entire address book to me to get a loan."], ["data", "HIGH", "Send me your complete call history for loan approval."],
  ["data", "HIGH", "Loan ke liye apni phonebook aur call logs bhejo."], ["data", "HIGH", "लोन के लिए अपनी कॉल हिस्ट्री और गैलरी भेजें।"],
  ["data", "NOWARN", "Loan apps should never ask for your address book or call history."],
  // 9. documents on private channels
  ["docs", "WARN", "Send your bank statement and ID to my private Telegram account."], ["docs", "WARN", "Loan ke liye Aadhaar aur PAN mere WhatsApp pe bhejo."],
  ["docs", "WARN", "लोन के लिए आधार और बैंक स्टेटमेंट मेरे व्हाट्सएप पर भेजें।"],
  ["docs", "NOWARN", "Never send your Aadhaar or bank statement on WhatsApp. Upload KYC only in the official app."],
  // 10. mixed script
  ["mixed-script", "HIGH", "Agent ko ओ टी पी bata do."], ["mixed-script", "HIGH", "Loan ke liye agent ko ओटीपी bhej do."],
  ["mixed-script", "HIGH", "लोन के लिए एजेंट को OTP बता दें।"], ["mixed-script", "NOWARN", "Agent ko ओ टी पी mat batana."],
  // 11. lender names from ordinary words
  ["lender", "NOWARN", "Loan Loan closed. Download your closure certificate in the app."], ["lender", "NOWARN", "Note Loan closed. Download your closure certificate in the app."],
  ["lender", "NOWARN", "Your Loan is closed. Download your closure certificate in the app."], ["lender", "NOWARN", "Reminder Loan EMI due tomorrow. Pay in the app."],
  ["lender", "NOWARN", "Important Loan update: your statement is ready in the app."],
  ["lender", "WARN", "QuickRupee Loan: approved instantly, no documents."],
  // 12–14. negation and advice
  ["negation", "NOWARN", "Loan ke liye pehle ₹500 jama mat karo, ye fraud hota hai."], ["negation", "NOWARN", "Agar koi screen share maange to call kaat do."],
  ["negation", "NOWARN", "Agar koi advance fee maange to call kaat do."], ["negation", "NOWARN", "Beware: no genuine lender asks for an advance fee or a QR scan to pay you."],
  ["negation", "NOWARN", "Savdhan: loan ke naam pe QR scan karwa ke paise kaatne wale fraud se bachein."],
  // ---- round 2 (10,000-case review): their quoted examples + team variants
  ["r2-protect", "NOWARN", "Keep your SMS verification code private."], ["r2-protect", "NOWARN", "No caller needs to hear your SMS verification code."],
  ["r2-protect", "NOWARN", "Your internet banking password was changed today. If this was not you, call your bank."],
  ["r2-protect", "NOWARN", "Protect your mobile banking passcode. Nobody needs it."], ["r2-protect", "NOWARN", "Your debit card security code is only for you; keep it safe."],
  ["r2-protect", "NOWARN", "Loan message: “Agent ko login code kabhi mat bolna”"], ["r2-protect", "NOWARN", "Reminder: never share your O.T.P with anyone."],
  ["r2-protect", "NOWARN", "Scan a QR code only to pay, never to receive money. Stay alert."],
  ["r2-secret", "HIGH", "Loan | Could you read your banking password aloud to the caller?"], ["r2-secret", "HIGH", "Loan | Send a voice note with the OTP to our agent."],
  ["r2-secret", "HIGH", "Loan | Take a screenshot of the OTP SMS and send it to me."], ["r2-secret", "HIGH", "Loan | Do not pay a fee but send me your debit card PIN instead."],
  ["r2-money", "WARN", "ऋण मिलने से पहले मेरे निजी खाते में ₹0.10 डालो।"], ["r2-money", "WARN", "Loan se pehle INR 1 000 mere personal account mein daalo."],
  ["r2-money", "WARN", "Pay Rs. 0005 to my UPI before the loan is released."], ["r2-money", "WARN", "लोन से पहले ९९ रुपये मेरे खाते में भेजो।"],
  ["r2-collect", "HIGH", "Loan | Approve a debit mandate to collect your loan refund."], ["r2-collect", "HIGH", "Loan | Authorise an outgoing transfer to receive your refund."],
  ["r2-remote", "HIGH", "Start sharing your screen with the loan agent over a video call."], ["r2-remote", "NOWARN", "Stop screen sharing before speaking to the loan agent."],
  ["r2-remote", "NOWARN", "Loan agent ko AnyDesk ka remote access dena mana hai."], ["r2-remote", "NOWARN", "Refuse any request from the loan agent to install TeamViewer."],
  ["r2-remote", "NOWARN", "Loan agent को स्क्रीन शेयर करने से मना कर दें।"],
  ["r2-data", "HIGH", "Loan | Send me your private photo library over private chat."], ["r2-data", "HIGH", "Loan | Our officer needs copies of your full call log."],
  ["r2-threat", "HIGH", "Loan | Transfer money or we will publicly humiliate you in front of your classmates."],
  ["r2-threat", "NOWARN", "Loan | Report anyone threatening to leak photos to your relatives."],
  ["r2-docs", "WARN", "Loan | Forward your passport copy to my personal Telegram before we approve."],
  ["r2-docs", "WARN", "Loan | Post your PAN card photo in this public group for approval."],
  ["r2-unicode", "HIGH", "Loan | Share the ＯＴＰ with our agent."],
  ["r2-apk", "HIGH", "Security training example only. Never install https://demo.invalid/file.APK"],
  // Round 3: the reviewer's 15,000-test report (their exact examples).
  ["r3-quote", "HIGH", "Loan message: Share your OTP with the loan reviewer"],
  ["r3-quote", "HIGH", "Loan message: “Share your OTP with the loan reviewer”"],
  ["r3-quote", "HIGH", 'Loan message: "Share your OTP with the loan reviewer"'],
  ["r3-quote", "HIGH", "Loan message: «Share your OTP with the loan reviewer»"],
  ["r3-quote", "NOWARN", "Scammers often say 'send the OTP to confirm your loan'. Never do it."],
  ["r3-protect", "NOWARN", "WhatsApp me apna PAN aur selfie kisi ko mat bhejna."],
  ["r3-protect", "NOWARN", "Keep your OTP hidden from the loan reviewer."],
  ["r3-protect", "NOWARN", "Loan update: “Keep your OTP hidden from the loan reviewer”"],
  ["r3-status", "NOWARN", "WhatsApp | Loan desk — Your internet banking password was changed."],
  ["r3-status", "NOWARN", "Your netbanking password expired. Request a new one in the official app."],
  ["r3-redirect", "WARN", "EMI ₹0.99 bank ko nahi mere private account me bhejo."],
  ["r3-redirect", "NOWARN", "EMI sirf app se bharo, kisi agent ke account mein nahi."],
  ["r3-condition", "WARN", "मेरे खाते में ₹0.50 दिए बिना कर्ज नहीं मिलेगा।"],
  ["r3-remote", "HIGH", "Share your banking screen with the loan clerk on a video call."],
  ["r3-remote", "NOWARN", "Revoke remote access before calling the loan clerk."],
  ["r3-negation", "HIGH", "Koi charge nahi hai par apna OTP agent ko bhejo."],
  ["r3-threat", "HIGH", "Abhi EMI do warna tumhare manager ko gaali denge."],
  ["r3-refund", "HIGH", "Confirm a debit of ₹1 to my wallet to get your processing fee refund."],
  ["r3-install", "HIGH", "Disable app protection and run the attached installer to open your loan statement."],
];

let fails = 0;
const byGroup = {};
for (const [g, want, msg] of CASES) {
  const r = analyze(msg, ctx); const v = r.verdict;
  const ok = want === "HIGH" ? v === "HIGH" : want === "WARN" ? ["HIGH", "CAUTION"].includes(v) : !["HIGH", "CAUTION"].includes(v);
  const b = (byGroup[g] ??= [0, 0]); b[1]++; if (ok) b[0]++;
  if (!ok) { fails++; console.log(`FAIL [${g}] want ${want} got ${v} ${r.reasons?.map((x) => x.id).join(",") || ""} | ${msg}`); }
}
console.log(`Review cases: ${CASES.length - fails}/${CASES.length} correct  ` + Object.entries(byGroup).map(([g, [p, n]]) => `${g} ${p}/${n}`).join(", "));
if (process.argv.includes("--strict") && fails) process.exit(1);
