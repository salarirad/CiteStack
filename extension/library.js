// The library: pick an article, see its papers. The right side is the same panel the Docs sidebar uses,
// tied to one Doc, so an edit can never land in another one.
(() => {
  const store = chrome.storage.local, $ = (id) => document.getElementById(id), nav = $('docs'), main = $('main'), side = $('side');
  const L = { docs: new Map(), refs: new Map(), sel: '*', pid: null, q: '', sort: 'author', check: false, act: false, setup: false, note: '' };
  let frame = null, ready = false, wait = null;

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k in el) el[k] = v; else el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter((x) => x != null && x !== false));
    return el;
  }
  const s_ = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const script = (d, action) => chrome.runtime.sendMessage({ type: 'script', authuser: d.u, payload: { action, docId: d.docId, tab: d.tab } });

  async function load() {
    const all = await store.get(null), docs = new Map();
    L.refs = new Map(); L.setup = !all.scriptUrl;
    for (const [k, v] of Object.entries(all)) {
      if (k.startsWith('ref:')) L.refs.set('doi:' + k.slice(4), v.it);
      if (k.startsWith('lib:')) docs.set(k, { ...v, key: k });
    }
    // Docs used before the library existed: their papers are known, their names not yet.
    for (const [k, v] of Object.entries(all)) {
      const m = k.match(/^seen:([^:]+):(.*)$/); if (!m || !v.length) continue;
      const d = { docId: m[1], tab: m[2], u: '' }, key = Lib.key(d);
      if (!docs.has(key)) docs.set(key, { ...d, key, name: '', old: true, at: 0, papers: v.map((x) => ({ x, n: null })) });
    }
    for (const [k, d] of L.docs) { if (d.added && !docs.has(k)) docs.set(k, d); else if (d.error && docs.has(k) && docs.get(k).old) docs.get(k).error = d.error; }
    L.docs = docs;
    if (L.sel !== '*' && !docs.has(L.sel)) { L.sel = '*'; L.pid = null; }
  }
  // Ask Google for the names of those older Docs, one at a time.
  async function catchUp() {
    if (L.setup) return;
    for (const d of [...L.docs.values()].filter((x) => x.old && !x.error)) {
      let r; try { r = await script(d, 'read'); } catch (e) { return; }
      const now = L.docs.get(d.key); if (!now || !now.old) continue; // opened or removed meanwhile
      if (r && r.ok) {
        const cites = r.cites.map((c) => Refs.parse(c.url)).filter(Boolean);
        await store.set({ [d.key]: Lib.entry(d, r.name, '', cites) });
      } else { now.error = (r && r.error) || 'Could not be opened.'; paint(); if (r && r.code !== 'script') return; }
    }
  }

  const nameOf = (d) => d.name || (d.error ? 'Couldn’t open this Doc' : d.added ? 'New article' : 'Reading the name…');
  const twins = (d) => [...L.docs.values()].filter((o) => o.docId === d.docId).length > 1;
  const docsList = () => [...L.docs.values()].sort((a, b) => !a.name - !b.name || a.name.localeCompare(b.name));
  function papers() {
    const m = new Map();
    for (const d of L.sel === '*' ? L.docs.values() : [L.docs.get(L.sel)]) for (const p of d.papers) {
      const id = Refs.idOf(p.x), o = m.get(id);
      if (!o) m.set(id, { id, x: p.x, n: p.n, docs: [d] });
      else { o.n += p.n; if (!o.docs.includes(d)) o.docs.push(d); if ((p.x.t || 0) > (o.x.t || 0)) o.x = p.x; }
    }
    return [...m.values()].map((p) => ({ ...p, it: Lib.merged(p.x, L.refs.get(p.id)) }));
  }
  function shown(all) {
    const words = L.q.toLowerCase().split(/\s+/).filter(Boolean);
    const by = { author: (a, b) => Refs.who(a.it).localeCompare(Refs.who(b.it)) || Refs.year(a.it).localeCompare(Refs.year(b.it)), year: (a, b) => (parseInt(Refs.year(b.it), 10) || 0) - (parseInt(Refs.year(a.it), 10) || 0), title: (a, b) => Refs.plain(a.it.title).localeCompare(Refs.plain(b.it.title)), cited: (a, b) => (L.sel === '*' ? b.docs.length - a.docs.length : 0) || b.n - a.n };
    return all.filter((p) => {
      if (L.check && !Lib.flag(p.it)) return false;
      const t = [Refs.plain(p.it.title), ...(p.it.author || p.it.editor || []).map((a) => (a.given || '') + ' ' + (a.family || a.literal)), Refs.year(p.it), Refs.plain(p.it['container-title'] || ''), p.it.DOI || ''].join(' ').toLowerCase();
      return words.every((w) => t.includes(w));
    }).sort((a, b) => by[L.sort](a, b) || by.author(a, b));
  }

  // ---------- left ----------
  function paintNav() {
    const top = nav.querySelector('.list') ? nav.querySelector('.list').scrollTop : 0, typed = nav.querySelector('input') ? nav.querySelector('input').value : '', had = document.activeElement && document.activeElement.id === 'addlink';
    const item = (key, name, n, title) => h('button', { className: 'doc', 'aria-current': String(L.sel === key), title, onclick: () => pick(key) }, h('span', {}, name), h('small', {}, n));
    const add = h('input', { id: 'addlink', type: 'text', placeholder: 'Paste a Google Doc link', value: typed, 'aria-label': 'Add an article by its Google Doc link', spellcheck: false, onkeydown: (e) => { if (e.key === 'Enter') addDoc(add.value); } });
    const ids = new Set(); for (const d of L.docs.values()) for (const p of d.papers) ids.add(Refs.idOf(p.x));
    nav.replaceChildren(h('div', { className: 'brand' }, h('img', { src: 'icons/48.png', alt: '', width: 28, height: 28 }), 'CiteStack'),
      h('div', { className: 'list' }, item('*', 'All papers', ids.size), h('h2', {}, 'Articles'), docsList().map((d) => item(d.key, nameOf(d) + (twins(d) ? ' (tab ' + (d.tab || 't.0') + ')' : ''), d.papers.length, d.error)), !L.docs.size && h('p', { className: 'empty', style: 'padding:4px 8px' }, 'None yet.')),
      h('div', { className: 'add' }, add, h('span', { className: 'err', role: 'status' }, L.note), h('button', { className: 'link', onclick: () => chrome.runtime.openOptionsPage() }, 'Settings')));
    nav.querySelector('.list').scrollTop = top; if (had) $('addlink').focus();
  }
  function addDoc(v) {
    const c = Lib.fromLink(v);
    if (!c) { L.note = 'That isn’t a link to a Google Doc.'; return paintNav(); }
    L.note = ''; $('addlink').value = ''; openDoc(c);
  }
  function openDoc(c, pid) {
    const key = Lib.key(c);
    if (!L.docs.has(key)) L.docs.set(key, { ...c, key, name: '', added: true, papers: [], at: 0 });
    pick(key, pid);
  }

  // ---------- middle ----------
  function paintMain() {
    const d = L.docs.get(L.sel), old = main.querySelector('.rows'), top = old && main.dataset.sel === L.sel ? old.scrollTop : 0;
    const all = papers(), bad = all.filter((p) => Lib.flag(p.it)).length;
    if (!bad) L.check = false;
    const rows = h('div', { className: 'rows' });
    const fill = () => {
      const l = shown(all);
      rows.replaceChildren(...(l.length ? l.map((p) => {
        const f = Lib.flag(p.it);
        return h('button', { className: 'row', 'aria-current': String(p.id === L.pid), onclick: () => choose(p.id) }, h('span', {}, h('b', {}, Refs.plain(p.it.title)), h('small', {}, Lib.authors(p.it)), h('small', {}, f && h('span', { className: 'tag' }, f), [Refs.plain(p.it['container-title'] || p.it.publisher || ''), Refs.year(p.it)].filter(Boolean).join(' · '))),
          h('span', { className: 'n' }, L.sel === '*' ? s_(p.docs.length, 'article', 'articles') : p.n == null ? '' : p.n ? 'cited ' + (p.n === 1 ? 'once' : p.n + ' times') : 'list only'));
      }) : [h('div', { className: 'empty' }, all.length ? h('p', {}, 'No papers match.') : L.setup ? [h('p', {}, 'Connect your Google script first, so CiteStack can read your Docs.'), h('button', { className: 'btn go', onclick: () => chrome.runtime.openOptionsPage() }, 'Open settings')] : d ? [h('p', {}, d.error || (d.at ? 'No linked citations in this article yet.' : 'Reading the Doc…')), d.at > 0 && h('button', { className: 'btn go', onclick: () => act('scan') }, 'Link typed citations')] : [h('p', {}, 'Articles appear here once you format citations in a Google Doc or open the CiteStack sidebar in it.'), h('p', {}, 'You can also paste a Doc’s link on the left.')])]));
    };
    const q = h('input', { type: 'search', placeholder: d ? 'Search this article’s papers' : 'Search all papers', 'aria-label': 'Search papers', value: L.q, oninput: () => { L.q = q.value; fill(); } });
    const menu = h('div', { className: 'menu', role: 'menu', hidden: true }, [['Export references', 'export'], ['Link typed citations', 'scan'], ['Unformat citations', 'unformat'], ['Remove citation links', 'strip']].map(([t, m]) => h('button', { role: 'menuitem', onclick: () => { menu.hidden = true; act(m); } }, t)), h('button', { role: 'menuitem', onclick: forget }, 'Remove from library'));
    const more = h('button', { className: 'btn', 'aria-haspopup': 'menu', onclick: (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; if (!menu.hidden) menu.querySelector('button').focus(); } }, 'More');
    const had = document.activeElement && document.activeElement.type === 'search' && main.contains(document.activeElement);
    main.replaceChildren(h('div', { className: 'top' }, h('h1', {}, d ? nameOf(d) : 'All papers'),
      h('p', {}, d ? [s_(all.length, 'paper', 'papers'), '. ', h('a', { href: Lib.link(d), target: '_blank', rel: 'noopener' }, 'Open in Google Docs')] : s_(all.length, 'paper', 'papers') + ' in ' + s_(L.docs.size, 'article', 'articles') + '.'),
      d && !L.setup && h('div', { className: 'acts' }, h('button', { className: 'btn style', title: d.style, onclick: () => act('style') }, d.style || 'Citation style'), h('button', { className: 'btn', onclick: () => act('format') }, 'Format citations'), h('div', { className: 'more' }, more, menu))),
      h('div', { className: 'tools' }, q, bad > 0 && h('label', { title: 'No year, a Title Case title, or a preprint' }, h('input', { type: 'checkbox', checked: L.check, onchange: (e) => { L.check = e.target.checked; fill(); } }), 'To check (' + bad + ')'),
        h('select', { 'aria-label': 'Sort by', onchange: (e) => { L.sort = e.target.value; fill(); } }, [['author', 'By author'], ['year', 'Newest first'], ['title', 'By title'], ['cited', 'Most cited']].map(([v, t]) => h('option', { value: v, selected: v === L.sort }, t)))), rows);
    fill(); main.dataset.sel = L.sel; rows.scrollTop = top;
    if (had) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    document.title = (d && d.name ? d.name + ' · ' : '') + 'CiteStack library';
  }
  document.addEventListener('click', (e) => { const m = main.querySelector('.menu'); if (m && !m.contains(e.target)) m.hidden = true; });
  document.addEventListener('keydown', (e) => { const m = main.querySelector('.menu'); if (e.key === 'Escape' && m) m.hidden = true; });
  async function forget() {
    const d = L.docs.get(L.sel), all = Object.keys(await store.get(null));
    L.docs.delete(d.key); L.sel = '*'; L.pid = null; L.act = false; dropFrame();
    // Only the notes in this browser go. The Doc keeps its citations.
    await store.remove(all.filter((k) => k === d.key || (k.startsWith('seen:') && Lib.key({ docId: k.split(':')[1], tab: k.split(':')[2] }) === d.key)));
    await load(); paint();
  }

  // ---------- right ----------
  function dropFrame() { frame = null; ready = false; wait = null; side.replaceChildren(); }
  function tell(m) { if (ready) frame.contentWindow.postMessage(m, location.origin); else wait = m; }
  function mount(d) {
    dropFrame();
    const f = frame = h('iframe', { title: 'Paper details' }), c = { lib: true, drawer: true, docId: d.docId, tab: d.tab, authuser: d.u };
    f.src = 'panel.html';
    f.addEventListener('load', () => { if (f !== frame) return; ready = true; f.contentWindow.postMessage({ ...c, mode: 'paper', id: L.pid, ...(wait || {}), type: 'start' }, location.origin); wait = null; });
    f._ctx = c; side.replaceChildren(f);
  }
  const go = (mode) => tell({ ...frame._ctx, type: 'go', mode, id: L.pid });
  function act(mode) { L.act = true; go(mode); paintSide(); }
  function choose(id) {
    L.pid = id; L.act = false;
    if (L.sel !== '*') go('paper');
    marks(); paintSide();
  }
  function marks() { const l = shown(papers()); [...main.querySelectorAll('.row')].forEach((r, i) => r.setAttribute('aria-current', String(!!l[i] && l[i].id === L.pid))); }
  function paintSide() {
    side.classList.toggle('open', !!(L.pid || L.act));
    if (L.sel !== '*') return;
    const p = L.pid && papers().find((y) => y.id === L.pid);
    if (!p) return side.replaceChildren(h('div', { className: 'empty' }, L.docs.size ? h('p', {}, 'Choose a paper to see which articles cite it.') : ''));
    const it = p.it, where = [Refs.plain(it['container-title'] || it.publisher || ''), Refs.year(it), it.volume && it.volume + (it.issue ? '(' + it.issue + ')' : ''), it.page].filter(Boolean).join(', ');
    side.replaceChildren(h('div', { className: 'paper' }, h('button', { className: 'x', 'aria-label': 'Close paper', onclick: () => choose(null) }, '×'), h('h2', {}, Refs.plain(it.title)), h('p', {}, Lib.authors(it)), h('p', { className: 'note' }, where), it.DOI && h('p', {}, h('a', { className: 'link', href: Refs.doiUrl(it.DOI), target: '_blank', rel: 'noopener' }, it.DOI)),
      h('h3', {}, 'Cited in'), p.docs.map((d) => h('button', { className: 'doc', onclick: () => pick(d.key, p.id) }, h('span', {}, nameOf(d)), h('small', {}, 'Open'))), h('p', { className: 'note' }, 'Open an article to edit the paper there.')));
  }

  function pick(key, pid) {
    if (key !== L.sel) { L.q = ''; L.check = false; }
    const same = key === L.sel && frame;
    L.sel = key; L.pid = pid || null; L.act = false; L.note = '';
    if (key === '*') dropFrame(); else if (same) go('paper'); else if (!L.setup) mount(L.docs.get(key)); else dropFrame();
    paint();
  }
  function paint() { paintNav(); paintMain(); paintSide(); }

  addEventListener('message', (e) => {
    if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return;
    const m = e.data || {};
    if (m.type === 'select') { L.pid = m.id; if (!m.id) L.act = false; marks(); paintSide(); }
    if (m.type === 'settings') chrome.runtime.openOptionsPage();
  });
  let soon;
  chrome.storage.onChanged.addListener((c) => {
    if (!Object.keys(c).some((k) => /^(lib|ref|seen|scriptUrl)/.test(k))) return;
    clearTimeout(soon); soon = setTimeout(async () => { const was = L.setup; await load(); if (was && !L.setup) { if (L.sel !== '*') mount(L.docs.get(L.sel)); catchUp(); } paint(); }, 120);
  });
  (async () => {
    await load();
    const a = new URLSearchParams(location.hash.slice(1));
    if (a.get('doc')) { openDoc({ docId: a.get('doc'), tab: a.get('tab') || '', u: a.get('u') || '' }); history.replaceState(null, '', location.pathname); } else paint();
    catchUp();
  })();
})();
