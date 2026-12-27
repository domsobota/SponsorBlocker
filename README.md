# Amazon Sponsor Blocker (Pro Edition v2.0)

A high-performance, security-hardened Google Chrome / Chromium & Firefox extension designed to eliminate sponsored product listings, brand video ads, editorial banners, and recommendation carousels across all 23 global Amazon marketplaces with zero visual flicker and network-level tracker suppression.

---

## 📄 Complete Architecture Review & Engineering Guide (PDF)
A comprehensive 7-page PDF manual complete with architecture diagrams, detection flowcharts, threat mitigations (CWE-20, CWE-400, CWE-1333), and verification playbooks is included in the repository:
👉 **[`Amazon_Sponsor_Blocker_Architecture_Review_and_Guide.pdf`](./Amazon_Sponsor_Blocker_Architecture_Review_and_Guide.pdf)**

Source files and vector diagrams are located under [`docs/`](./docs/).

---

## 🚀 Quick Start: Installation in Chrome / Chromium

1. Open Google Chrome, Brave, or Edge and navigate to:
   ```text
   chrome://extensions
   ```
2. In the top-right corner, toggle **Developer mode** to **ON**.
3. Click the **Load unpacked** button in the top-left toolbar.
4. Select the repository root folder (the folder containing `manifest.json`).
5. Click the puzzle icon (🧩) in the Chrome toolbar and **Pin (📌)** the **Amazon Sponsored Item Blocker** shield icon.
6. Navigate to `amazon.com` (or any international Amazon portal) and enjoy a clean, ad-free shopping experience!

---

## ⌨️ Keyboard Shortcuts

* **`Alt+Shift+S`** (Windows / Linux / macOS): Toggle the ad blocker **ON / OFF** globally across all open Amazon tabs instantaneously without opening the popup UI.

---

## ⚡ Key Features & Multi-Layer Defense

- **Layer 0 — Network Tracker Suppression (`rules.json` via `declarativeNetRequest`):**
  Blocks requests to `*.amazon-adsystem.com`, ad telemetry endpoints, and impression beacons before they transmit across the network.
- **Layer 1 — Zero-Flicker Declarative CSS (`content.css` at `document_start`):**
  Collapses static ad containers, editorial recommendation blocks, and banner metric slots before JavaScript executes, eliminating Cumulative Layout Shift (CLS).
- **Layer 2 — Structural & Brand Widget Detection (`content.js`):**
  Matches cel-widgets, editorial recommendations, brand search banners (`.s-sponsored-headline-banner`), and video ads (`.sbv-video-single-product`).
- **Layer 3 — Ad Attribution URL Token Scanning:**
  Inspects link destinations for `/sspa/click`, `/slredirect/`, `adId=`, and `sp_csd=` parameters—immune to CSS class obfuscation or DOM changes.
- **Layer 4 — Multilingual ARIA & Microdata Heuristics:**
  Supports 13 international languages: English, Spanish, German, French, Italian, Japanese, Portuguese, Dutch, Catalan, Polish, Swedish, Turkish, Arabic, and Hindi.
- **Layer 5 — Detail-Page Carousel & Cross-Sell Eliminator:**
  Cleans product detail pages by removing promoted carousels (`#sp_detail`, `#sp_detail2`, `.sp_hqp`, `#dpx-btf-hlx-sponsored-products_feature_div`).
- **60 FPS Debounced Event Loop:**
  Sliding 45ms window synchronized with `requestAnimationFrame` and $O(1)$ `WeakSet` memoization to prevent event-loop starvation during fast scrolling.
- **Interactive Popup Controller (`popup.html`):**
  - Master ON/OFF toggle switch.
  - **Hide Completely** vs. **Ghost / Audit Mode** (dims blocked items with red dashed outlines and an audit ribbon for QA).
  - Live page block count & persistent all-time cumulative block counter.
- **Security Hardened & CWE Mitigated:**
  - Strict message sender validation (`sender.id === chrome.runtime.id`, CWE-20).
  - Automatic tab cleanup memory guards (`chrome.tabs.onRemoved`, CWE-400).
  - Bounded, linear regexes with string length limits resisting ReDoS (CWE-1333).
  - 100% Client-Side Privacy: zero analytics, zero external network requests, zero data collection.

---

## 🌍 Supported Marketplaces (23 Global Portals)

| Region | Storefronts |
|---|---|
| **Americas** | United States (`.com`), Canada (`.ca`), Mexico (`.com.mx`), Brazil (`.com.br`) |
| **Europe** | United Kingdom (`.co.uk`), Germany (`.de`), France (`.fr`), Spain (`.es`), Italy (`.it`), Netherlands (`.nl`), Sweden (`.se`), Poland (`.pl`), Belgium (`.com.be`), Ireland (`.ie`) |
| **Asia-Pacific** | Japan (`.co.jp`), India (`.in`), Australia (`.com.au`), Singapore (`.sg`) |
| **Middle East & Africa** | United Arab Emirates (`.ae`), Saudi Arabia (`.sa`), Egypt (`.eg`), Turkey (`.com.tr`), South Africa (`.com.za`) |

---

## 🧪 Running Automated Unit Tests

Run the full verification suite (44 automated test assertions covering URL attribution, multilingual labels, sanitizers, ReDoS bounds, and manifest integrity):
```bash
npm test
```
or directly via Node.js:
```bash
node test_detector.js
```

---

## 📦 Web Store Packaging

Generate a clean, production-ready `.zip` archive ready for submission to the Chrome Web Store, Edge Add-ons, or Firefox AMO:
```bash
npm run package
```
The output package will be generated at `dist/amazon-sponsor-blocker-v2.0.0.zip`.

---

## 🛠 Recompiling Documentation

To rebuild the architectural PDF manual from source using [Typst](https://typst.app/):
```bash
npm run docs:build
```
