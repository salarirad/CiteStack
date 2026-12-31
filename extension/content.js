// Lives on the Google Docs page: shortcut, menus, and where the box appears.
(() => {
  if (window.__citebox) return;
  window.__citebox = true;
  const EXT = chrome.runtime.getURL('').replace(/\/$/, '');
  const isMac = /Mac/.test(navigator.platform);
  const KEYS = isMac ? '⌥⌘P' : 'Ctrl+Alt+P';
  const ITEMS = [
    ['cite', 'Insert citation', KEYS],
    ['drawer', 'Open sidebar', ''],
    ['format', 'Format citations', ''],
    ['style', 'Citation style…', ''],
    ['list', 'Edit citations…', ''],
    ['scan', 'Link typed citations…', ''],
    ['here', 'Put reference list here', ''],
    ['strip', 'Remove citation links…', ''],
    ['library', 'Open library', ''],
    ['settings', 'Settings', '']
  ];
  let host, frame, lastClick = null;       // the box at the cursor
  let side = null, sideFrame = null, sideCtx = ''; // the drawer on the right

  // ---- where is the cursor ----
  function caretBox() {
    const seen = [];
    for (const c of document.querySelectorAll('.kix-cursor')) {
      const caret = c.querySelector('.kix-cursor-caret') || c;
      const r = caret.getBoundingClientRect();
      if (r.height < 4 || r.bottom < 0 || r.top > innerHeight) continue;
      const name = c.querySelector('.kix-cursor-name');
      seen.push({ r, mine: !(name && name.textContent.trim()) });
    }
    const hit = seen.find((s) => s.mine);
    return hit ? { left: hit.r.left, top: hit.r.top, bottom: hit.r.bottom } : null;
  }
  function caretRect() {
    const c = caretBox(); if (c) return c;
    if (lastClick) return { left: lastClick.x, top: lastClick.y - 10, bottom: lastClick.y + 10 };
    return { left: innerWidth / 2 - 230, top: innerHeight / 4, bottom: innerHeight / 4 };
  }
  document.addEventListener('mousedown', (e) => {
    if (e.target.closest && e.target.closest('.kix-appview-editor')) lastClick = { x: e.clientX, y: e.clientY };
    // A click that misses because the box just changed size should not close it.
    if (host && e.target !== host && performance.now() - host._moved > 500) close(false);
  }, true);

  // ---- the box ----
  function docInfo() {
    const id = (location.pathname.match(/\/document\/(?:u\/\d+\/)?d\/([^/]+)/) || [])[1];
    const user = (location.pathname.match(/\/u\/(\d+)\//) || [])[1] || '';
    const tab = new URL(location.href).searchParams.get('tab') || '';
    return { docId: id, authuser: user, tab };
  }
  function open(mode, url, where) {
    const at = where || caretRect();
    close(false);
    host = document.createElement('div');
    host.id = 'citebox-panel';
    host.style.cssText = 'position:fixed;z-index:2147483000;width:460px;height:64px;border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 8px 30px rgba(20,30,40,.24),0 0 0 1px rgba(20,30,40,.12)';
    frame = document.createElement('iframe');
    frame.style.cssText = 'border:0;width:100%;height:100%;display:block;color-scheme:light';
    frame.src = EXT + '/panel.html';
    frame.allow = 'clipboard-write';
    const start = { type: 'start', mode, url, ...docInfo() };
    // A clicked citation shows its card but leaves the keyboard with the Doc.
    frame.addEventListener('load', () => { if (!frame) return; if (mode !== 'card') frame.focus(); frame.contentWindow.postMessage(start, EXT); });
    host.appendChild(frame);
    document.body.appendChild(host);
    host._at = at;
    host._moved = 0;
    host._card = mode === 'card' ? url : null;
    place(64);
  }
  function place(h) {
    if (!host) return;
    const at = host._at, w = 460;
    h = Math.min(h, innerHeight - 24);
    let top = at.bottom + 8;
    if (top + Math.max(h, 330) > innerHeight - 8) {
      top = at.top - 8 - h > 8 && at.top > innerHeight / 2 ? at.top - 8 - h : Math.max(8, innerHeight - h - 12);
    }
    host.style.left = Math.min(Math.max(8, at.left - 12), innerWidth - w - 12) + 'px';
    host.style.top = top + 'px';
    if (host.style.height !== h + 'px') host._moved = performance.now();
    host.style.height = h + 'px';
  }
  function close(refocus) {
    if (host) host.remove();
    host = frame = null;
    if (refocus) focusDoc();
  }
  // ---- clicking a citation ----
  // Google Docs shows its own small link bubble when you click a link. If that link is one of ours, open its card there.
  function clickedCitation(x, y) {
    for (const a of document.querySelectorAll('a[href*="cite"]')) {
      let u = a.getAttribute('href') || '';
      const wrapped = u.match(/[?&](?:q|url)=([^&]+)/);
      if (wrapped && !/#cite=/.test(u)) { try { u = decodeURIComponent(wrapped[1]); } catch (e) { continue; } }
      const m = u.match(/^https?:.*#cite=[\w-]+$/);
      if (!m) continue;
      const r = a.getBoundingClientRect();
      if (r.width && r.height && x > r.left - 420 && x < r.right + 420 && Math.abs((r.top + r.bottom) / 2 - y) < 170) return u;
    }
    return null;
  }
  let watch = 0, down = null, cardOff = false;
  chrome.storage.local.get('cardOff').then((v) => { cardOff = !!v.cardOff; });
  chrome.storage.onChanged.addListener((c) => { if (c.cardOff) cardOff = !!c.cardOff.newValue; });
  document.addEventListener('mousedown', (e) => { clearTimeout(watch); down = e.button === 0 && e.target.closest && e.target.closest('.kix-appview-editor') ? { x: e.clientX, y: e.clientY } : null; }, true);
  document.addEventListener('mouseup', (e) => {
    if (!down || cardOff || e.detail > 1 || e.shiftKey || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const { x, y } = down; let tries = 0;
    const check = () => {
      const u = clickedCitation(x, y);
      if (u) return open('card', u, { left: x - 30, top: y - 14, bottom: y + 14 });
      if (++tries < 12) watch = setTimeout(check, 100);
    };
    watch = setTimeout(check, 180); // gives the bubble of a previous click time to go
  }, true);
  // Typing in the Doc puts the card away.
  function onType(e) { clearTimeout(watch); if (host && host._card && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) close(false); }

  // ---- bookmark flags ----
  // Google shows a blue flag for every bookmark. In Docs where CiteStack uses them they are hidden on this
  // screen, unless you ask to see them. The bookmarks themselves stay, and so do the jumps.
  const plain = document.createElement('style');
  plain.id = 'citebox-flags';
  plain.textContent = '[class*="bookmarkContextualToolbarIcon"]{display:none!important}';
  let flagsAt = '';
  async function flags() {
    const { docId, tab } = docInfo(), key = 'spots:' + docId + ':' + (tab || 't.0');
    flagsAt = key;
    let v; try { v = await chrome.storage.local.get([key, 'flags']); } catch (e) { return; } // the extension was updated
    if (flagsAt !== key) return;
    if (v[key] && !v.flags) document.documentElement.appendChild(plain); else plain.remove();
  }
  flags();
  chrome.storage.onChanged.addListener((c) => { if (Object.keys(c).some((k) => k === 'flags' || k.startsWith('spots:'))) flags(); });

  // ---- the drawer ----
  function openDrawer(mode) {
    close(false);
    if (side) { sideFrame.contentWindow.postMessage({ type: 'go', mode, ...docInfo() }, EXT); return; }
    side = document.createElement('div');
    side.id = 'citebox-drawer';
    side.style.cssText = 'position:fixed;right:0;bottom:0;width:' + fitWidth(sideWidth) + 'px;z-index:1000;background:#fff;box-shadow:-1px 0 0 #d5ddd9,-8px 0 24px rgba(20,30,40,.12);border-radius:12px 0 0 0;overflow:hidden';
    sideFrame = document.createElement('iframe');
    sideFrame.title = 'CiteStack sidebar';
    sideFrame.style.cssText = 'border:0;width:100%;height:100%;display:block;color-scheme:light';
    sideFrame.allow = 'clipboard-write';
    sideFrame.src = EXT + '/panel.html';
    let first = mode;
    // Also fires when the drawer comes back from its settings page.
    sideFrame.addEventListener('load', () => { if (!sideFrame) return; sideCtx = JSON.stringify(docInfo()); sideFrame.contentWindow.postMessage({ type: 'start', drawer: true, mode: first, ...docInfo() }, EXT); first = 'drawer'; });
    side.appendChild(sideFrame);
    side.appendChild(grip());
    document.body.appendChild(side);
    placeDrawer();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) side.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    // Stay under Google's own menus and dialogs, unless something in the page would hide the drawer.
    setTimeout(() => {
      if (!side) return;
      const r = side.getBoundingClientRect();
      const seen = [0.2, 0.5, 0.8].every((k) => side.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height * k)) && side.contains(document.elementFromPoint(r.right - 12, r.top + r.height * k)));
      if (!seen) side.style.zIndex = 2147482000;
    }, 400);
  }
  // The left edge drags. The width is remembered, for every Doc.
  const WIDE = 340;
  let sideWidth = WIDE;
  chrome.storage.local.get('sideWidth').then((v) => { sideWidth = v.sideWidth || WIDE; if (side) side.style.width = fitWidth(sideWidth) + 'px'; });
  function fitWidth(w) { return Math.round(Math.max(280, Math.min(w, 760, innerWidth * 0.6))); }
  function grip() {
    const g = document.createElement('div'), line = document.createElement('div');
    g.id = 'citebox-grip'; g.tabIndex = 0; g.title = 'Drag to resize. Double-click for the usual width.';
    g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', 'vertical'); g.setAttribute('aria-label', 'Sidebar width');
    g.style.cssText = 'position:absolute;left:0;top:0;bottom:0;width:9px;cursor:col-resize;touch-action:none;outline:0';
    line.style.cssText = 'position:absolute;left:0;top:0;bottom:0;width:3px;background:#1f5f4a;opacity:0;transition:opacity .12s';
    g.appendChild(line);
    let from = null, over = false;
    const lit = () => { line.style.opacity = over || from || document.activeElement === g ? 1 : 0; };
    const set = (w, keep) => { w = fitWidth(w); side.style.width = w + 'px'; g.setAttribute('aria-valuenow', w); if (keep) { sideWidth = w; chrome.storage.local.set({ sideWidth: w }); } };
    g.addEventListener('pointerenter', () => { over = true; lit(); }); g.addEventListener('pointerleave', () => { over = false; lit(); });
    g.addEventListener('focus', lit); g.addEventListener('blur', lit);
    g.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); from = { x: e.clientX, w: side.offsetWidth }; sideFrame.style.pointerEvents = 'none'; g.setPointerCapture(e.pointerId); lit(); });
    g.addEventListener('pointermove', (e) => { if (from) set(from.w + from.x - e.clientX); });
    const end = () => { if (!from) return; from = null; if (!side) return; sideFrame.style.pointerEvents = ''; set(side.offsetWidth, true); lit(); };
    g.addEventListener('pointerup', end); g.addEventListener('lostpointercapture', end);
    g.addEventListener('dblclick', () => set(WIDE, true));
    g.addEventListener('keydown', (e) => { const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); set(side.offsetWidth + d, true); });
    return g;
  }
  function placeDrawer() {
    if (!side) return;
    if (side.offsetWidth !== fitWidth(sideWidth) && !side.querySelector('#citebox-grip:active')) side.style.width = fitWidth(sideWidth) + 'px';
    const ed = document.querySelector('.kix-appview-editor'), top = ed ? ed.getBoundingClientRect().top : 0;
    side.style.top = Math.max(0, Math.min(top, innerHeight / 3)) + 'px';
    const now = JSON.stringify(docInfo());
    if (sideCtx && now !== sideCtx) { sideCtx = now; sideFrame.contentWindow.postMessage({ type: 'go', mode: 'drawer', moved: true, ...docInfo() }, EXT); }
  }
  function closeDrawer() {
    if (side) side.remove();
    side = sideFrame = null; sideCtx = '';
    focusDoc();
  }
  window.addEventListener('resize', placeDrawer);

  function focusDoc() {
    const f = document.querySelector('iframe.docs-texteventtarget-iframe');
    if (!f) return;
    f.contentWindow.focus();
    const t = f.contentDocument.querySelector('[contenteditable="true"]');
    if (t) t.focus();
  }
  function insert(html, text, mark) {
    close(true);
    const done = (ev) => {
      if (JSON.parse(ev.detail).handled) { if (mark) chrome.runtime.sendMessage({ type: 'markSoon', ...docInfo(), ...mark }).catch(() => {}); return; }
      copyRich(html, text);
      toast('Google Docs blocked the automatic insert. The citation is copied: press ' + (isMac ? '⌘V' : 'Ctrl+V') + ' to place it.');
    };
    document.addEventListener('citebox-pasted', done, { once: true });
    setTimeout(() => document.dispatchEvent(new CustomEvent('citebox-paste', { detail: JSON.stringify({ html, text }) })), 30);
    if (sideFrame) sideFrame.contentWindow.postMessage({ type: 'added', url: (html.match(/href="([^"]+)"/) || [])[1], text }, EXT);
  }
  // Go to a citation in the Doc. The script has put a bookmark there, and Google Docs moves to a bookmark
  // named in the page address. A new one takes a moment to reach this page, so keep asking until the page moves.
  let jumps = 0, landed = {};
  const spot = () => { const ed = document.querySelector('.kix-appview-editor'), c = caretBox(); return (ed ? Math.round(ed.scrollTop) : 0) + '|' + (c ? Math.round(c.left) + ',' + Math.round(c.top) : ''); };
  async function jump(m, reply) {
    const my = ++jumps, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), end = Date.now() + (m.known ? 2000 : 9000);
    focusDoc(); await wait(60);
    const from = spot(); let moved = landed.mark === m.mark && landed.spot === from; // already there
    while (!moved && my === jumps && Date.now() < end) {
      history.replaceState(history.state, '', location.pathname + location.search);
      location.replace(location.href.split('#')[0] + '#bookmark=' + m.mark); // only the part after # changes, so nothing reloads
      for (let k = 0; k < 9 && !moved; k++) { await wait(100); moved = spot() !== from; }
    }
    if (my !== jumps) return;
    // Let any scrolling settle, then show where the cursor is.
    if (moved) for (let was = '', k = 0; k < 15 && was !== spot(); k++) { was = spot(); await wait(120); }
    if (moved) { landed = { mark: m.mark, spot: spot() }; flash(); }
    reply({ type: 'jumped', ok: moved, known: m.known });
  }
  function flash() {
    const c = caretBox(); if (!c) return;
    const f = document.createElement('div'), r = 22;
    f.id = 'citebox-flash';
    f.style.cssText = 'position:fixed;pointer-events:none;z-index:900;border-radius:' + r + 'px;background:rgba(31,143,95,.32);box-shadow:0 0 0 2px rgba(31,95,74,.75);left:' + (c.left - r) + 'px;top:' + (c.top - 7) + 'px;width:' + 2 * r + 'px;height:' + (c.bottom - c.top + 14) + 'px';
    document.body.appendChild(f);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    f.animate(calm ? [{ opacity: 1 }, { opacity: 1, offset: .8 }, { opacity: 0 }] : [{ opacity: 0, transform: 'scale(2.2)' }, { opacity: 1, transform: 'none', offset: .15 }, { opacity: 1, offset: .75 }, { opacity: 0 }], { duration: 2200, easing: 'ease-out' }).onfinish = () => f.remove();
  }
  function copyRich(html, text) {
    const h = (e) => {
      e.clipboardData.setData('text/html', html);
      e.clipboardData.setData('text/plain', text);
      e.preventDefault(); e.stopImmediatePropagation();
    };
    window.addEventListener('copy', h, true);
    document.execCommand('copy');
    window.removeEventListener('copy', h, true);
    focusDoc();
  }
  function toast(msg) {
    const t = document.createElement('div');
    t.id = 'citebox-toast';
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:32px;transform:translateX(-50%);max-width:520px;background:#1d2722;color:#fff;padding:12px 18px;border-radius:10px;font:14px/1.4 system-ui,sans-serif;z-index:2147483001';
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 7000);
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== EXT) return;
    const m = e.data || {}, box = frame && e.source === frame.contentWindow, drawer = sideFrame && e.source === sideFrame.contentWindow;
    if (!box && !drawer) return;
    if (m.type === 'height' && box) place(m.h);
    if (m.type === 'close') { if (drawer) closeDrawer(); else { const was = host && host._card; close(true); if (was && sideFrame) setTimeout(() => { if (sideFrame) sideFrame.contentWindow.postMessage({ type: 'refresh' }, EXT); }, 1500); } }
    if (m.type === 'blur') focusDoc();
    if (m.type === 'insert') insert(m.html, m.text, m.mark);
    if (m.type === 'here') run('here');
    if (m.type === 'jump' && drawer) jump(m, (x) => { if (sideFrame) sideFrame.contentWindow.postMessage(x, EXT); });
    if (m.type === 'settings') openDrawer('settings');
  });

  function run(action) {
    if (action === 'library') { chrome.runtime.sendMessage({ type: 'library', doc: docInfo() }).catch(() => toast('The extension was updated. Reload this Doc and try again.')); return; }
    // Longer jobs live in the drawer, so the Doc stays in view.
    if (['drawer', 'settings', 'scan', 'list', 'strip'].includes(action) || (side && action !== 'cite' && action !== 'here')) return openDrawer(action);
    if (action === 'here') {
      const u = 'https://citationstyles.org/#citelist=here';
      return insert('<a href="' + u + '">[Reference list]</a>', '[Reference list]');
    }
    open(action);
  }

  // ---- shortcut ----
  function onKey(e) {
    const combo = e.code === 'KeyP' && e.altKey && !e.shiftKey && (isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);
    if (!combo) return;
    e.preventDefault(); e.stopImmediatePropagation();
    open('cite');
  }
  window.addEventListener('keydown', onKey, true);
  let hooked = null;
  function hookEditor() {
    const f = document.querySelector('iframe.docs-texteventtarget-iframe');
    const d = f && f.contentDocument;
    if (d && d !== hooked) { hooked = d; d.addEventListener('keydown', onKey, true); d.addEventListener('keydown', onType, true); }
  }

  // ---- menus ----
  const css = document.createElement('style');
  css.textContent = `
    #citebox-menu{position:relative;display:inline-block;cursor:pointer;user-select:none}
    #citebox-menu:hover,#citebox-menu.open{background:rgba(68,71,70,.09);border-radius:4px}
    .citebox-drop{position:fixed;z-index:2147482999;background:#fff;border-radius:6px;padding:6px 0;min-width:250px;box-shadow:0 2px 8px 2px rgba(60,64,67,.18);font:14px/20px "Google Sans",Roboto,Arial,sans-serif;color:#202124}
    .citebox-item{white-space:nowrap;display:flex;justify-content:space-between;gap:28px;padding:6px 16px;cursor:pointer;color:#202124;font:14px/20px "Google Sans",Roboto,Arial,sans-serif}
    .citebox-item:hover,.citebox-item:focus{background:#f1f3f4;outline:0}
    .citebox-item span+span{color:#5f6368}
    .citebox-ext{display:flex;align-items:center;height:32px;padding:0 17px 0 14px;cursor:pointer;color:#202124;font:14px/20px "Google Sans",Roboto,Arial,sans-serif;white-space:nowrap}
    .citebox-ext img{width:18px;height:18px;margin-right:7px}.citebox-ext span{flex:1}.citebox-ext i{font:normal 10px/1 Arial,sans-serif;margin-left:24px}
    .citebox-ext:hover,.citebox-ext.open,.citebox-ext:focus{background:#f1f3f4;outline:0}`;
  document.documentElement.appendChild(css);

  let drop = null;
  function closeDrop() {
    if (drop) drop.remove();
    drop = null;
    const m = document.getElementById('citebox-menu');
    if (m) m.classList.remove('open');
    document.querySelectorAll('.citebox-ext.open').forEach((x) => { x.classList.remove('open'); x.setAttribute('aria-expanded', 'false'); });
  }
  function item(action, label, key, after) {
    const el = document.createElement('div');
    el.className = 'citebox-item';
    el.setAttribute('role', 'menuitem');
    el.tabIndex = 0;
    const a = document.createElement('span'); a.textContent = label;
    const b = document.createElement('span'); b.textContent = key;
    el.append(a, b);
    const go = (e) => { e.preventDefault(); e.stopPropagation(); after(); run(action); };
    el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    el.addEventListener('mouseup', (e) => e.stopPropagation());
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(e); });
    return el;
  }
  function openDropAt(x, y, after = closeDrop) {
    closeDrop();
    drop = document.createElement('div');
    drop.className = 'citebox-drop';
    drop.setAttribute('role', 'menu');
    drop.style.left = Math.min(x, innerWidth - 270) + 'px';
    drop.style.top = y + 'px';
    for (const [a, l, k] of ITEMS) drop.appendChild(item(a, l, k, after));
    document.body.appendChild(drop);
    const over = drop.getBoundingClientRect().bottom - innerHeight + 8;
    if (over > 0) drop.style.top = Math.max(8, y - over) + 'px';
  }
  document.addEventListener('mousedown', (e) => {
    if (drop && !drop.contains(e.target) && !(e.target.closest && e.target.closest('#citebox-menu, .citebox-ext'))) closeDrop();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrop(); }, true);

  function addTopMenu() {
    if (document.getElementById('citebox-menu')) return;
    const ext = document.getElementById('docs-extensions-menu');
    const help = document.getElementById('docs-help-menu');
    const bar = document.getElementById('docs-menubar');
    if (!bar) return;
    const m = document.createElement('div');
    m.id = 'citebox-menu';
    m.className = 'menu-button goog-control goog-inline-block';
    m.setAttribute('role', 'menuitem');
    m.textContent = 'CiteStack';
    m.addEventListener('mousedown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (drop) return closeDrop();
      const r = m.getBoundingClientRect();
      openDropAt(r.left, r.bottom + 2);
      m.classList.add('open');
    });
    m.addEventListener('mouseup', (e) => e.stopPropagation());
    m.addEventListener('click', (e) => e.stopPropagation());
    if (ext && ext.parentNode) ext.after(m); else if (help && help.parentNode) help.before(m); else bar.appendChild(m);
  }

  // Google's own Extensions menu: add one item whenever it is opened.
  let extButton = null;
  function hookExtensions() {
    const b = document.getElementById('docs-extensions-menu');
    if (!b || b === extButton) return;
    extButton = b;
    const look = () => setTimeout(addToExtensions, 0);
    new MutationObserver(look).observe(b, { attributes: true });
    b.addEventListener('mouseup', () => setTimeout(addToExtensions, 60));
  }
  function addToExtensions() {
    if (!extButton) return;
    const isOpen = extButton.classList.contains('goog-control-open') || extButton.getAttribute('aria-expanded') === 'true';
    if (!isOpen) { if (drop && drop._sub) closeDrop(); return; }
    const br = extButton.getBoundingClientRect();
    const menus = [...document.querySelectorAll('.goog-menu')].filter((m) => {
      const r = m.getBoundingClientRect();
      return r.height > 0 && Math.abs(r.left - br.left) < 40 && r.top >= br.top - 4 && r.top < br.bottom + 40;
    });
    const menu = menus[0];
    if (!menu || menu.querySelector('.citebox-ext')) return;
    // One entry that opens to the side, like the add-ons above it.
    const el = document.createElement('div');
    el.className = 'citebox-ext'; el.tabIndex = 0;
    el.setAttribute('role', 'menuitem'); el.setAttribute('aria-haspopup', 'true'); el.setAttribute('aria-expanded', 'false');
    const pic = document.createElement('img'); pic.src = EXT + '/icons/32.png'; pic.alt = '';
    const name = document.createElement('span'); name.textContent = 'CiteStack';
    const arrow = document.createElement('i'); arrow.textContent = '►'; arrow.setAttribute('aria-hidden', 'true');
    el.append(pic, name, arrow);
    const shutAll = () => { closeDrop(); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); };
    const openSub = () => {
      if (el.classList.contains('open')) return;
      const r = el.getBoundingClientRect(), w = 270;
      openDropAt(r.right + w > innerWidth ? r.left - w + 8 : r.right - 2, r.top - 6, shutAll);
      drop._sub = true; el.classList.add('open'); el.setAttribute('aria-expanded', 'true');
    };
    el.addEventListener('mouseenter', openSub);
    el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    el.addEventListener('mouseup', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => { e.stopPropagation(); openSub(); });
    el.addEventListener('keydown', (e) => { if (['Enter', 'ArrowRight', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); openSub(); drop.querySelector('.citebox-item').focus(); } });
    if (!menu._citebox) { menu._citebox = true; menu.addEventListener('mouseover', (e) => { if (drop && drop._sub && !e.target.closest('.citebox-ext')) closeDrop(); }); }
    menu.append(el);
  }

  function tick() { hookEditor(); addTopMenu(); hookExtensions(); placeDrawer(); }
  tick();
  setInterval(() => { tick(); const d = docInfo(); if (flagsAt !== 'spots:' + d.docId + ':' + (d.tab || 't.0')) flags(); }, 1500);
})();
