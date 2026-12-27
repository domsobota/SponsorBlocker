/**
 * @file Amazon Sponsor Blocker - Heuristics & Security Unit Test Suite
 * @description
 * Automated test suite verifying the precision of URL attribution matchers,
 * multilingual label regexes, input sanitizers, and resistance to ReDoS attacks.
 *
 * Execution:
 *   node test_detector.js
 *   npm test
 */

'use strict';

// -----------------------------------------------------------------------------
// Core Regular Expressions (Must match content.js definitions)
// -----------------------------------------------------------------------------
const SPONSORED_TEXT_REGEX = /^(sponsored|patrocinado|sponsoris[eé]|gesponsert|sponsorizzato|スポンサー|gesponsord|promoted|anzeige|patrocinat|sponsorowane|sponsrad|sponsorlu|برعاية|प्रायोजित)$/i;
const AD_URL_REGEX = /(\/slredirect\/|\/sspa\/click|\?adId=|&adId=|sp_csd=|adplacements)/i;

/**
 * Sanitization helper for numerical count messages (matches background.js logic)
 * @param {*} rawCount
 * @returns {number}
 */
function sanitizeCount(rawCount) {
  const num = Number(rawCount);
  return Number.isFinite(num) ? Math.max(0, Math.min(100000, Math.floor(num))) : 0;
}

/**
 * Text length guard helper (matches content.js guard)
 * @param {string} text
 * @returns {boolean}
 */
function isSponsoredTextGuarded(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length >= 25) return false;
  return SPONSORED_TEXT_REGEX.test(trimmed);
}

