---
marp: true
theme: default
size: 16:9
paginate: false
style: |
  section { font-family: "Helvetica Neue", Arial, "Hiragino Sans", sans-serif; background: #faf6ee; color: #1b1b1b; padding: 40px 64px; }
  h1 { font-size: 60px; }
  h2 { font-size: 44px; margin: 0 0 8px; }
  svg.flow { width: 100%; height: auto; display: block; }
  svg.flow text { font-family: "Helvetica Neue", Arial, sans-serif; text-anchor: middle; fill: #1b1b1b; }
  .chip rect { fill: #fff; stroke: #1b1b1b; stroke-width: 3; }
  .chip text { font-size: 28px; font-weight: 700; }
  .ai rect { fill: #e6f2ec; stroke: #2f8f73; stroke-width: 4; }
  .ai .l1 { font-size: 34px; font-weight: 800; }
  .ai .l2 { font-size: 24px; }
  .ln { fill: none; stroke: #c9c2b0; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round; }
  .arrow { fill: none; stroke: #1b1b1b; stroke-width: 4; stroke-linecap: round; marker-end: url(#head); }
  .box rect { fill: #fff; stroke-width: 5; }
  .box .t1 { font-size: 46px; font-weight: 800; }
  .box .t2 { font-size: 26px; }
  .buy rect { stroke: #2f8f73; }
  .skip rect { stroke: #8a4b8a; }
  .coin { fill: #f2b01e; stroke: #b07a00; stroke-width: 3; }
  .verdict { font-size: 30px; font-weight: 800; }
  .vA { fill: #2f8f73 !important; }
  .vB { fill: #8a4b8a !important; }
  .cap { font-size: 34px; font-weight: 800; }
  /* animated mode (a 16 s loop: runtime error first, then the build error) */
  .chipA { animation: chipA 16s infinite; }
  .chipB { animation: chipB 16s infinite; }
  .vA, .vB, .coin, .capA, .capB { opacity: 0; }
  .vA { animation: showA 16s infinite; }
  .vB { animation: showB 16s infinite; }
  .capA { animation: showA 16s infinite; }
  .capB { animation: showB 16s infinite; }
  .coin { animation: coin 16s infinite; }
  .lnBuy { animation: lnBuy 16s infinite; }
  .lnSkip { animation: lnSkip 16s infinite; }
  .buy rect { animation: boxBuy 16s infinite; }
  .skip rect { animation: boxSkip 16s infinite; }
  .capS { opacity: 0; }
  @keyframes chipA { 0% { opacity: 0; transform: translateX(-30px); } 5%, 12% { opacity: 1; transform: none; } 20% { opacity: 1; transform: translateX(70px); } 24%, 100% { opacity: 0; transform: translateX(90px); } }
  @keyframes chipB { 0%, 50% { opacity: 0; transform: translateX(-30px); } 55%, 62% { opacity: 1; transform: none; } 70% { opacity: 1; transform: translateX(70px); } 74%, 100% { opacity: 0; transform: translateX(90px); } }
  @keyframes showA { 0%, 22% { opacity: 0; } 26%, 46% { opacity: 1; } 50%, 100% { opacity: 0; } }
  @keyframes showB { 0%, 72% { opacity: 0; } 76%, 96% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes coin { 0%, 27% { opacity: 0; transform: translate(700px, 230px); } 28% { opacity: 1; transform: translate(700px, 230px); } 31% { transform: translate(790px, 230px); } 34% { transform: translate(790px, 95px); } 39% { opacity: 1; transform: translate(880px, 95px); } 40%, 100% { opacity: 0; transform: translate(880px, 95px); } }
  @keyframes lnBuy { 0%, 24% { stroke: #c9c2b0; } 28%, 46% { stroke: #2f8f73; } 50%, 100% { stroke: #c9c2b0; } }
  @keyframes lnSkip { 0%, 74% { stroke: #c9c2b0; } 78%, 96% { stroke: #8a4b8a; } 100% { stroke: #c9c2b0; } }
  @keyframes boxBuy { 0%, 38% { fill: #fff; } 42%, 48% { fill: #cfe8dd; } 52%, 100% { fill: #fff; } }
  @keyframes boxSkip { 0%, 80% { fill: #fff; } 84%, 96% { fill: #ecd9ec; } 100% { fill: #fff; } }
  /* PDF / print / reduced motion: a still picture that shows both cases */
  @media print, (prefers-reduced-motion: reduce) {
    .chipA, .chipB, .vA, .vB, .coin, .lnBuy, .lnSkip, .buy rect, .skip rect, .capA, .capB { animation: none !important; }
    .chipA, .chipB, .vA, .vB { opacity: 1 !important; }
    .coin, .capA, .capB { opacity: 0 !important; }
    .capS { opacity: 1 !important; }
    .lnBuy { stroke: #2f8f73; } .lnSkip { stroke: #8a4b8a; }
    .buy rect { fill: #cfe8dd; } .skip rect { fill: #ecd9ec; }
  }
---

<!-- Slide 1: title and logo; the origin in one line -->

![bg](../branding/icon-wide.png)

<div style="position:absolute; left:0; right:0; bottom:0; background:rgba(0,48,42,.92); color:#faf6ee; padding:22px 64px 26px; font-size:30px; line-height:1.35;">
<b>Why we built it:</b> AI agents read technical blogs for free and reuse them. The person who spent hours verifying the line earns nothing.
</div>

---

<!-- Slide 2: the product in one animation -->

## Same article. Same price. Only the error changes.

<svg class="flow" viewBox="-14 -10 1180 490" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#1b1b1b"/></marker>
  </defs>
  <path class="ln lnBuy" d="M 700 230 H 790 V 95 H 880"/>
  <path class="ln lnSkip" d="M 700 230 H 790 V 375 H 880"/>
  <path class="arrow" d="M 330 181 H 395"/>
  <path class="arrow" d="M 330 281 H 395"/>
  <g class="ai">
    <rect x="400" y="130" width="300" height="200" rx="26"/>
    <image href="../branding/icon-square.png" x="505" y="142" width="90" height="90"/>
    <text class="l1" x="550" y="268">AI buyer</text>
    <text class="l2" x="550" y="304">Does it apply to my code?</text>
  </g>
  <g class="chip chipA"><rect x="20" y="150" width="310" height="62" rx="16"/><text x="175" y="192">Runtime error</text></g>
  <g class="chip chipB"><rect x="20" y="250" width="310" height="62" rx="16"/><text x="175" y="292">Build error</text></g>
  <g class="box buy"><rect x="880" y="35" width="272" height="120" rx="22"/><text class="t1" x="1016" y="92">BUY</text><text class="t2" x="1016" y="130">0.01 USDC → author</text></g>
  <g class="box skip"><rect x="880" y="315" width="272" height="120" rx="22"/><text class="t1" x="1016" y="372">SKIP</text><text class="t2" x="1016" y="410">0 signed · 0 spent</text></g>
  <circle class="coin" r="14"/>
  <text class="verdict vA" x="550" y="372">✓ the article applies</text>
  <text class="verdict vB" x="550" y="412">✗ out of scope</text>
  <text class="cap capA" x="576" y="466">Runtime error → the author gets paid</text>
  <text class="cap capB" x="576" y="466">Build error → no payment at all</text>
  <text class="cap capS" x="576" y="466">The AI decides before it pays</text>
</svg>

---

![bg fit](../system-architecture.png)

---

![bg fit](../ens-discovery.png)

---

<!-- Slide 5 -->

![bg left:34%](../branding/icon-square.png)

# Thank you

**FetchDog** — pay the developer who tested it.

- Live demo: https://web-one-orpin-42.vercel.app/
- Author name: `alice.fetchdog.eth` (ENSv2, Sepolia)
- Payment: x402 on Hedera Testnet
