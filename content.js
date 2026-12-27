/**
 * @file Amazon Sponsor Blocker - Multi-Layered Content Script
 * @module content
 * @description
 * High-performance, zero-flicker sponsored item detector and ad blocker designed for
 * all 21 international Amazon storefronts.
 *
 * Architectural Detection Pipeline:
 * - Layer 1: Instant Declarative CSS Injection (`content.css` via `document_start`).
 *            Suppresses known ad layouts before JavaScript evaluation to eliminate layout shifts (CLS).
 * - Layer 2: Cel-Widget & Structural Layout Identifiers.
 *            Matches Amazon's native ad containers (`.AdHolder`, `sp-sponsored-result`, `.sbv-video-single-product`).
 * - Layer 3: Ad Attribution URL Token Scanning.
 *            Scans outbound hyperlinks for Amazon's monetized redirect endpoints (`/sspa/click`, `/slredirect/`, `sp_csd=`).
 *            This provides foolproof detection against obfuscated CSS class names or A/B tested DOM alterations.
 * - Layer 4: Multilingual ARIA & Microdata Text Heuristics.
 *            Matches internationalized localization labels across English, Spanish, German, French, Italian,
 *            Japanese, Portuguese, and Dutch.
 * - Layer 5: Detail Page Recommendation Carousels & Video Ad Eliminator.
 *            Removes sponsored carousels (`#sp_detail`, `.sp_hqp`) that clutter product specification pages.
 *
 * Security & Performance Principles:
 * - CWE-79 (Cross-Site Scripting): Zero use of `innerHTML`, `outerHTML`, or `eval()`.
 *   DOM operations are restricted to class toggling and attribute modifications.
 * - CWE-1333 (Regular Expression Denial of Service): Regex patterns are linear ($O(N)$),
 *   bounded, and protected by string-length guards (< 25 chars) to prevent ReDoS.
 * - CWE-400 (Resource Exhaustion / Event Loop Starvation): Debounced 45ms sliding window
 *   with `requestAnimationFrame` coalescing and $O(1)$ `WeakSet` memoization.
 */

