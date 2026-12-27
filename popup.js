/**
 * @file Amazon Sponsor Blocker - Popup Controller
 * @module popup
 * @description
 * Coordinates user interface interactions, synchronizes extension settings with
 * `chrome.storage.sync`, and queries real-time metrics from the active Amazon tab.
 *
 * Security Considerations:
 * - CWE-79 (Cross-Site Scripting): Strictly utilizes `.textContent` for rendering dynamic numbers
 *   and status labels. Completely avoids `innerHTML` or `document.write()`.
 * - Defensive Message Passing: Checks `chrome.runtime.lastError` and provides seamless fallback
 *   to service worker memory cache when the content script is unreachable or page is loading.
 */

'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  // ---------------------------------------------------------------------------
  // DOM Element References
  // ---------------------------------------------------------------------------
  /** @type {HTMLInputElement} */
  const masterToggle = document.getElementById('masterToggle');
  /** @type {HTMLElement} */
  const statusPill = document.getElementById('statusPill');
  /** @type {HTMLInputElement} */
  const modeHide = document.getElementById('modeHide');
  /** @type {HTMLInputElement} */
  const modeDim = document.getElementById('modeDim');
  /** @type {HTMLLabelElement} */
  const modeHideLabel = document.getElementById('modeHideLabel');
  /** @type {HTMLLabelElement} */
  const modeDimLabel = document.getElementById('modeDimLabel');
  /** @type {HTMLElement} */
  const pageCountEl = document.getElementById('pageCount');
  /** @type {HTMLElement} */
  const totalCountEl = document.getElementById('totalCount');
  /** @type {HTMLButtonElement} */
  const reloadTabBtn = document.getElementById('reloadTabBtn');
  /** @type {HTMLButtonElement} */
  const resetStatsBtn = document.getElementById('resetStatsBtn');

  /**
   * Updates visual indicators, radio button states, and badge styling in the popup UI.
   *
   * @param {boolean} enabled - Whether the blocker is active.
   * @param {'hide'|'dim'} mode - The active display mode.
   * @returns {void}
   */
  function updateUI(enabled, mode) {
    if (enabled) {
      statusPill.textContent = 'Active';
      statusPill.classList.remove('paused');
    } else {
      statusPill.textContent = 'Paused';
      statusPill.classList.add('paused');
    }

    if (mode === 'dim') {
      modeDim.checked = true;
      modeDimLabel.classList.add('selected');
      modeHideLabel.classList.remove('selected');
    } else {
      modeHide.checked = true;
      modeHideLabel.classList.add('selected');
      modeDimLabel.classList.remove('selected');
    }
  }

  // ---------------------------------------------------------------------------
  // Initial State Hydration: Retrieve persisted preferences from chrome.storage.sync
  // ---------------------------------------------------------------------------
  chrome.storage.sync.get(['asb_enabled', 'asb_mode', 'asb_total_blocked'], data => {
    const enabled = typeof data.asb_enabled === 'boolean' ? data.asb_enabled : true;
    const mode = data.asb_mode === 'dim' ? 'dim' : 'hide';
    const totalBlocked = Number(data.asb_total_blocked);
    const safeTotal = Number.isFinite(totalBlocked) && totalBlocked >= 0 ? totalBlocked : 0;

    masterToggle.checked = enabled;
    totalCountEl.textContent = safeTotal.toLocaleString();
    updateUI(enabled, mode);
  });

  // ---------------------------------------------------------------------------
  // Active Tab Metrics Query: Communicate with content.js or background worker
  // ---------------------------------------------------------------------------
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    if (tabs && tabs[0] && typeof tabs[0].id === 'number') {
      const activeTabId = tabs[0].id;

      // Primary strategy: Query the content script directly via runtime message
      chrome.tabs.sendMessage(activeTabId, { type: 'GET_PAGE_STATS' }, response => {
        if (chrome.runtime.lastError || !response) {
          // Secondary fallback: Query the background service worker's per-tab cache
          chrome.runtime.sendMessage({ type: 'GET_TAB_COUNT', tabId: activeTabId }, bgResp => {
            if (bgResp && typeof bgResp.count === 'number') {
              pageCountEl.textContent = Number(bgResp.count).toLocaleString();
            } else {
              pageCountEl.textContent = '0';
            }
          });
        } else {
          const count = Number(response.count);
          pageCountEl.textContent = Number.isFinite(count) ? count.toLocaleString() : '0';
        }
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Event Listeners: Handle user interactions safely
  // ---------------------------------------------------------------------------

  // Master ON/OFF Switch
  masterToggle.addEventListener('change', () => {
    const enabled = masterToggle.checked;
    chrome.storage.sync.set({ asb_enabled: enabled });
    const currentMode = modeDim.checked ? 'dim' : 'hide';
    updateUI(enabled, currentMode);
  });

  // Display Mode: Completely Hide
  modeHide.addEventListener('change', () => {
    if (modeHide.checked) {
      chrome.storage.sync.set({ asb_mode: 'hide' });
      updateUI(masterToggle.checked, 'hide');
    }
  });

  // Display Mode: Ghost / Audit Mode
  modeDim.addEventListener('change', () => {
    if (modeDim.checked) {
      chrome.storage.sync.set({ asb_mode: 'dim' });
      updateUI(masterToggle.checked, 'dim');
    }
  });

  // Reload Active Tab Action
  reloadTabBtn.addEventListener('click', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
      if (tabs && tabs[0] && typeof tabs[0].id === 'number') {
        chrome.tabs.reload(tabs[0].id);
        window.close(); // Dismiss popup UI immediately
      }
    });
  });

  // Reset Cumulative Statistics Action
  resetStatsBtn.addEventListener('click', () => {
    if (confirm('Reset all-time blocked statistics counter?')) {
      chrome.storage.sync.set({ asb_total_blocked: 0 }, () => {
        totalCountEl.textContent = '0';
      });
    }
  });
});