// -----------------------------------------------------------------------------
// Test Matrix Definition
// -----------------------------------------------------------------------------
const testCases = [
  // --- Category 1: URL Attribution Patterns (Positive Matches) ---
  {
    category: 'URL Detection',
    name: 'Sponsored SSPA click endpoint',
    fn: () => AD_URL_REGEX.test('/sspa/click?ie=UTF8&spc=MTo1...&url=%2FSony...'),
    expected: true
  },
  {
    category: 'URL Detection',
    name: 'Sponsored Picasso SLRedirect URL',
    fn: () => AD_URL_REGEX.test('/gp/slredirect/picassoRedirect.html/ref=pa_sp_atf...'),
    expected: true
  },
  {
    category: 'URL Detection',
    name: 'Sponsored adId query parameter (?adId=)',
    fn: () => AD_URL_REGEX.test('/Bose-QuietComfort-Headphones/dp/B0CCZ1L7J6?adId=200049182'),
    expected: true
  },
  {
    category: 'URL Detection',
    name: 'Sponsored adId query parameter (&adId=)',
    fn: () => AD_URL_REGEX.test('/item/dp/B08N5WRWNW?ref=sr_1_1&adId=987654321'),
    expected: true
  },
  {
    category: 'URL Detection',
    name: 'Sponsored Client-Side Descriptor token (sp_csd=)',
    fn: () => AD_URL_REGEX.test('/item/dp/B08N5WRWNW?sp_csd=d2lkZ2V0TmFtZT1zcF9hdGY'),
    expected: true
  },
  {
    category: 'URL Detection',
    name: 'Sponsored Ad Placements token',
    fn: () => AD_URL_REGEX.test('/gp/adplacements/handler.html?slot=center-1'),
    expected: true
  },

  // --- Category 2: Organic URLs (Negative Controls) ---
  {
    category: 'Organic URL Controls',
    name: 'Clean Organic Canonical Product Link',
    fn: () => AD_URL_REGEX.test('/Sony-WH-1000XM5-Canceling-Headphones/dp/B09XS7JWHH'),
    expected: false
  },
  {
    category: 'Organic URL Controls',
    name: 'Clean Organic Search Result with ref keyword',
    fn: () => AD_URL_REGEX.test('/s?k=laptop+stand&crid=2V&sprefix=laptop+stand'),
    expected: false
  },
  {
    category: 'Organic URL Controls',
    name: 'Clean Category Browse Node URL',
    fn: () => AD_URL_REGEX.test('/b?node=16225007011&ref=nav_em_all'),
    expected: false
  },
  {
    category: 'Organic URL Controls',
    name: 'Organic Cart & Checkout URL',
    fn: () => AD_URL_REGEX.test('/gp/cart/view.html?ref_=nav_cart'),
    expected: false
  },

  // --- Category 3: Multilingual Sponsored Labels ---
  {
    category: 'Multilingual Labels',
    name: 'English "Sponsored"',
    fn: () => isSponsoredTextGuarded('Sponsored'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'English lowercase "sponsored"',
    fn: () => isSponsoredTextGuarded('sponsored'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'English "Promoted"',
    fn: () => isSponsoredTextGuarded('Promoted'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Spanish "Patrocinado"',
    fn: () => isSponsoredTextGuarded('Patrocinado'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'German "Gesponsert"',
    fn: () => isSponsoredTextGuarded('Gesponsert'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'German "Anzeige"',
    fn: () => isSponsoredTextGuarded('Anzeige'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'French "Sponsorisé" (with acute accent)',
    fn: () => isSponsoredTextGuarded('Sponsorisé'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'French "Sponsorise" (without accent fallback)',
    fn: () => isSponsoredTextGuarded('Sponsorise'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Italian "Sponsorizzato"',
    fn: () => isSponsoredTextGuarded('Sponsorizzato'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Japanese "スポンサー"',
    fn: () => isSponsoredTextGuarded('スポンサー'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Dutch "Gesponsord"',
    fn: () => isSponsoredTextGuarded('Gesponsord'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Catalan "Patrocinat"',
    fn: () => isSponsoredTextGuarded('Patrocinat'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Polish "Sponsorowane"',
    fn: () => isSponsoredTextGuarded('Sponsorowane'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Swedish "Sponsrad"',
    fn: () => isSponsoredTextGuarded('Sponsrad'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Turkish "Sponsorlu"',
    fn: () => isSponsoredTextGuarded('Sponsorlu'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Arabic "برعاية"',
    fn: () => isSponsoredTextGuarded('برعاية'),
    expected: true
  },
  {
    category: 'Multilingual Labels',
    name: 'Hindi "प्रायोजित"',
    fn: () => isSponsoredTextGuarded('प्रायोजित'),
    expected: true
  },

  // --- Category 4: Organic Badges & Text (Negative Controls) ---
  {
    category: 'Organic Label Controls',
    name: 'Organic badge "Best Seller"',
    fn: () => isSponsoredTextGuarded('Best Seller'),
    expected: false
  },
  {
    category: 'Organic Label Controls',
    name: 'Organic badge "Climate Pledge Friendly"',
    fn: () => isSponsoredTextGuarded('Climate Pledge Friendly'),
    expected: false
  },
  {
    category: 'Organic Label Controls',
    name: 'Organic badge "Prime"',
    fn: () => isSponsoredTextGuarded('Prime'),
    expected: false
  },
  {
    category: 'Organic Label Controls',
    name: 'Organic badge "Overall Pick"',
    fn: () => isSponsoredTextGuarded('Overall Pick'),
    expected: false
  },
  {
    category: 'Organic Label Controls',
    name: 'Organic badge "Limited time deal"',
    fn: () => isSponsoredTextGuarded('Limited time deal'),
    expected: false
  },
  {
    category: 'Organic Label Controls',
    name: 'Organic badge "Save with coupon"',
    fn: () => isSponsoredTextGuarded('Save with coupon'),
    expected: false
  },

  // --- Category 5: Security Bounds & ReDoS Protection (CWE-1333) ---
  {
    category: 'Security & ReDoS Bounds',
    name: 'Overly long text (>25 chars) safely rejected by length guard',
    fn: () => isSponsoredTextGuarded('Sponsored by manufacturer brand corporate promotion team'),
    expected: false
  },
  {
    category: 'Security & ReDoS Bounds',
    name: 'Adversarial repeated character sequence timing guard',
    fn: () => {
      const adversarialStr = 's' + 'p'.repeat(500) + 'onsored';
      const start = Date.now();
      const res = isSponsoredTextGuarded(adversarialStr);
      const elapsed = Date.now() - start;
      return res === false && elapsed < 10; // Execution must take < 10ms
    },
    expected: true
  },

  // --- Category 6: Input Sanitization & Range Verification (CWE-20) ---
  {
    category: 'Input Sanitization',
    name: 'Normal integer passes unchanged',
    fn: () => sanitizeCount(42),
    expected: 42
  },
  {
    category: 'Input Sanitization',
    name: 'String integer converts cleanly',
    fn: () => sanitizeCount('12'),
    expected: 12
  },
  {
    category: 'Input Sanitization',
    name: 'Negative integers clamped to 0',
    fn: () => sanitizeCount(-50),
    expected: 0
  },
  {
    category: 'Input Sanitization',
    name: 'Excessive integers clamped to maximum upper bound (100,000)',
    fn: () => sanitizeCount(999999999),
    expected: 100000
  },
  {
    category: 'Input Sanitization',
    name: 'NaN / Null / Undefined / Non-numeric clamped to 0',
    fn: () => sanitizeCount(NaN) === 0 && sanitizeCount(null) === 0 && sanitizeCount('invalid') === 0,
    expected: true
  },

  // --- Category 7: Extension Integrity & Declarative Rules ---
  {
    category: 'Extension Integrity',
    name: 'manifest.json references valid Declarative Net Request ruleset',
    fn: () => {
      const fs = require('fs');
      const path = require('path');
      const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
      return manifest.manifest_version === 3 &&
             Array.isArray(manifest.permissions) &&
             manifest.permissions.includes('declarativeNetRequest') &&
             manifest.declarative_net_request &&
             manifest.declarative_net_request.rule_resources[0].path === 'rules.json';
    },
    expected: true
  },
  {
    category: 'Extension Integrity',
    name: 'rules.json contains valid blocking rules for ad systems',
    fn: () => {
      const fs = require('fs');
      const path = require('path');
      const rules = JSON.parse(fs.readFileSync(path.join(__dirname, 'rules.json'), 'utf8'));
      return Array.isArray(rules) &&
             rules.length >= 5 &&
             rules.every(r => r.id > 0 && r.action && r.action.type === 'block' && r.condition.urlFilter);
    },
    expected: true
  },
  {
    category: 'Extension Integrity',
    name: 'manifest.json contains 23 international Amazon marketplace match patterns',
    fn: () => {
      const fs = require('fs');
      const path = require('path');
      const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
      const matches = manifest.content_scripts[0].matches;
      return matches.length === 23 &&
             matches.some(m => m.includes('amazon.com.za')) &&
             matches.some(m => m.includes('amazon.ie'));
    },
    expected: true
  },
  {
    category: 'Extension Integrity',
    name: 'Keyboard shortcut toggle-blocker is configured in manifest',
    fn: () => {
      const fs = require('fs');
      const path = require('path');
      const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
      return Boolean(manifest.commands && manifest.commands['toggle-blocker']);
    },
    expected: true
  }
];

// -----------------------------------------------------------------------------
// Test Runner
// -----------------------------------------------------------------------------
console.log('=====================================================');
console.log(' Amazon Sponsor Blocker - Verification Test Suite');
console.log('=====================================================\n');

let failed = 0;
let currentCategory = '';

testCases.forEach((t, index) => {
  if (t.category !== currentCategory) {
    currentCategory = t.category;
    console.log(`\n[${currentCategory}]`);
  }

  let result;
  try {
    result = t.fn();
  } catch (err) {
    result = `EXCEPTION: ${err.message}`;
  }

  const passed = result === t.expected;
  if (passed) {
    console.log(`  ✓ [PASS] #${index + 1}: ${t.name}`);
  } else {
    console.error(`  ✗ [FAIL] #${index + 1}: ${t.name} (got: ${result}, expected: ${t.expected})`);
    failed++;
  }
});

console.log('\n-----------------------------------------------------');
if (failed > 0) {
  console.error(`❌ Suite Failed: ${failed} out of ${testCases.length} tests failed.`);
  process.exit(1);
} else {
  console.log(`✅ Suite Passed: All ${testCases.length} test assertions completed successfully!`);
  console.log('-----------------------------------------------------\n');
}
