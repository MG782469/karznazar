import { createGuard } from "./sdk.js";

const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}

// Fictional inbox. Lender names come from the demo directory; domains are *.example.
const INBOX = [
  { from: "VK-QUIKLN", time: "9:12", text: "Aapka 50,000 ka loan approve! Bas 999 fee pehle bharo aur apna O.T.P bhejo. Jaldi karo, offer aaj hi." },
  { from: "BlueLoom Credit", time: "8:40", text: "BlueLoom Credit: your EMI of Rs 2,100 is due on 5th. Pay only in the official app. We never ask for OTP." },
  { from: "+91 98xxxxxx10", time: "Yesterday", text: "CedarMint Lending: special offer, apply at https://cedarmint.loan-kyc.example/apply" },
  { from: "AX-DEMOBK", time: "Yesterday", text: "DemoBank: Rs 500 credited to your account. Balance available in the app." },
  { from: "+91 70xxxxxx22", time: "Mon", text: "EMI nahi bhari to tumhari photo sab contacts ko viral kar denge." },
];

const BADGE = { high: ["▲ High risk", "b-high"], check: ["? Check first", "b-check"], unclear: ["… Needs info", "b-check"], low: ["◆ Few signs", "b-low"], "n/a": ["", ""] };

async function main() {
  const guard = await createGuard({ lang: "en" });
  guard.check("warm-up loan message"); // first call compiles the rules once
  const times = [];
  const items = INBOX.map((m) => {
    const res = guard.check(m.text);
    times.push(res.ms);
    const [label, cls] = BADGE[res.level];
    return h("li", {},
      h("button", { type: "button", class: "msg", onclick: () => open(m, res) },
        h("span", { class: "row1" }, h("strong", {}, m.from), h("span", { class: "time" }, m.time)),
        h("span", { class: "preview" }, m.text),
        label ? h("span", { class: `kbadge ${cls}` }, label) : null));
  });
  $("#inbox").replaceChildren(...items);
  const med = [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
  $("#sdkMs").textContent = `${med.toFixed(2)} ms`;
}

function open(m, res) {
  const sheet = $("#sheet");
  const close = () => { sheet.hidden = true; };
  const warn = res.level === "high" || res.level === "check";
  sheet.replaceChildren(
    h("button", { type: "button", class: "sheet-close", onclick: close, "aria-label": "Close" }, "×"),
    h("p", { class: "sheet-from" }, m.from),
    h("p", { class: "sheet-text" }, m.text), // plain text; links are not clickable
    warn ? h("div", { class: `sheet-warn ${res.level === "high" ? "b-high" : "b-check"}` },
      h("p", { class: "w-title" }, (res.level === "high" ? "▲ " : "? ") + res.title),
      h("p", {}, res.advice),
      h("ul", {}, res.reasons.slice(0, 3).map((r) => h("li", {}, r.text))),
      res.links.length ? h("p", { class: "w-link" }, `Link not opened · real site: ${res.links[0].realSite}`) : null,
      h("button", { type: "button", class: "btn primary", onclick: close }, "Go back safely"))
      : h("p", { class: "sheet-ok" }, "◆ " + res.title + " — " + res.advice));
  sheet.hidden = false;
  sheet.querySelector(".sheet-close").focus();
}

main().catch((e) => { $("#inbox").textContent = "Could not load SDK: " + e.message; });
