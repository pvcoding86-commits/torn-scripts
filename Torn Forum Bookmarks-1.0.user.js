// ==UserScript==
// @name         Torn Forum Bookmarks
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  Save forum threads and access them from a dropdown in the Torn top nav
// @author       You
// @match        https://www.torn.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // ─── STORAGE ─────────────────────────────────────────────────────────────────
  function getBookmarks() {
    try { return JSON.parse(GM_getValue('tfb_bookmarks', '[]')); }
    catch { return []; }
  }

  function saveBookmarks(bm) {
    GM_setValue('tfb_bookmarks', JSON.stringify(bm));
  }

  function addBookmark(title, url) {
    const bm = getBookmarks();
    if (bm.find(b => b.url === url)) return false; // already saved
    bm.unshift({ title: title.trim(), url, saved: Date.now() });
    saveBookmarks(bm);
    return true;
  }

  function removeBookmark(url) {
    saveBookmarks(getBookmarks().filter(b => b.url !== url));
  }

  function isBookmarked(url) {
    return !!getBookmarks().find(b => b.url === url);
  }

  // ─── HELPERS ─────────────────────────────────────────────────────────────────
  function log(...a) { console.log('[TFB]', ...a); }

  function currentThreadUrl() {
    // Normalise to just the thread param
    const m = location.href.match(/[?#&]t=(\d+)/);
    if (m) return `https://www.torn.com/forums.php#/p=threads&t=${m[1]}`;
    return null;
  }

  function getThreadTitle() {
    // Try various selectors for the thread title
    const selectors = [
      'h3.title', '.thread-title', '[class*="threadTitle"]',
      '[class*="title"] h3', '.forums-thread-title',
      'h1', 'h2', 'h3',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && el.textContent.trim().length > 3) return el.textContent.trim();
    }
    return document.title.replace(' | TORN', '').trim();
  }

  function isOnThread() {
    return location.href.includes('forums.php') &&
           /p=threads/.test(location.href) &&
           /t=\d+/.test(location.href);
  }

  // ─── STYLES ──────────────────────────────────────────────────────────────────
  const STYLES = `
    #tfb-nav-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      padding: 0 10px;
      height: 100%;
      color: #c0c0c0;
      font-size: 12px;
      font-weight: 600;
      border-left: 1px solid rgba(255,255,255,0.08);
      position: relative;
      user-select: none;
      white-space: nowrap;
      transition: background 0.15s;
    }
    #tfb-nav-btn:hover { background: rgba(255,255,255,0.07); color: #fff; }
    #tfb-nav-btn .tfb-icon { font-size: 14px; }
    #tfb-nav-btn .tfb-count {
      background: #c8a951;
      color: #111;
      font-size: 10px;
      font-weight: 700;
      border-radius: 8px;
      padding: 1px 5px;
      min-width: 16px;
      text-align: center;
      line-height: 14px;
    }

    #tfb-dropdown {
      display: none;
      position: absolute;
      top: 100%;
      right: 0;
      width: 340px;
      background: #1e1e1e;
      border: 1px solid #3a3a3a;
      border-top: 2px solid #c8a951;
      box-shadow: 0 6px 20px rgba(0,0,0,0.6);
      z-index: 99999;
      border-radius: 0 0 4px 4px;
      overflow: hidden;
    }
    #tfb-dropdown.open { display: block; }

    #tfb-dropdown-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 12px;
      background: #252525;
      border-bottom: 1px solid #333;
    }
    #tfb-dropdown-header span {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #c8a951;
    }
    #tfb-clear-all {
      font-size: 10px;
      color: #666;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 3px;
      border: 1px solid #444;
      background: none;
      transition: all 0.15s;
    }
    #tfb-clear-all:hover { color: #e05050; border-color: #e05050; }

    #tfb-list {
      max-height: 360px;
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: #444 #1e1e1e;
    }
    #tfb-list::-webkit-scrollbar { width: 4px; }
    #tfb-list::-webkit-scrollbar-track { background: #1e1e1e; }
    #tfb-list::-webkit-scrollbar-thumb { background: #444; border-radius: 2px; }

    .tfb-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 12px;
      border-bottom: 1px solid #2a2a2a;
      transition: background 0.1s;
    }
    .tfb-item:last-child { border-bottom: none; }
    .tfb-item:hover { background: #272727; }

    .tfb-item-link {
      flex: 1;
      color: #d0d0d0;
      font-size: 12px;
      text-decoration: none;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      line-height: 1.4;
    }
    .tfb-item-link:hover { color: #c8a951; }

    .tfb-item-remove {
      flex-shrink: 0;
      color: #555;
      cursor: pointer;
      font-size: 14px;
      line-height: 1;
      padding: 2px 4px;
      border-radius: 3px;
      transition: all 0.15s;
    }
    .tfb-item-remove:hover { color: #e05050; background: rgba(224,80,80,0.1); }

    #tfb-empty {
      padding: 20px 12px;
      text-align: center;
      color: #555;
      font-size: 12px;
      font-style: italic;
    }

    /* Save button on thread pages */
    #tfb-save-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      padding: 4px 12px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 3px;
      border: 1px solid #c8a951;
      background: transparent;
      color: #c8a951;
      transition: all 0.2s;
      margin-left: 8px;
      user-select: none;
    }
    #tfb-save-btn:hover { background: #c8a951; color: #111; }
    #tfb-save-btn.saved { border-color: #50c050; color: #50c050; }
    #tfb-save-btn.saved:hover { background: rgba(80,192,80,0.15); color: #50c050; }

    /* Toast notification */
    #tfb-toast {
      position: fixed;
      bottom: 24px;
      right: 24px;
      background: #1e1e1e;
      border: 1px solid #3a3a3a;
      border-left: 3px solid #c8a951;
      color: #ccc;
      font-size: 13px;
      padding: 10px 16px;
      border-radius: 4px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.5);
      z-index: 999999;
      opacity: 0;
      transform: translateY(8px);
      transition: all 0.25s ease;
      pointer-events: none;
      font-family: 'Segoe UI', sans-serif;
    }
    #tfb-toast.show { opacity: 1; transform: translateY(0); }
    #tfb-toast.success { border-left-color: #50c050; }
    #tfb-toast.removed { border-left-color: #e05050; }
  `;

  function injectStyles() {
    if (document.getElementById('tfb-styles')) return;
    const s = document.createElement('style');
    s.id = 'tfb-styles';
    s.textContent = STYLES;
    document.head.appendChild(s);
  }

  // ─── TOAST ───────────────────────────────────────────────────────────────────
  let toastTimer = null;
  function showToast(msg, type = '') {
    let toast = document.getElementById('tfb-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'tfb-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.className = type;
    requestAnimationFrame(() => toast.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
  }

  // ─── NAV DROPDOWN ────────────────────────────────────────────────────────────
  function renderDropdownList() {
    const list = document.getElementById('tfb-list');
    const countEl = document.querySelector('.tfb-count');
    if (!list) return;

    const bm = getBookmarks();
    if (countEl) countEl.textContent = bm.length;

    if (bm.length === 0) {
      list.innerHTML = '<div id="tfb-empty">No saved threads yet.<br>Browse a thread and click ★ Save.</div>';
      return;
    }

    list.innerHTML = bm.map(b => `
      <div class="tfb-item">
        <a class="tfb-item-link" href="${b.url}" title="${b.title}">${b.title}</a>
        <span class="tfb-item-remove" data-url="${b.url}" title="Remove">✕</span>
      </div>
    `).join('');

    list.querySelectorAll('.tfb-item-remove').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        removeBookmark(el.dataset.url);
        renderDropdownList();
        showToast('Bookmark removed', 'removed');
        // Update save button if we're on that thread
        updateSaveButton();
      });
    });
  }

  function injectNavButton() {
    if (document.getElementById('tfb-nav-btn')) return;

    // Find the top nav bar — look for the area with Wiki, Rules, Forums links
    // Torn's top bar has various selectors depending on version
    const navSelectors = [
      'nav', '.nav-bar', '.top-bar', '[class*="nav"]',
      'header', '#header', '.header',
    ];

    let navBar = null;
    for (const sel of navSelectors) {
      const els = document.querySelectorAll(sel);
      for (const el of els) {
        if (el.textContent.includes('Wiki') && el.textContent.includes('Forums')) {
          navBar = el;
          break;
        }
      }
      if (navBar) break;
    }

    // Fallback: find the element containing "Discord" and "Staff" links
    if (!navBar) {
      const allLinks = document.querySelectorAll('a');
      for (const a of allLinks) {
        if (a.textContent.trim() === 'Discord' || a.textContent.trim() === 'Forums') {
          navBar = a.closest('nav, header, div, ul') || a.parentElement;
          // Walk up until we find something wide
          let p = navBar?.parentElement;
          for (let i = 0; i < 5; i++) {
            if (!p) break;
            if (p.offsetWidth > 600) { navBar = p; break; }
            p = p.parentElement;
          }
          break;
        }
      }
    }

    if (!navBar) { log('Nav bar not found'); return false; }

    const btn = document.createElement('div');
    btn.id = 'tfb-nav-btn';
    btn.innerHTML = `
      <span class="tfb-icon">★</span>
      <span>Threads</span>
      <span class="tfb-count">0</span>
      <div id="tfb-dropdown">
        <div id="tfb-dropdown-header">
          <span>Saved Threads</span>
          <button id="tfb-clear-all">Clear all</button>
        </div>
        <div id="tfb-list"></div>
      </div>
    `;

    // Try to insert before the search bar or at the end of the nav
    const searchBar = navBar.querySelector('input[type="search"], input[placeholder*="search" i], [class*="search"]');
    if (searchBar) {
      const searchContainer = searchBar.closest('div, form, span') || searchBar;
      searchContainer.insertAdjacentElement('beforebegin', btn);
    } else {
      navBar.appendChild(btn);
    }

    log('Nav button injected');

    // Toggle dropdown
    btn.addEventListener('click', (e) => {
      if (e.target.closest('#tfb-dropdown')) return; // click inside dropdown
      const dd = document.getElementById('tfb-dropdown');
      dd.classList.toggle('open');
      if (dd.classList.contains('open')) renderDropdownList();
    });

    // Close on outside click
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#tfb-nav-btn')) {
        document.getElementById('tfb-dropdown')?.classList.remove('open');
      }
    });

    // Clear all
    document.getElementById('tfb-clear-all').addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('Remove all saved threads?')) {
        saveBookmarks([]);
        renderDropdownList();
        updateSaveButton();
        showToast('All bookmarks cleared', 'removed');
      }
    });

    renderDropdownList();
    return true;
  }

  // ─── SAVE BUTTON ON THREAD PAGES ─────────────────────────────────────────────
  function updateSaveButton() {
    const btn = document.getElementById('tfb-save-btn');
    if (!btn) return;
    const url = currentThreadUrl();
    if (!url) return;
    const saved = isBookmarked(url);
    btn.textContent = saved ? '★ Saved' : '★ Save Thread';
    btn.className = saved ? 'saved' : '';
    btn.title = saved ? 'Click to remove bookmark' : 'Save this thread to bookmarks';
  }

  function injectSaveButton() {
    if (!isOnThread()) return;
    if (document.getElementById('tfb-save-btn')) { updateSaveButton(); return; }

    let anchor = null;

    // From inspected HTML: <li class="subscribe" data-thread="...">
    anchor = document.querySelector('li.subscribe');

    // Fallback: find by subscribe-name span
    if (!anchor) {
      const span = document.querySelector('.subscribe-name');
      if (span) anchor = span.closest('li') || span.parentElement;
    }

    if (!anchor) { log('Save button anchor not found'); return false; }

    // Wrap button in a matching <li> so it fits the tab bar styling
    const li = document.createElement('li');
    li.id = 'tfb-save-li';
    li.style.cssText = 'display:inline-flex;align-items:center;cursor:pointer;';

    const btn = document.createElement('button');
    btn.id = 'tfb-save-btn';
    li.appendChild(btn);

    // Insert before the subscribe li
    anchor.insertAdjacentElement('beforebegin', li);

    btn.addEventListener('click', () => {
      const url = currentThreadUrl();
      if (!url) return;
      if (isBookmarked(url)) {
        removeBookmark(url);
        updateSaveButton();
        renderDropdownList();
        showToast('Thread removed from bookmarks', 'removed');
      } else {
        const title = getThreadTitle();
        addBookmark(title, url);
        updateSaveButton();
        renderDropdownList();
        showToast('★ Thread saved!', 'success');
      }
    });

    updateSaveButton();
    log('Save button injected next to Subscribe');
    return true;
  }

  // ─── INIT WITH RETRY ─────────────────────────────────────────────────────────
  let navInjected = false;

  function tryInjectNav() {
    if (navInjected && document.getElementById('tfb-nav-btn')) return;
    const ok = injectNavButton();
    if (ok) { navInjected = true; }
    else { setTimeout(tryInjectNav, 800); }
  }

  function tryInjectSave() {
    if (!isOnThread()) return;
    const ok = injectSaveButton();
    if (!ok) setTimeout(tryInjectSave, 800);
  }

  // Watch for SPA navigation (Torn is a React app)
  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      log('Navigation:', lastUrl);
      // Re-check save button on every navigation
      document.getElementById('tfb-save-btn')?.remove();
        document.getElementById('tfb-save-li')?.remove();
      setTimeout(tryInjectSave, 600);
      // Re-inject nav if it got wiped
      if (!document.getElementById('tfb-nav-btn')) {
        navInjected = false;
        setTimeout(tryInjectNav, 600);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  // Kick off
  injectStyles();
  setTimeout(tryInjectNav, 1000);
  setTimeout(tryInjectSave, 1000);
  setTimeout(tryInjectNav, 2500); // second attempt

})();