(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Execution Guard: Prevent duplicate injection in nested sub-frames or re-injections
  // ---------------------------------------------------------------------------
  if (window.__ASB_INITIALIZED__) {
    return;
  }
  window.__ASB_INITIALIZED__ = true;

  /**
   * Extension runtime state configuration.
   * @type {{ enabled: boolean, mode: 'hide'|'dim' }}
   */
  const config = {
    enabled: true,
    mode: 'hide'
  };

  /**
   * Number of sponsored elements blocked on the current page.
   * @type {number}
   */
  let pageBlockedCount = 0;

  /**
   * WeakSet memoization cache storing references to already evaluated DOM elements.
   * Provides O(1) membership checks and automatically releases memory when Amazon's
   * virtual infinite scroller unmounts elements from the DOM (CWE-400 mitigation).
   * @type {WeakSet<Element>}
   */
  const processedElements = new WeakSet();

  /**
   * Multilingual sponsored badge text regex.
   * Covers:
   * - English: "Sponsored", "Promoted"
   * - Spanish: "Patrocinado"
   * - French: "Sponsorisé", "Sponsorise"
   * - German: "Gesponsert", "Anzeige"
   * - Italian: "Sponsorizzato"
   * - Japanese: "スポンサー"
   * - Dutch: "Gesponsord"
   * - Catalan: "Patrocinat"
   * - Polish: "Sponsorowane"
   * - Swedish: "Sponsrad"
   * - Turkish: "Sponsorlu"
   * - Arabic: "برعاية"
   * - Hindi: "प्रायोजित"
   *
   * Security: Linear $O(N)$ complexity; anchored at start and end.
   * @type {RegExp}
   */
  const SPONSORED_TEXT_REGEX = /^(sponsored|patrocinado|sponsoris[eé]|gesponsert|sponsorizzato|スポンサー|gesponsord|promoted|anzeige|patrocinat|sponsorowane|sponsrad|sponsorlu|برعاية|प्रायोजित)$/i;

  /**
   * Ad click tracking URL patterns that Amazon strictly uses for click monetization.
   * Matches:
   * - `/slredirect/`: Picasso redirect service for sponsored listings
   * - `/sspa/click`: Sponsored Products ad server click destination
   * - `adId=`: Unique advertisement campaign identifier parameter
   * - `sp_csd=`: Sponsored client-side descriptor token
   * - `adplacements`: Banner placement tracking token
   *
   * Security: Linear string alternation pattern without nested quantifiers.
   * @type {RegExp}
   */
  const AD_URL_REGEX = /(\/slredirect\/|\/sspa\/click|\?adId=|&adId=|sp_csd=|adplacements)/i;

  /**
   * Applies current configuration attributes to the root <html> element.
   * Drives instantaneous declarative CSS visibility rules without waiting for JS execution.
   * @returns {void}
   */
  function applyStateAttributes() {
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-asb-enabled', config.enabled ? 'true' : 'false');
    root.setAttribute('data-asb-mode', config.mode);
  }

  // Apply root state immediately upon document_start execution
  applyStateAttributes();

  /**
   * Synchronizes configuration preferences from Chrome's synchronized storage.
   * @returns {void}
   */
  function syncSettings() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(['asb_enabled', 'asb_mode'], result => {
        if (typeof result.asb_enabled === 'boolean') {
          config.enabled = result.asb_enabled;
        }
        if (result.asb_mode === 'hide' || result.asb_mode === 'dim') {
          config.mode = result.asb_mode;
        }
        applyStateAttributes();
        scheduleScan();
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Storage Event Listener: React immediately to changes made in the popup UI
  // ---------------------------------------------------------------------------
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'sync') {
        if (changes.asb_enabled && typeof changes.asb_enabled.newValue === 'boolean') {
          config.enabled = changes.asb_enabled.newValue;
        }
        if (changes.asb_mode && (changes.asb_mode.newValue === 'hide' || changes.asb_mode.newValue === 'dim')) {
          config.mode = changes.asb_mode.newValue;
        }
        applyStateAttributes();
        scheduleScan();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Runtime Message Listener: Respond to status queries or rescan triggers
  // ---------------------------------------------------------------------------
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      // Validate request object structure (CWE-20)
      if (!request || typeof request !== 'object') {
        return false;
      }

      if (request.type === 'GET_PAGE_STATS') {
        sendResponse({
          count: pageBlockedCount,
          enabled: config.enabled,
          mode: config.mode
        });
        return false; // Handled synchronously
      }

      if (request.type === 'RESCAN') {
        scanAndBlock();
        sendResponse({ count: pageBlockedCount });
        return false; // Handled synchronously
      }

      return false;
    });
  }

  /**
   * Notifies the background service worker of updated page statistics.
   * Updates tab badge text and increments cumulative statistics safely.
   * @returns {void}
   */
  function notifyBadgeUpdate() {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({
        type: 'UPDATE_BADGE',
        count: pageBlockedCount,
        enabled: config.enabled
      }).catch(() => {
        // Suppress benign disconnection errors when popup is closed or service worker sleeps
      });
    }
  }

  /**
   * Evaluates a DOM element through the 5-layer detection pipeline to determine
   * if it constitutes a sponsored listing, banner ad, or promoted carousel.
   *
   * @param {Element} card - The DOM element to evaluate.
   * @returns {boolean} True if the element matches sponsored heuristics; false otherwise.
   */
  function isElementSponsored(card) {
    // -------------------------------------------------------------------------
    // Layer 2: Explicit Amazon ad marker classes and data attributes
    // -------------------------------------------------------------------------
    if (
      card.classList.contains('AdHolder') ||
      card.matches('[data-component-type="sp-sponsored-result"]') ||
      card.matches('[data-component-type="s-editorial-recommendations"]') ||
      card.matches('[data-component-type="s-banner-metrics"]') ||
      card.matches('[data-component-type="s-sponsored-brand-card"]') ||
      card.matches('[data-component-type="s-brand-store-banner"]') ||
      card.matches('[data-component-type="sp-detail-carousel"]') ||
      card.matches('[data-ad-details]') ||
      card.matches('[cel_widget_id*="editorial-recommendations"]') ||
      card.matches('[data-cel-widget*="editorial-recommendations"]') ||
      card.classList.contains('s-sponsored-headline-banner') ||
      card.querySelector('.s-sponsored-headline-banner') ||
      card.querySelector('.puis-sponsored-label-text') ||
      card.querySelector('.s-sponsored-label-info-icon') ||
      card.querySelector('.s-sponsored-info-icon') ||
      card.querySelector('[data-cel-widget*="SPONSORED"]') ||
      card.querySelector('.adbl-sponsored')
    ) {
      return true;
    }

    // -------------------------------------------------------------------------
    // Layer 2 (cont.): Amazon sponsored brand video modules & ad metrics holders
    // -------------------------------------------------------------------------
    if (
      card.querySelector('.sbv-video-single-product') ||
      card.querySelector('.s-video-badge') ||
      card.matches('[data-component-type="s-ads-metrics"]')
    ) {
      return true;
    }

    // -------------------------------------------------------------------------
    // Layer 3: Ad Attribution Click Tracking URLs
    // Amazon routes sponsored item clicks through /sspa/click or /slredirect/
    // for ad impression and billing reconciliation. This check is impervious to CSS obfuscation.
    // -------------------------------------------------------------------------
    const links = card.querySelectorAll('a[href]');
    for (let i = 0; i < links.length; i++) {
      const href = links[i].getAttribute('href') || '';
      if (AD_URL_REGEX.test(href)) {
        return true;
      }
    }

    // -------------------------------------------------------------------------
    // Layer 4: Multilingual & ARIA attribute heuristics
    // Inspect accessibility labels rendered for screen readers.
    // -------------------------------------------------------------------------
    const ariaElements = card.querySelectorAll('[aria-label]');
    for (let i = 0; i < ariaElements.length; i++) {
      const label = ariaElements[i].getAttribute('aria-label') || '';
      if (SPONSORED_TEXT_REGEX.test(label.trim())) {
        return true;
      }
      if (/view\s+sponsored\s+information/i.test(label)) {
        return true;
      }
    }

    // -------------------------------------------------------------------------
    // Layer 4 (cont.): Text content scan on potential microdata spans
    // Length guard (< 25 chars) prevents ReDoS and avoids scanning full descriptions.
    // -------------------------------------------------------------------------
    const spans = card.querySelectorAll('.a-color-secondary, .a-size-mini, span[dir]');
    for (let i = 0; i < spans.length; i++) {
      const text = spans[i].textContent.trim();
      if (text.length > 0 && text.length < 25 && SPONSORED_TEXT_REGEX.test(text)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Applies blocking CSS class and tracking attributes to a verified sponsored element.
   *
   * @param {Element} element - The DOM element to block.
   * @returns {void}
   */
  function markAsBlocked(element) {
    if (!element.classList.contains('asb-sponsored-hidden')) {
      element.classList.add('asb-sponsored-hidden');
      element.setAttribute('data-asb-blocked', 'true');
      pageBlockedCount++;
    }
  }

  /**
   * Reverts blocking modifications on an element when the extension is toggled off.
   *
   * @param {Element} element - The DOM element to restore.
   * @returns {void}
   */
  function unmarkBlocked(element) {
    if (element.classList.contains('asb-sponsored-hidden')) {
      element.classList.remove('asb-sponsored-hidden');
      element.removeAttribute('data-asb-blocked');
    }
  }

  /**
   * Executes a full DOM traversal sweep against search result cards, ad widgets,
   * and product recommendation carousels.
   *
   * @returns {void}
   */
  function scanAndBlock() {
    // If extension is globally paused, restore visibility to all elements
    if (!config.enabled) {
      const allBlocked = document.querySelectorAll('.asb-sponsored-hidden');
      allBlocked.forEach(unmarkBlocked);
      pageBlockedCount = 0;
      notifyBadgeUpdate();
      return;
    }

    const previousCount = pageBlockedCount;

    // -------------------------------------------------------------------------
    // Sweep 1: Primary Search Result Cards
    // -------------------------------------------------------------------------
    const cards = document.querySelectorAll(
      '[data-component-type="s-search-result"], .s-result-item[data-asin]'
    );

    cards.forEach(card => {
      // Skip if previously inspected and confirmed sponsored
      if (processedElements.has(card)) {
        return;
      }

      if (isElementSponsored(card)) {
        markAsBlocked(card);
        processedElements.add(card);
      } else {
        // If the card has fully populated links and is organic, memoize it to avoid re-inspection
        if (card.querySelector('a[href]')) {
          processedElements.add(card);
        }
      }
    });

    // -------------------------------------------------------------------------
    // Sweep 2: Dedicated Top, Middle, and Bottom Ad Containers & Video Widgets
    // -------------------------------------------------------------------------
    const adWidgets = document.querySelectorAll([
      '[data-component-type="s-ads-metrics"]',
      '.AdHolder',
      '[cel_widget_id*="adplacements"]',
      '[cel_widget_id*="SPONSORED_PRODUCTS"]',
      '[data-component-type="sp-sponsored-result"]',
      '[data-component-type="s-editorial-recommendations"]',
      '[cel_widget_id*="editorial-recommendations"]',
      '[data-cel-widget*="editorial-recommendations"]',
      '.s-sponsored-headline-banner',
      '[data-component-type="s-banner-metrics"]',
      '[data-component-type="s-sponsored-brand-card"]',
      '[data-component-type="s-brand-store-banner"]',
      '#sp_detail',
      '#sp_detail2',
      '.sp_hqp',
      '#ape_Detail_hero-quick-promo_Desktop_iframe',
      '#dpx-btf-hlx-sponsored-products_feature_div',
      '.s-sponsored-product-carousel',
      '[data-component-type="sp-detail-carousel"]',
      'div[id*="sponsoredSearchBottom"]',
      'div[id*="sponsored-products"]',
      '.sbv-video-single-product'
    ].join(', '));

    adWidgets.forEach(widget => {
      if (!processedElements.has(widget)) {
        markAsBlocked(widget);
        processedElements.add(widget);
      }
    });

    // -------------------------------------------------------------------------
    // Sweep 3: Detail Page Carousels & Cross-Selling Modules (Layer 5)
    // -------------------------------------------------------------------------
    const carouselItems = document.querySelectorAll('[data-asin][class*="sp_"]');
    carouselItems.forEach(item => {
      if (!processedElements.has(item)) {
        markAsBlocked(item);
        processedElements.add(item);
      }
    });

    // Dispatch badge notification if count has changed
    if (pageBlockedCount !== previousCount) {
      notifyBadgeUpdate();
    }
  }

  // ---------------------------------------------------------------------------
  // Performance Optimization: Sliding Debounce Window + requestAnimationFrame
  // Eliminates event loop thrashing during fast user scrolling or pagination.
  // ---------------------------------------------------------------------------
  let scanScheduled = false;
  let debounceTimeout = null;

  /**
   * Schedules a debounced DOM scan synchronized with the browser's next animation frame.
   * @returns {void}
   */
  function scheduleScan() {
    if (debounceTimeout) {
      clearTimeout(debounceTimeout);
    }

    debounceTimeout = setTimeout(() => {
      if (!scanScheduled) {
        scanScheduled = true;
        window.requestAnimationFrame(() => {
          scanAndBlock();
          scanScheduled = false;
        });
      }
    }, 45); // 45ms window coalesces mutation bursts
  }

  // ---------------------------------------------------------------------------
  // MutationObserver: Intercept dynamic infinite scroll and pagination updates
  // ---------------------------------------------------------------------------
  const observer = new MutationObserver(mutations => {
    let shouldScan = false;

    for (let i = 0; i < mutations.length; i++) {
      const mut = mutations[i];

      // Only evaluate when elements are actually added to the DOM hierarchy
      if (mut.addedNodes.length > 0) {
        for (let j = 0; j < mut.addedNodes.length; j++) {
          const node = mut.addedNodes[j];
          if (node.nodeType === Node.ELEMENT_NODE) {
            // Bypass internal class additions triggered by our own script
            if (node.classList && node.classList.contains('asb-sponsored-hidden')) {
              continue;
            }
            shouldScan = true;
            break;
          }
        }
      }
      if (shouldScan) break;
    }

    if (shouldScan) {
      scheduleScan();
    }
  });

  /**
   * Initializes the DOM observer once document.body becomes ready.
   * @returns {void}
   */
  function initObserver() {
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true
      });
      scanAndBlock();
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        if (document.body) {
          observer.observe(document.body, {
            childList: true,
            subtree: true
          });
          scanAndBlock();
        }
      });
    }
  }

  // Initialize storage sync and DOM observer
  syncSettings();
  initObserver();

  // Secondary sweep after full window load catches delayed third-party script injections
  window.addEventListener('load', () => {
    scheduleScan();
  });

  // Listen for Single Page Application (SPA) navigation events (Amazon search refines / pagination)
  window.addEventListener('popstate', () => {
    scheduleScan();
  });
})();
