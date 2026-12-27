/**
 * @file Amazon Sponsor Blocker - Background Service Worker
 * @module background
 * @description
 * Manages extension state, action badges, per-tab blocked counters, and cross-tab storage
 * synchronization within the Chrome Manifest V3 service worker lifecycle.
 *
 * Security & Reliability Considerations:
 * - CWE-20 (Improper Input Validation): Strict sender verification (`sender.id === chrome.runtime.id`)
 *   and payload type/range sanitization on all incoming runtime messages.
 * - CWE-400 (Resource Exhaustion): Per-tab counter cache is cleaned up via `chrome.tabs.onRemoved`
 *   to eliminate memory leaks across long browser sessions.
 * - Manifest V3 Lifecycle: Ephemeral execution model. State persisted in `chrome.storage.sync`
 *   with fast in-memory caching for active tab badges.
 */

'use strict';

/**
 * @typedef {Object} StorageSchema
 * @property {boolean} [asb_enabled=true] - Master kill-switch toggle.
 * @property {'hide'|'dim'} [asb_mode='hide'] - Visual display mode ('hide' or 'dim').
 * @property {number} [asb_total_blocked=0] - All-time cumulative counter of blocked elements.
 */

/**
 * In-memory cache mapping active tab IDs to their current blocked ad count.
 * Prevents excessive asynchronous storage reads on every DOM mutation.
 * @type {Map<number, number>}
 */
const tabBlockedCounts = new Map();

/**
 * Extension installation and upgrade lifecycle handler.
 * Establishes baseline default preferences if not previously configured.
 */
chrome.runtime.onInstalled.addListener(() => {
  // Set default emerald badge background color
  chrome.action.setBadgeBackgroundColor({ color: '#10B981' });

  // Initialize storage defaults safely without overwriting user preferences
  chrome.storage.sync.get(['asb_enabled', 'asb_mode', 'asb_total_blocked'], data => {
    /** @type {Partial<StorageSchema>} */
    const defaults = {};

    if (typeof data.asb_enabled !== 'boolean') {
      defaults.asb_enabled = true;
    }
    if (data.asb_mode !== 'hide' && data.asb_mode !== 'dim') {
      defaults.asb_mode = 'hide';
    }
    if (typeof data.asb_total_blocked !== 'number' || Number.isNaN(data.asb_total_blocked)) {
      defaults.asb_total_blocked = 0;
    }

    if (Object.keys(defaults).length > 0) {
      chrome.storage.sync.set(defaults);
    }
  });
});

/**
 * Message dispatcher and validator.
 * Listens for events dispatched from content scripts and popup controllers.
 *
 * @param {Object} message - Incoming message payload.
 * @param {string} message.type - Action identifier.
 * @param {chrome.runtime.MessageSender} sender - Information about the message origin.
 * @param {function(Object): void} sendResponse - Callback function for responding to the sender.
 * @returns {boolean} True if asynchronous response is pending; false otherwise.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // ---------------------------------------------------------------------------
  // Security Verification (CWE-20: Improper Input Validation)
  // Ensure message originated from this extension's internal runtime execution context.
  // ---------------------------------------------------------------------------
  if (!sender || sender.id !== chrome.runtime.id) {
    // Reject messages from unauthorized or external contexts
    return false;
  }

  // Defend against nullish or non-object payloads
  if (!message || typeof message !== 'object') {
    return false;
  }

  // ---------------------------------------------------------------------------
  // Action Handler: UPDATE_BADGE
  // Emitted by content.js whenever the count of detected sponsored elements changes.
  // ---------------------------------------------------------------------------
  if (message.type === 'UPDATE_BADGE' && sender.tab && typeof sender.tab.id === 'number') {
    const tabId = sender.tab.id;

    // Strict numerical sanitization: clamp between 0 and 100,000 per page to prevent overflow attacks
    const rawCount = Number(message.count);
    const count = Number.isFinite(rawCount) ? Math.max(0, Math.min(100000, Math.floor(rawCount))) : 0;
    const enabled = message.enabled !== false;

    // Compute differential to increment cumulative statistics safely
    const previousCount = tabBlockedCounts.get(tabId) || 0;
    const newlyBlocked = Math.max(0, count - previousCount);
    tabBlockedCounts.set(tabId, count);

    // Update Chrome Action Badge UI
    if (!enabled) {
      // Disabled state badge
      chrome.action.setBadgeText({ tabId, text: 'OFF' });
      chrome.action.setBadgeBackgroundColor({ tabId, color: '#64748B' }); // Slate 500
    } else if (count > 0) {
      // Active state badge showing blocked count (capped at 999+ for badge width constraints)
      chrome.action.setBadgeText({ tabId, text: count > 999 ? '999+' : String(count) });
      chrome.action.setBadgeBackgroundColor({ tabId, color: '#10B981' }); // Emerald 500
    } else {
      // Clean page (no sponsored items detected)
      chrome.action.setBadgeText({ tabId, text: '' });
    }

    // Persist newly blocked increment to global all-time analytics
    if (newlyBlocked > 0) {
      chrome.storage.sync.get(['asb_total_blocked'], data => {
        const currentTotal = Number(data.asb_total_blocked);
        const safeCurrent = Number.isFinite(currentTotal) && currentTotal >= 0 ? currentTotal : 0;
        chrome.storage.sync.set({ asb_total_blocked: safeCurrent + newlyBlocked });
      });
    }

    sendResponse({ success: true, count });
    return false; // Synchronous response completed
  }

  // ---------------------------------------------------------------------------
  // Action Handler: GET_TAB_COUNT
  // Emitted by popup.js as fallback when content script is not yet injected.
  // ---------------------------------------------------------------------------
  if (message.type === 'GET_TAB_COUNT' && typeof message.tabId === 'number') {
    const count = tabBlockedCounts.get(message.tabId) || 0;
    sendResponse({ count });
    return false; // Synchronous response completed
  }

  return false;
});

/**
 * Tab cleanup lifecycle listener.
 * Purges obsolete per-tab memory entries when tabs are closed.
 * Eliminates memory leaks in long-running browser sessions (CWE-400).
 */
chrome.tabs.onRemoved.addListener(tabId => {
  tabBlockedCounts.delete(tabId);
});

/**
 * Global Keyboard Shortcut Listener (Chrome Commands API).
 * Toggles master kill-switch via Alt+Shift+S instantly across all tabs.
 */
chrome.commands.onCommand.addListener(command => {
  if (command === 'toggle-blocker') {
    chrome.storage.sync.get(['asb_enabled'], data => {
      const current = typeof data.asb_enabled === 'boolean' ? data.asb_enabled : true;
      chrome.storage.sync.set({ asb_enabled: !current });
    });
  }
});

/**
 * Synchronizes action badge appearance immediately across all tabs when
 * the extension is toggled via keyboard shortcut or popup controller.
 */
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.asb_enabled) {
    const enabled = changes.asb_enabled.newValue !== false;
    chrome.tabs.query({}, tabs => {
      if (!tabs) return;
      tabs.forEach(tab => {
        if (!tab || typeof tab.id !== 'number') return;
        if (!enabled) {
          chrome.action.setBadgeText({ tabId: tab.id, text: 'OFF' });
          chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#64748B' });
        } else {
          const count = tabBlockedCounts.get(tab.id) || 0;
          if (count > 0) {
            chrome.action.setBadgeText({ tabId: tab.id, text: count > 999 ? '999+' : String(count) });
            chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#10B981' });
          } else {
            chrome.action.setBadgeText({ tabId: tab.id, text: '' });
          }
        }
      });
    });
  }
});
