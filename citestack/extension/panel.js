(() => {
  // Shown on the Google Docs page, or inside CiteStack's own library page.
  const DOCS = location.ancestorOrigins && location.ancestorOrigins[0] === location.origin ? location.origin : 'https://docs.google.com';
  const app = document.getElementById('app');
  const S = { chips: [], sel: null, how: '', own: '', card: false, results: [], on: 0, items: new Map(), editing: null, doc: null, drawer: false, lib: false, pid: null, pending: null, view: '' };
  let ctx = null;
  const send = (m) => parent.postMessage(m, DOCS);
  const store = chrome.storage.local;
  const mail = async () => (await store.get('mail')).mail || '';

  // ---------- small DOM helper ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter((x) => x != null && x !== false));
    return el;
  }
  const show = (...kids) => { S.view = ''; app.replaceChildren(...kids.flat().filter(Boolean)); fit(); };
  function fit() {
    if (S.drawer) return; // the drawer has a fixed height
    requestAnimationFrame(() => {
      let n = 0;
      for (const c of app.children) n += c.classList.contains('scroll') ? Math.min([...c.children].reduce((t, k) => t + k.offsetHeight, 0), 330) + 1 : c.classList.contains('opts') ? [...c.children].reduce((t, k) => t + k.offsetHeight, 0) : c.offsetHeight;
      send({ type: 'height', h: Math.max(56, n) });
    });
  }
  // Leave only after Enter is released, so a slow key press can't reach the Doc.
  let enterDown = false;
  addEventListener('keydown', (e) => { if (e.key === 'Enter') enterDown = true; }, true);
  addEventListener('keyup', (e) => { if (e.key === 'Enter') enterDown = false; }, true);
  const leave = (m, since = Date.now()) => {
    if (enterDown && Date.now() - since < 1500) return void setTimeout(leave, 20, m, since);
    setTimeout(send, 20, m);
  };
  const shut = () => { if (S.lib) { S.pid = null; send({ type: 'select', id: null }); home(true); } else leave({ type: 'close' }); };
  const close = () => { if (S.drawer) home(); else shut(); };
  const settings = () => { if (S.drawer && !S.lib) location.href = 'options.html#drawer'; else send({ type: 'settings' }); };
  const head = (title, back = S.drawer ? () => home() : null) => h('div', { className: 'head' }, back && h('button', { className: 'btn', onclick: back }, 'Back'), h('h1', {}, title), h('span', { className: 'sp' }), h('button', { className: 'x', title: 'Close', 'aria-label': 'Close', onclick: shut }, '×'));

  // ---------- reference store: a small cache so repeat lookups are instant ----------
  const base = (x) => x.m || S.items.get(Refs.idOf(x)) || { title: x.d, DOI: x.d };
  const merged = (x) => Lib.merged(x, base(x));
  async function remember(it, used, slim) {
    if (!it.DOI) return;
    S.items.set('doi:' + it.DOI, it);
    const k = 'ref:' + it.DOI, old = (await store.get(k))[k];
    await store.set({ [k]: { it, at: Date.now(), u: used ? Date.now() : (old && old.u) || 0, slim: !!slim && !(old && !old.slim) } });
  }
  async function ensure(cites) {
    const want = new Set();
    for (const c of cites) for (const x of c.i) if (x.d && !S.items.has('doi:' + x.d)) want.add(x.d);
    if (!want.size) return [];
    const got = await store.get([...want].map((d) => 'ref:' + d));
    for (const d of [...want]) {
      const r = got['ref:' + d];
      // Articles cached before they had pages are looked up again after a month.
      if (r && !r.slim && !(r.it.type === 'article-journal' && !r.it.page && Date.now() - r.at > 30 * 864e5)) { S.items.set('doi:' + d, r.it); want.delete(d); }
    }
    if (!want.size) return [];
    const { items, missing } = await Refs.byDois([...want], { mail: await mail() });
    for (const [d, it] of items) { it.DOI = d; await remember(it, true); }
    return missing;
  }
  // Papers cited in this Doc, as last seen, so they can be offered without waiting for Google.
  const seenKey = () => 'seen:' + ctx.docId + ':' + ctx.tab;
  async function noteSeen(cites) {
    const m = new Map(); for (const c of cites) for (const x of c.i) { const k = Refs.idOf(x), o = m.get(k); if (!o || (x.t || 0) > (o.t || 0)) m.set(k, bare(x)); }
    await store.set({ [seenKey()]: [...m.values()] });
  }
  const bare = Lib.bare;
  // The library page lists Docs from these notes.
  async function noteLib(cites, name, style) {
    const k = Lib.key(ctx);
    if (!cites.length && !S.lib && !(await store.get(k))[k]) return;
    await store.set({ [k]: Lib.entry(ctx, name, style, cites) });
  }
  const matches = (it, words) => { const t = (Refs.plain(it.title) + ' ' + (it.author || []).map((a) => a.family || a.literal).join(' ') + ' ' + Refs.year(it) + ' ' + Refs.plain(it['container-title'] || '')).toLowerCase(); return words.every((w) => t.includes(w)); };
  async function mineFor(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), seen = (await store.get(seenKey()))[seenKey()] || [];
    try { await ensure([{ i: seen }]); } catch (e) { /* offline: show what is known */ }
    const doc = seen.map((x) => ({ ...merged(x), _x: x, _sec: 'In this Doc' })).filter((it) => matches(it, words)).sort((a, b) => Refs.who(a).localeCompare(Refs.who(b)));
    const have = new Set(doc.map((d) => d.DOI).filter(Boolean));
    return doc.slice(0, words.length ? 5 : 30).concat((await recent(q)).filter((r) => !have.has(r.DOI)).map((r) => ({ ...r, _sec: 'Used before' })));
  }
  async function recent(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const all = Object.entries(await store.get(null)).filter(([k, v]) => k.startsWith('ref:') && v.u).map(([, v]) => v).sort((a, b) => b.u - a.u);
    return all.filter(({ it }) => { const t = (Refs.plain(it.title) + ' ' + (it.author || []).map((a) => a.family || a.literal).join(' ') + ' ' + Refs.year(it)).toLowerCase(); return words.every((w) => t.includes(w)); }).slice(0, words.length ? 3 : 5).map((v) => ({ ...v.it, _used: true, _slim: v.slim }));
  }

  // ---------- citing ----------
  const authors = Lib.authors;
  let input, list, chipBar, spin, timer, ctl, seq = 0, enterWaiting = false;

  function citeView(text) {
    input = h('input', { type: 'text', placeholder: S.chips.length ? 'Add another paper' : 'Keywords, author, title… or paste a DOI', value: text || '', spellcheck: false, autocomplete: 'off', 'aria-label': 'Search for a paper', oninput: () => { enterWaiting = false; look(); }, onkeydown: keys });
    spin = h('span', { className: 'spin', hidden: true });
    spin.style.display = 'none';
    list = h('div', { className: 'scroll', role: 'listbox' });
    chipBar = h('div', { className: 'opts' });
    // A clicked citation opens as a card: options first, search only if you ask for another paper.
    show(S.drawer && head(S.editing ? 'Edit citation' : 'Insert citation'), !S.card && h('div', { className: 'search' }, input, spin), chipBar, !S.card && list, h('div', { className: 'foot acts' }));
    drawChips(); if (S.card) return;
    input.focus(); input.setSelectionRange(input.value.length, input.value.length); look(!text);
  }
  function feet() {
    const bar = app.querySelector('.acts'); if (!bar) return;
    const on = S.chips.length;
    bar.replaceChildren(...[
      S.card ? h('button', { className: 'link', onclick: () => { S.card = false; citeView(''); } }, 'Add another paper') : on ? null : h('span', {}, '⇧↵ options'),
      !on && h('button', { className: 'link', onclick: () => form(null) }, 'Add by hand'), h('span', { className: 'sp' }),
      h('button', { className: 'btn', onclick: close }, 'Cancel'),
      h('button', { className: 'btn go', disabled: !on && !(S.results[S.on] && !S.stale), onclick: () => { if (S.chips.length) finish(); else if (S.results[S.on] && !S.stale) choose(S.results[S.on], false); } }, S.editing ? 'Save' : 'Insert')
    ].filter(Boolean));
  }
  function busy(v) { spin.style.display = v ? '' : 'none'; }
  async function look(now) {
    const q = input.value.trim(), my = ++seq;
    clearTimeout(timer); if (ctl) ctl.abort();
    const doi = Refs.findDoi(q);
    if (!q) { busy(false); S.stale = false; S.results = S.chips.length ? [] : await mineFor(''); if (my === seq) draw(); return; }
    const mine = doi ? [] : await mineFor(q);
    if (my !== seq) return;
    // Rows from the previous search stay visible but faded, and cannot be picked by Enter.
    if (mine.length || q.length < 3 || doi) { S.results = mine; S.on = 0; S.stale = false; draw(); }
    else { S.stale = S.results.length > 0; list.classList.toggle('stale', S.stale); }
    if (q.length < 3) { busy(false); return; }
    busy(true);
    timer = setTimeout(async () => {
      ctl = new AbortController();
      try {
        let found, none = 'Nothing found. Try the first author, the year and a word from the title, or add it by hand.';
        if (doi) {
          const r = await Refs.byDois([doi], { signal: ctl.signal, mail: await mail() });
          found = [...r.items.values()]; none = 'No record found for ' + doi + '. Check the DOI, or add the paper by hand.';
        } else found = (await Refs.searchVersions(q, { signal: ctl.signal, mail: await mail() })).map((f) => ({ ...f, _slim: f.type === 'article' || f.type === 'book' }));
        if (my !== seq) return;
        const have = new Set(mine.map((m) => m.DOI));
        S.results = mine.concat(found.filter((f) => !have.has(f.DOI))); S.on = S.stale ? 0 : Math.min(S.on, Math.max(0, S.results.length - 1)); S.stale = false;
        draw(none);
        if (enterWaiting && S.results.length) { const more = enterWaiting === 'more'; enterWaiting = false; choose(S.results[0], more); }
      } catch (e) {
        if (e.name === 'AbortError' || my !== seq) return;
        S.results = mine; S.stale = false;
        draw(/429/.test(e.message) ? 'Crossref is limiting searches right now. Wait a few seconds and type again.' : 'The lookup service could not be reached. Check your connection and try again.', true);
      } finally { if (my === seq) busy(false); }
    }, now || doi ? 0 : 350);
  }
  function draw(none, bad) {
    const kids = []; let sec = null;
    const split = S.results.some((r) => r._sec);
    S.results.forEach((it, i) => {
      const mine = it._sec || 'Online';
      if (split && mine !== sec) { sec = mine; kids.push(h('div', { className: 'sec' }, sec)); }
      kids.push(h('button', { className: 'row' + (i === S.on ? ' on' : '') + (it._under ? ' under' : ''), role: 'option', tabIndex: -1, onmousemove: () => { if (S.on !== i) { S.on = i; mark(); } }, onclick: (e) => choose(it, e.shiftKey || S.chips.length > 0 || !!S.editing) },
        !it._under && h('b', {}, Refs.plain(it.title)),
        h('small', {}, !it.issued && h('span', { className: 'tag warn' }, 'No year'), it._under && h('span', { className: 'tag warn' }, it._under), !it._under && it.type === 'article' && h('span', { className: 'tag warn' }, 'Preprint'), (it.type === 'book' || it.type === 'chapter') && h('span', { className: 'tag' }, it.type === 'book' ? 'Book' : 'Chapter'), [authors(it), Refs.year(it), Refs.plain(it['container-title'] || it.publisher || '')].filter(Boolean).join(' · ')),
        h('span', { className: 'with', title: 'Shift+Enter', onclick: (e) => { e.stopPropagation(); choose(it, true); } }, '⇧↵ Cite with options')));
    });
    if (!kids.length && none) kids.push(h('div', { className: 'empty' + (bad ? ' err' : '') }, none));
    list.classList.toggle('stale', !!S.stale); list.replaceChildren(...kids); list.scrollTop = 0; list.style.display = kids.length ? '' : 'none'; feet(); fit();
  }
  const rowsOf = () => [...list.querySelectorAll('.row')];
  function mark() { rowsOf().forEach((c, i) => c.classList.toggle('on', i === S.on)); }
  function keys(e) {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!S.results.length) return; S.on = (S.on + (e.key === 'ArrowDown' ? 1 : -1) + S.results.length) % S.results.length; mark(); if (S.on === 0) list.scrollTop = 0; else rowsOf()[S.on].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (!input.value.trim() && S.chips.length) return finish();
      const waiting = spin.style.display !== 'none';
      if (Refs.findDoi(input.value) && waiting) { enterWaiting = e.shiftKey || S.editing ? 'more' : 'one'; return; }
      if (!S.stale && S.results[S.on]) choose(S.results[S.on], e.shiftKey || !!S.editing);
    } else if (e.key === 'Backspace' && !input.value && S.chips.length) { S.chips.pop(); S.sel = null; drawChips(); }
  }
  async function choose(it, more) {
    const slim = it._slim, known = it._x;
    it = { ...it }; for (const k of ['_used', '_slim', '_x', '_sec', '_under']) delete it[k];
    const x = known ? bare(known) : it.DOI ? { d: it.DOI } : { m: it };
    if (it.DOI && !known) await remember(it, true, slim);
    S.chips.push(x);
    if (!more) return finish();
    S.sel = S.chips.length - 1; citeView('');
  }
  // How the citation reads. '' leaves it to the style.
  const howOf = (c) => c.o || (c.v ? 'v' : c.i.every((x) => x.s) ? 's' : '');
  function cite(how = S.how, own = S.own) {
    const one = S.chips.length === 1, i = S.chips.map(({ s: was, ...x }) => how === 's' ? { ...x, s: 1 } : how === '' && S.mixed && was ? { ...x, s: 1 } : x), o = { n: Refs.nonce(), i };
    if (how === 'v' && one) o.v = 1;
    if (how === 'n' || how === 'y' || (how === 'a' && one)) o.o = how;
    if (own && how !== 'n') o.c = own;
    return o;
  }
  function editCite(c, card) {
    S.editing = c; S.chips = c.cite.i.map((x) => ({ ...x })); S.how = howOf(c.cite); S.own = c.cite.c || ''; S.sel = 0; S.card = !!card;
    S.mixed = S.how === '' && c.cite.i.some((x) => x.s); // some papers without author, some with: keep that
    citeView('');
  }
  async function finish() {
    if (!S.chips.length) return;
    const c = cite();
    if (S.editing) {
      const was = S.editing, next = { ...c, n: was.cite.n, ...(was.cite.f ? { f: 1 } : {}) };
      if (!S.doc) return saveOne(was.url, next);
      was.cite = next; S.editing = null; S.chips = []; return formatDoc(S.doc);
    }
    const text = Refs.placeholder(c, merged), url = Refs.encode(c, merged(c.i[0]));
    const a = document.createElement('a'); a.href = url; a.textContent = text;
    if (finish.sent) return;
    finish.sent = true;
    const seen = (await store.get(seenKey()))[seenKey()] || [];
    await noteSeen([{ i: seen }, c]);
    const had = await saved(); if (had) await keep(had.concat({ url, text, before: '', note: 0 }));
    leave({ type: 'insert', html: a.outerHTML, text, ...(c.o === 'n' ? {} : { mark: { url, key: Refs.parse(url).n, marks: marksKey() } }) });
    if (S.drawer) { Object.assign(S, { chips: [], sel: null, how: '', own: '' }); home(true); setTimeout(() => { finish.sent = false; }, 400); }
  }
  // Save a citation you clicked: only that one changes, unless the new form alters the numbering or the list.
  async function saveOne(url, next) {
    try {
      working('Saving…');
      const d = await readDoc(), same = d.cites.filter((c) => c.url === url);
      if (!same.length) return show(head('That citation has changed'), h('div', { className: 'pad' }, h('p', {}, 'The Doc was edited since you opened it. Close this and click the citation again.'), h('button', { className: 'btn go', onclick: close }, 'Close')));
      if (same.length > 1) return show(head('There are copies of this citation'), h('div', { className: 'pad' }, h('p', {}, 'It was copied and pasted, so I can’t tell which one you clicked. Format citations once to separate them, then click it again.'), h('button', { className: 'btn go', onclick: () => formatDoc() }, 'Format citations')));
      same[0].cite = next;
      if (next.f) return formatDoc(d, false, true);
      await ensure([next]);
      const text = Refs.placeholder(next, merged), at = d.cites.indexOf(same[0]);
      const updates = { [at]: { url: Refs.encode(next, merged(next.i[0])), segs: [{ t: text }] } };
      await script('write', { expect: d.cites.map((c) => c.url), updates }); await wrote(d, updates);
      await noteLib(d.cites.filter((c) => c.cite).map((c) => c.cite), d.name, await chosen(d) ? await Fmt.styleTitle(await styleFor(d)) : '');
      close();
    } catch (e) { problem(e); }
  }

  const PLACES = [['page', 'Page'], ['chapter', 'Chapter'], ['section', 'Section'], ['paragraph', 'Paragraph'], ['figure', 'Figure'], ['table', 'Table'], ['volume', 'Volume']];
  function drawChips() {
    if (!S.chips.length) { chipBar.replaceChildren(); feet(); return fit(); }
    const x = S.chips[S.sel], one = S.chips.length === 1;
    if (!one && (S.how === 'v' || S.how === 'a')) S.how = '';
    const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(); } };
    const f = (k, label, ph) => h('input', { type: 'text', value: x[k] || '', placeholder: ph, 'aria-label': label, oninput: (e) => { const v = e.target.value.trim(); if (v) x[k] = v; else delete x[k]; preview(); }, onkeydown: enter });
    const said = [];
    const preview = () => { for (const [how, el] of said) el.textContent = Refs.placeholder(cite(how, ''), merged); all.textContent = S.how === 'n' ? 'nothing in the text' : Refs.placeholder(cite(), merged); };
    const ways = [['', 'The style’s usual form'], ['v', 'Author in the sentence'], ['s', 'Year only'], ['a', 'Author only'], ['y', 'Author and year, even in numbered styles'], ['n', 'No citation, in the reference list only']];
    const all = h('span', {});
    const where = x && (() => {
      const l = Fmt.locator(x.p || ''), kind = h('select', { 'aria-label': 'Kind of place' }, PLACES.map(([v, t]) => h('option', { value: v, selected: v === l.label }, t)));
      const num = h('input', { type: 'text', value: l.locator, placeholder: 'Number', 'aria-label': 'Page', onkeydown: enter });
      const set = () => { const v = num.value.trim(); if (v) x.p = kind.value === 'page' ? v : kind.value + ' ' + v; else delete x.p; preview(); };
      num.addEventListener('input', set); kind.addEventListener('change', set);
      return [kind, num];
    })();
    const it = x && merged(x);
    chipBar.replaceChildren(
      ...(S.card && one ? [] : [h('div', { className: 'chips' }, S.chips.map((c, i) => h('span', { className: 'chip' + (i === S.sel ? ' on' : '') },
        h('button', { title: 'Options for this paper', onclick: () => { S.sel = S.sel === i ? null : i; drawChips(); } }, Refs.who(merged(c)) + ' ' + Refs.year(merged(c))),
        h('button', { 'aria-label': 'Remove', onclick: () => { S.chips.splice(i, 1); S.sel = S.chips.length === 1 ? 0 : null; drawChips(); } }, '×'))))]),
      ...(x ? [h('div', { className: 'about' }, h('b', {}, Refs.plain(it.title)), h('small', {}, authors(it)), h('small', {}, [Refs.plain(it['container-title'] || it.publisher || ''), Refs.year(it), (KINDS.find((k) => k[0] === it.type) || [])[1]].filter(Boolean).join(' · ')),
        h('span', { className: 'acts2' }, h('button', { className: 'link', onclick: () => form(x) }, 'Edit details'), it.DOI && h('a', { className: 'link', href: Refs.doiUrl(it.DOI), target: '_blank', rel: 'noopener' }, 'Open paper'))),
      h('div', { className: 'set' },
        h('div', { className: 'lab' }, where[0]), h('div', {}, where[1]),
        h('div', { className: 'lab' }, 'Cite as'), h('div', { className: 'ways', role: 'radiogroup', 'aria-label': 'Cite as' }, ways.filter(([v]) => one || (v !== 'v' && v !== 'a')).map(([v, t]) => {
          const ex = v === 'n' ? null : h('span', { className: 'ex' }); if (ex) said.push([v, ex]);
          return h('label', {}, h('input', { type: 'radio', name: 'how', checked: S.how === v, onchange: () => { S.how = v; S.mixed = false; preview(); }, onkeydown: enter }), h('span', {}, ex, h('span', { className: 'note' }, t)));
        })),
        h('div', { className: 'lab' }, 'Words'), h('div', { className: 'two' }, f('a', 'Words before', 'Before: see also'), f('z', 'Words after', 'After: for a review')),
        h('div', { className: 'lab' }, 'Own text'), h('div', {}, h('input', { type: 'text', value: S.own, placeholder: 'Replaces the citation, kept in every style', 'aria-label': 'Own text', oninput: (e) => { S.own = e.target.value.trim(); preview(); }, onkeydown: enter })))] : [h('div', { className: 'about' }, h('small', {}, 'Click a paper above to set its page or wording.'))]),
      h('div', { className: 'now' }, h('span', { className: 'note' }, 'Reads as '), all));
    preview(); feet(); fit();
  }

  // ---------- details form: fix a record, or type one in ----------
  const KINDS = [['article-journal', 'Journal article'], ['book', 'Book'], ['chapter', 'Book chapter'], ['article', 'Preprint'], ['paper-conference', 'Conference paper'], ['report', 'Report'], ['thesis', 'Thesis'], ['webpage', 'Web page'], ['dataset', 'Dataset']];
  function form(x, done) {
    const it = x ? merged(x) : { type: 'article-journal' };
    const back = done || (() => citeView(''));
    const F = {};
    const field = (k, label, val, wide, area) => h('label', { className: 'f' + (wide ? ' wide' : '') }, label, (F[k] = h(area ? 'textarea' : 'input', { value: val || '', ...(area ? { rows: area } : { type: 'text' }) })));
    const people = (l) => (l || []).map((a) => a.literal || [a.family, a.given, a.suffix].filter(Boolean).join(', ')).join('\n');
    const kind = h('select', {}, KINDS.concat(KINDS.some((k) => k[0] === it.type) ? [] : [[it.type, it.type]]).map(([v, l]) => h('option', { value: v, selected: v === it.type }, l)));
    const msg = h('p', { className: 'err' });
    const body = h('div', { className: 'scroll' }, h('div', { className: 'pad', style: 'padding-top:12px' }, msg, h('div', { className: 'grid' },
      h('label', { className: 'f wide' }, 'Kind', kind),
      field('title', 'Title', it.title, true, 2),
      h('div', { className: 'wide' }, h('button', { className: 'link', type: 'button', onclick: () => { F.title.value = Refs.sentenceCase(F.title.value); } }, 'Change to sentence case'), h('span', { className: 'note' }, '  then check names')),
      field('author', 'Authors, one per line: Family, Given', people(it.author), true, 3),
      field('year', 'Year', it.issued ? Refs.year(it) : ''), field('volume', 'Volume', it.volume), field('issue', 'Issue', it.issue),
      field('container-title', 'Journal or book', it['container-title'], true),
      field('page', 'Pages or article no.', it.page), field('publisher', 'Publisher', it.publisher), field('URL', it.DOI ? 'DOI' : 'Web address', it.DOI || it.URL))));
    if (it.DOI) F.URL.disabled = true;
    const parsePeople = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const p = l.split(/\s*,\s*/); return p.length > 1 ? { family: p[0], given: p[1], ...(p[2] ? { suffix: p[2] } : {}) } : { literal: l }; });
    const save = () => {
      const v = { type: kind.value, title: F.title.value.trim() };
      if (!v.title) { msg.textContent = 'A title is needed.'; F.title.focus(); return; }
      for (const k of ['volume', 'issue', 'container-title', 'page', 'publisher']) v[k] = F[k].value.trim();
      v.author = parsePeople(F.author.value);
      const y = parseInt(F.year.value, 10);
      v.issued = y ? (it.issued && it.issued['date-parts'][0][0] === y ? it.issued : { 'date-parts': [[y]] }) : '';
      if (x && x.d) {
        const b = base(x), e = {};
        for (const k in v) { const was = b[k] == null ? '' : b[k], is = Array.isArray(v[k]) && !v[k].length ? '' : v[k]; if (JSON.stringify(was) !== JSON.stringify(is)) e[k] = is === '' ? null : is; }
        if ('container-title' in e && b['container-title-short']) e['container-title-short'] = null;
        if (Object.keys(e).length) x.e = e; else delete x.e;
        x.t = Math.round(Date.now() / 1000);
        return back(x);
      }
      const u = F.URL.value.trim(), doi = Refs.findDoi(u);
      const m = { ...(x ? x.m : {}), id: (x && x.m.id) || Refs.nonce() + Refs.nonce(), ...v };
      if (doi) m.DOI = doi; else if (/^https?:/.test(u)) m.URL = u;
      for (const k in m) if (m[k] === '' || (Array.isArray(m[k]) && !m[k].length)) delete m[k];
      if (x) { x.m = m; x.t = Math.round(Date.now() / 1000); return back(x); }
      S.chips.push({ m }); S.sel = S.chips.length - 1; S.card = false; citeView('');
    };
    show(head(x ? 'Paper details' : 'Add by hand', () => back()), body, h('div', { className: 'foot' }, h('span', { className: 'sp' }), h('button', { className: 'btn go', onclick: save }, 'Save')));
    F.title.focus();
  }

  // ---------- talking to the Doc ----------
  const script = (action, extra, more) => new Promise((ok, no) => chrome.runtime.sendMessage({ type: 'script', authuser: ctx.authuser, ...more, payload: { action, docId: ctx.docId, tab: ctx.tab, ...extra } }, (r) => {
    if (chrome.runtime.lastError || !r) return no(Object.assign(new Error('The extension was updated. Reload this Doc and try again.'), { code: 'reload' }));
    r.ok ? ok(r) : no(Object.assign(new Error(r.error), { code: r.code }));
  }));
  async function readDoc() {
    const d = await script('read');
    await keep(d.cites);
    return d;
  }
  // The citations as last read or written, so the sidebar can open without asking Google.
  const citesKey = () => 'cites' + Lib.key(ctx).slice(3);
  function label_(list) {
    const seen = {};
    list.forEach((c, i) => { c.cite = Refs.parse(c.url); c.at = i; if (c.cite) { const n = c.cite.n, k = seen[n] = (seen[n] || 0) + 1; c.key = k > 1 ? n + '.' + k : n; } });
    return list;
  }
  async function keep(list) { label_(list); await store.set({ [citesKey()]: list.map((c) => ({ u: c.url, t: c.text, b: c.before, n: c.note })) }); }
  async function saved() { const v = (await store.get(citesKey()))[citesKey()]; return v ? label_(v.map((c) => ({ url: c.u, text: c.t, before: c.b || '', note: c.n }))) : null; }
  /** After a write: what each citation now says, without reading the Doc again. */
  function wrote(d, updates) { for (const i in updates) { d.cites[i].url = updates[i].url; d.cites[i].text = Fmt.segText(updates[i].segs); } if (S.drawer) D.cites = d.cites.filter((c) => c.cite); return keep(d.cites); }
  const docKey = () => 'doc:' + ctx.docId + ':' + ctx.tab;
  const chosen = async (d) => d.style || (await store.get(docKey()))[docKey()]; // empty until this Doc is formatted
  async function styleFor(d) {
    const g = await store.get([docKey(), 'lastStyle']);
    return g[docKey()] || (d && d.style) || g.lastStyle || 'apa';
  }
  function working(t) { show(head(t), h('div', { className: 'pad' }, h('div', { className: 'spin' }))); }
  function problem(e) {
    if (e.message === 'Unknown request.') return show(head('Update your Google script'), h('div', { className: 'pad' }, h('p', {}, 'This needs the new version of the script. Everything else keeps working without it.'), h('p', { className: 'note' }, 'Settings has the steps. It takes about a minute, and the web app address stays the same.'), h('button', { className: 'btn go', onclick: settings }, 'Open settings')));
    const setup = ['setup', 'signin', 'key', 'network'].includes(e.code);
    show(head(e.code === 'setup' ? 'One-time setup needed' : 'That didn’t work'), h('div', { className: 'pad' }, h('p', {}, e.message), h('p', { className: 'note' }, e.code === 'setup' ? 'Inserting citations already works. Formatting and the reference list need your own Google script, which takes a few minutes to connect.' : 'Nothing in your Doc was changed.'), setup && h('button', { className: 'btn go', onclick: settings }, 'Open settings')));
  }

  async function formatDoc(d, again, quiet) {
    try {
      const edited = !!d; // holds a change of yours, so it must not be thrown away by reading the Doc again
      working('Formatting citations…');
      d = d || await readDoc();
      const good = d.cites.filter((c) => c.cite);
      if (edited && !(await chosen(d))) return firstStyle(d, quiet);
      if (!good.length) return show(head('No citations yet'), h('div', { className: 'pad' }, h('p', {}, 'Insert a citation first, then format.')));
      const missing = new Set(await ensure(good.map((c) => c.cite)));
      // The newest correction to a paper applies everywhere it is cited.
      const newest = new Map();
      for (const c of good) for (const x of c.cite.i) if (x.t) { const n = newest.get(Refs.idOf(x)); if (!n || x.t > n.t) newest.set(Refs.idOf(x), x); }
      const items = new Map(), nonces = new Set();
      for (const c of good) {
        for (const x of c.cite.i) {
          const id = Refs.idOf(x), n = newest.get(id);
          if (n && n !== x) { if (n.e) x.e = n.e; else delete x.e; if (n.m) x.m = n.m; x.t = n.t; }
          if (!(x.d && missing.has(x.d))) items.set(id, merged(x));
        }
        while (nonces.has(c.cite.n)) c.cite.n = Refs.nonce();
        nonces.add(c.cite.n);
      }
      const use = good.filter((c) => c.cite.i.every((x) => items.has(Refs.idOf(x))));
      const id = await styleFor(d), style = await Fmt.getStyle(id), force = d.style !== id;
      await Fmt.abbreviate(items);
      const out = Fmt.run({ style, locales: await Fmt.getLocales(style.lang), items, cites: use.map((c) => ({ id: c.cite.n, cite: c.cite, note: c.note })) });
      const updates = {};
      d.cites.forEach((c, i) => {
        if (!use.includes(c)) return;
        const segs = out.text.get(c.cite.n);
        if (!segs || !segs.length) return;
        const url = Refs.encode({ ...c.cite, f: 1 }, items.get(Refs.idOf(c.cite.i[0])));
        if (!force && url === c.url && Fmt.segText(segs) === c.text) return;
        // Spacing before a citation differs between raised numbers and everything else.
        updates[i] = { url, segs, gap: !out.isNote && c.cite.o !== 'n' && (force || !c.cite.f || c.text === Fmt.HIDDEN) };
      });
      const bib = out.bib && { hanging: out.bib.hanging, numbered: out.bib.numbered, force, entries: out.bib.entries.map((e) => ({ segs: e.segs, url: Refs.itemUrl(items.get(e.id)).split('#')[0] + '#citelist=' + encodeURIComponent(id) })) };
      let r;
      try { r = await script('write', { expect: d.cites.map((c) => c.url), updates, bib }); }
      catch (e) { if (e.code === 'changed' && !again && !edited) return formatDoc(null, true, quiet); if (e.code === 'changed') e.message = 'The Doc was edited while this was being saved. Try again.'; throw e; }
      await wrote(d, updates); S.pending = null; await store.set({ [docKey()]: id }); await noteSeen(good.map((c) => c.cite)); await noteLib(good.map((c) => c.cite), d.name, style.title);
      autoMarks(); // new citations are ready to jump to as well
      if (quiet && !missing.size) return close();
      const titles = [...items.values()].filter((it) => Refs.looksTitleCase(it.title)).length;
      const undated = [...items.values()].filter((it) => !it.issued).length;
      const lost = [...missing], notes = [];
      if (undated) notes.push(h('p', {}, undated + (undated === 1 ? ' paper has' : ' papers have') + ' no year in the online record. ', h('button', { className: 'link', onclick: () => listView('refs') }, 'Add it')));
      if (lost.length) notes.push(h('p', { className: 'err' }, 'No record found for ' + lost.join(', ') + '. Those citations were left as they are and are not in the list.'));
      if (out.isNote && use.some((c) => !c.note && c.cite.o !== 'n')) notes.push(h('p', {}, 'This style puts citations in footnotes. Some of yours are in the main text, so add footnotes in Docs and place those citations there.'));
      if (titles) notes.push(h('p', {}, titles + (titles === 1 ? ' title looks' : ' titles look') + ' like Title Case. APA and many other styles want sentence case. ', h('button', { className: 'link', onclick: () => listView('refs') }, 'Check titles')));
      const n = use.length, k = out.bib ? out.bib.entries.length : 0;
      show(head('Done'), h('div', { className: 'pad' }, h('p', {}, n + (n === 1 ? ' citation' : ' citations') + ' and ' + k + (k === 1 ? ' reference' : ' references') + ' in ' + style.title + '.'), notes, h('button', { className: 'btn go', onclick: close }, 'Close')));
      app.querySelector('.go').focus();
    } catch (e) { problem(e); }
  }

  // Saving an edit restyles the whole Doc, so the first time you choose the style yourself.
  async function firstStyle(d, quiet) {
    const id = await styleFor(d), title = await Fmt.styleTitle(id);
    S.pending = d;
    show(head('Choose a style first'), h('div', { className: 'pad' }, h('p', {}, 'This Doc hasn’t been formatted yet. Saving your change puts all its citations and the reference list in one style.'), h('p', { className: 'note' }, 'Nothing is saved until you choose.'),
      h('div', { className: 'pick' }, h('button', { className: 'btn go', onclick: async () => { await store.set({ [docKey()]: id }); formatDoc(d, false, quiet); } }, 'Use ' + title), h('button', { className: 'btn', onclick: styleView }, 'Another style'), h('button', { className: 'btn', onclick: close }, 'Cancel'))));
  }

  // ---------- style picker ----------
  async function styleView() {
    const now = await styleFor(null);
    let hits = [], on = 0;
    const box = h('div', { className: 'scroll' });
    const pickIt = async (id) => { await store.set({ [docKey()]: id, lastStyle: id }); const { scriptUrl } = await store.get('scriptUrl'); if (scriptUrl) formatDoc(S.pending || undefined); else problem({ code: 'setup', message: 'The style is saved for this Doc.' }); };
    const paintRows = () => { box.replaceChildren(...hits.map((s, i) => h('button', { className: 'row' + (i === on ? ' on' : ''), onclick: () => pickIt(s[0]), onmousemove: () => { on = i; [...box.children].forEach((c, j) => c.classList.toggle('on', j === i)); } }, h('b', {}, s[1]), h('small', {}, s[0] === now && h('span', { className: 'tag' }, 'In use'), s[2] ? 'Same format as ' + s[2] : ''))), ...(hits.length ? [] : [h('div', { className: 'empty' }, 'No style with that name. Try the publisher, or add a .csl file in Settings.')])); fit(); };
    const q = h('input', { type: 'text', placeholder: 'Journal or style name', 'aria-label': 'Journal or style name', spellcheck: false, oninput: async () => { const v = q.value; const r = await Fmt.findStyles(v); if (v === q.value) { hits = r; on = 0; paintRows(); box.scrollTop = 0; } }, onkeydown: (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); on = Math.max(0, Math.min(hits.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1))); paintRows(); box.children[on].scrollIntoView({ block: 'nearest' }); } if (e.key === 'Enter' && hits[on]) pickIt(hits[on][0]); } });
    show(S.drawer && head('Citation style'), h('div', { className: 'search' }, q), box); q.focus();
    hits = await Fmt.findStyles(''); paintRows();
  }

  // ---------- citations and references in this Doc ----------
  async function listView(tab) {
    try {
      if (!S.doc || tab === 'refs') { working('Reading the Doc…'); S.doc = await readDoc(); await ensure(S.doc.cites.filter((c) => c.cite).map((c) => c.cite)); }
      let dirty = false;
      const paint = (which) => {
        const cites = S.doc.cites.filter((c) => c.cite), refs = new Map();
        for (const c of cites) for (const x of c.cite.i) { const k = Refs.idOf(x), o = refs.get(k); if (!o || (x.t || 0) > (o.t || 0)) refs.set(k, x); }
        const rows = which === 'cites'
          ? cites.map((c) => h('button', { className: 'row', onclick: () => editCite(c) }, h('b', {}, c.cite.o === 'n' ? Refs.placeholder(c.cite, merged) : c.text), h('small', {}, c.before.trim() ? '…' + c.before.trim().slice(-55) : 'Start of paragraph')))
          : [...refs.values()].map((x) => ({ x, it: merged(x), bad: Refs.looksTitleCase(merged(x).title) || !merged(x).issued })).sort((a, b) => b.bad - a.bad || Refs.who(a.it).localeCompare(Refs.who(b.it)))
            .map(({ x, it, bad }) => h('button', { className: 'row', onclick: () => form(x, (saved) => { if (saved) dirty = true; paint('refs'); }) }, h('b', {}, Refs.plain(it.title)), h('small', {}, bad && h('span', { className: 'tag warn' }, it.issued ? 'Title Case?' : 'No year'), [authors(it), Refs.year(it), Refs.plain(it['container-title'] || '')].filter(Boolean).join(' · '))));
        show(head('In this Doc'), h('div', { className: 'tabs', role: 'tablist' }, [['cites', 'Citations (' + cites.length + ')'], ['refs', 'Papers (' + refs.size + ')']].map(([k, l]) => h('button', { role: 'tab', 'aria-selected': String(k === which), onclick: () => paint(k) }, l))),
          h('div', { className: 'scroll' }, rows.length ? rows : h('div', { className: 'empty' }, 'No citations in this Doc yet.')),
          dirty && h('div', { className: 'foot' }, h('span', { className: 'sp' }), h('button', { className: 'btn go', onclick: () => formatDoc(S.doc) }, 'Save and format')));
      };
      paint(tab || 'cites');
    } catch (e) { problem(e); }
  }

  // ---------- the drawer's first page ----------
  const D = { cites: null, style: null, busy: false, error: null, turn: 0 };
  function docPapers() {
    return Lib.papers((D.cites || []).map((c) => c.cite)).map((r) => ({ ...r, it: merged(r.x) })).sort((a, b) => Refs.who(a.it).localeCompare(Refs.who(b.it)) || Refs.year(a.it).localeCompare(Refs.year(b.it)));
  }
  function home(quiet) {
    Object.assign(S, { chips: [], sel: null, how: '', own: '', card: false, editing: null, doc: null, pending: null });
    if (S.lib) paintPaper(); else paintHome();
    open_(S.lib && !quiet);
  }
  // Opening shows the saved list. The Doc itself is read only if there is none, and by the library page to check.
  async function open_(check, wait) {
    const at = ctx, list = await saved(); if (at !== ctx) return;
    if (list) {
      const cites = list.filter((c) => c.cite); try { await ensure(cites.map((c) => c.cite)); } catch (e) { /* offline: DOIs stand in */ }
      if (at !== ctx || D.busy) return;
      D.cites = cites; D.error = null; D.style = await Fmt.styleTitle(await styleFor(null)); repaint();
    }
    const set = await store.get(['marksOff', 'flags']); J.off = !!set.marksOff; J.flags = !!set.flags; const { ids, drop } = await marks(); J.all = drop.concat(Object.values(ids)); J.any = J.all.length > 0; repaint();
    if (J.off && J.any && !J.id && S.drawer && !S.lib) dropMarks().catch(() => {});
    if (!list || check) refresh(); else if (!wait) autoMarks();
  }
  // A citation was just inserted. It is in the saved list already, unless this Doc has never been read.
  async function added(m) {
    if (await saved()) return open_(false, true); // its marker comes once Google has saved it
    const cite = Refs.parse(m.url); if (!cite) return;
    try { await ensure([cite]); } catch (e) { return; }
    D.cites = (D.cites || []).concat({ cite, url: m.url, text: m.text, before: '', at: -1, key: cite.n }); repaint();
  }
  const repaint = () => { if (S.view === 'home') paintHome(); else if (S.view === 'paper') paintPaper(); };
  async function refresh() {
    const my = ++D.turn;
    if (!(await store.get('scriptUrl')).scriptUrl) { D.error = 'setup'; D.style = await Fmt.styleTitle(await styleFor(null)); repaint(); return; }
    D.busy = true; repaint();
    try {
      const d = await readDoc(), cites = d.cites.filter((c) => c.cite);
      await ensure(cites.map((c) => c.cite));
      const st = await Fmt.styleTitle(await styleFor(d));
      if (my !== D.turn) return;
      Object.assign(D, { cites, style: st, error: null }); await noteSeen(cites.map((c) => c.cite)); await noteLib(cites.map((c) => c.cite), d.name, await chosen(d) ? st : '');
      autoMarks();
    } catch (e) { if (my !== D.turn) return; D.error = e; }
    D.busy = false;
    repaint();
  }
  // Click a paper to go to it in the Doc. Each further click goes to its next citation.
  // Google Docs can only go to its own markers, so the first click in a Doc puts a bookmark at every citation.
  // From then on a click needs no script. Settings can have them taken out when the sidebar closes.
  const J = { id: null, k: 0, note: '', turn: 0, any: false };
  const marksKey = () => 'spots' + Lib.key(ctx).slice(3);
  async function marks() { // { citation: bookmark }; the version before kept a plain list
    const old = 'marks:' + ctx.docId + ':' + ctx.tab, g = await store.get([marksKey(), old]);
    return { ids: g[marksKey()] || {}, drop: g[old] || [] };
  }
  const setMarks = async (payload) => {
    await script('mark', payload, { marks: marksKey() });
    await store.remove('marks:' + ctx.docId + ':' + ctx.tab); // the older version's list
    J.all = Object.values((await marks()).ids); J.any = J.all.length > 0; repaint();
  };
  let line = Promise.resolve(); // one bookmark job at a time
  const inLine = (job) => { const p = line.then(job); line = p.catch(() => {}); return p; };
  const inText = () => (D.cites || []).filter((c) => c.url && c.cite.o !== 'n');
  /** Bookmarks for citations that have none yet; those of deleted citations go. */
  const addMarks = (anew) => inLine(async () => {
    const m = await marks(), ids = anew ? {} : m.ids, drop = anew ? m.drop.concat(Object.values(m.ids)) : m.drop, all = inText(), keys = new Set(all.map((c) => c.key));
    const want = all.filter((c) => !ids[c.key]).map((c) => ({ at: c.at, url: c.url, key: c.key }));
    for (const k in ids) if (!keys.has(k)) drop.push(ids[k]);
    if (want.length) await setMarks({ drop, want });
  });
  const dropMarks = () => inLine(async () => { const { ids, drop } = await marks(); drop.push(...Object.values(ids)); if (drop.length) await setMarks({ drop }); });
  // In the background, whenever the sidebar has a list: every citation without a marker gets one.
  // Not in a Doc whose bookmarks you removed yourself, until you click a paper there again.
  const noKey = () => 'nospots' + Lib.key(ctx).slice(3);
  async function autoMarks() {
    if (!S.drawer || S.lib || J.off || (await store.get(noKey()))[noKey()]) return;
    addMarks().catch(() => {}); // a click tries again, and says what is wrong
  }
  async function jumpTo(x, same) {
    const id = Refs.idOf(x), mine = inText().filter((c) => c.cite.i.some((y) => Refs.idOf(y) === id)), my = ++J.turn;
    const say = (t) => { J.note = t; if (S.view === 'home') paintHome(); };
    if (!same) J.k = J.id === id ? (J.k + 1) % (mine.length || 1) : 0;
    J.id = id;
    if (!mine.length) return say(D.cites ? 'Only in the reference list' : 'Still reading the Doc');
    try {
      let { ids } = await marks(), known = !same; // after a second try, don't start over again
      const c = mine[J.k];
      if (!ids[c.key]) {
        known = false; say(Object.keys(ids).length ? 'Going there…' : 'Getting this Doc ready for jumps. Only needed once…');
        await store.remove(noKey()); await addMarks(); ids = (await marks()).ids;
        if (my !== J.turn) return;
      }
      if (!ids[c.key]) { say('I couldn’t find it, so the list was refreshed. Click to try again'); return refresh(); }
      say(mine.length > 1 ? 'Showing ' + (J.k + 1) + ' of ' + mine.length + '. Click for the next' : 'Showing in the Doc');
      J.last = { x, key: c.key };
      send({ type: 'jump', mark: ids[c.key], known });
    } catch (e) { if (my !== J.turn) return; J.id = null; problem(e); }
  }
  // Bookmarks can get lost, for example when a paragraph is cut and pasted. Then put them all again.
  async function jumped(m) {
    if (m.ok || !J.last) return;
    if (!m.known) { J.note = 'Google Docs didn’t move. You may already be there'; if (S.view === 'home') paintHome(); return; }
    try {
      J.note = 'Going there…'; if (S.view === 'home') paintHome();
      await addMarks(true);
      jumpTo(J.last.x, true);
    } catch (e) { problem(e); }
  }
  addEventListener('pagehide', () => { if (ctx && J.off && J.any && !S.lib) chrome.runtime.sendMessage({ type: 'script', authuser: ctx.authuser, marks: marksKey(), payload: { action: 'mark', docId: ctx.docId, tab: ctx.tab, drop: J.all } }); });
  function paintHome() {
    const old = app.querySelector('.docs-list'), top = old ? old.scrollTop : 0, papers = docPapers();
    const q = h('input', { type: 'text', placeholder: 'Keywords, author, or DOI', 'aria-label': 'Search for a paper', spellcheck: false, autocomplete: 'off', oninput: () => { if (q.value.trim()) citeView(q.value); } });
    const menu = h('div', { className: 'menu', role: 'menu', hidden: true }, [
      ['Link typed citations', scanView], ['Edit citations', () => listView('cites')], ['Put reference list at the cursor', () => send({ type: 'here' })],
      ['Export references', exportView], ['Open the library', () => chrome.runtime.sendMessage({ type: 'library', doc: ctx })], ['Unformat citations', unformatView], ['Remove citation links', stripView], J.any && ['Remove jump bookmarks', async () => { try { working('Removing the bookmarks…'); await store.set({ [noKey()]: true }); await dropMarks(); J.id = null; home(); } catch (e) { problem(e); } }], ['Settings', settings]
    ].filter(Boolean).map(([l, f]) => h('button', { role: 'menuitem', onclick: () => { menu.hidden = true; f(); } }, l)));
    const rows = papers.map(({ x, it, n }) => h('div', { className: 'paper' + (Refs.idOf(x) === J.id ? ' at' : '') },
      h('button', { className: 'row', title: 'Show where it is cited', onclick: () => jumpTo(x) }, h('b', {}, Refs.plain(it.title)), h('small', {}, authors(it)), h('small', {}, [Refs.plain(it['container-title'] || it.publisher || ''), Refs.year(it), n > 1 ? 'cited ' + n + ' times' : n ? '' : 'reference list only'].filter(Boolean).join(' · ')), Refs.idOf(x) === J.id && J.note && h('small', { className: 'where', role: 'status' }, J.note)),
      h('button', { className: 'link', 'aria-label': 'Edit ' + Refs.plain(it.title).slice(0, 60), onclick: () => editPaper(x) }, 'Edit')));
    const note = D.error === 'setup' ? h('div', { className: 'empty' }, h('p', {}, 'You can insert citations now. To list and format them, connect your Google script once.'), h('button', { className: 'btn', onclick: settings }, 'Open settings'))
      : D.error && !papers.length ? h('div', { className: 'empty err' }, D.error.message)
        : !papers.length ? h('div', { className: 'empty' }, D.busy || !D.cites ? 'Reading the Doc…' : 'No citations yet. Search above, or use Link typed citations in the menu below.') : null;
    app.replaceChildren(
      h('div', { className: 'head' }, h('img', { src: 'icons/48.png', alt: '', width: 24, height: 24 }), h('h1', {}, 'CiteStack'), h('span', { className: 'sp' }), h('button', { className: 'x', title: 'Close', 'aria-label': 'Close sidebar', onclick: shut }, '×')),
      h('div', { className: 'search box' }, q),
      h('div', { className: 'sub' }, h('span', {}, 'In this Doc' + (papers.length ? ' (' + papers.length + ')' : '')), h('span', { className: 'sp' }), D.busy ? h('span', { className: 'spin' }) : [J.any && h('button', { className: 'link', title: 'The blue bookmark flags beside your citations', onclick: async () => { J.flags = !J.flags; await store.set({ flags: J.flags }); paintHome(); } }, J.flags ? 'Hide flags' : 'Show flags'), h('button', { className: 'link', title: 'Read the Doc again', onclick: refresh }, 'Refresh')]),
      h('div', { className: 'scroll docs-list' }, note || rows),
      h('div', { className: 'dock' }, menu,
        h('div', { className: 'pair' }, h('button', { className: 'btn style', title: D.style || '', onclick: styleView }, h('span', {}, D.style || 'Citation style')), h('button', { className: 'btn', 'aria-haspopup': 'menu', onclick: (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; if (!menu.hidden) menu.querySelector('button').focus(); } }, 'More')),
        h('button', { className: 'btn go wide', onclick: () => formatDoc() }, 'Format citations')));
    S.view = 'home';
    app.querySelector('.docs-list').scrollTop = top;
  }
  document.addEventListener('click', (e) => { const m = app.querySelector('.menu'); if (m && !m.hidden && !m.contains(e.target)) m.hidden = true; });

  // Correct a paper from the drawer: the change goes to every place it is cited.
  async function editPaper(x) {
    try {
      working('Reading the Doc…');
      const d = await readDoc(); await ensure(d.cites.filter((c) => c.cite).map((c) => c.cite));
      const mine = d.cites.filter((c) => c.cite).flatMap((c) => c.cite.i).filter((y) => Refs.idOf(y) === Refs.idOf(x)).sort((a, b) => (b.t || 0) - (a.t || 0))[0];
      if (!mine) return home();
      form(mine, (saved) => { if (saved) formatDoc(d); else home(true); });
    } catch (e) { problem(e); }
  }

  // ---------- one paper, on the library page ----------
  function paintPaper() {
    const p = S.pid && docPapers().find((y) => Refs.idOf(y.x) === S.pid), old = app.querySelector('.hub'), top = old ? old.scrollTop : 0;
    const err = D.error && (D.error === 'setup' ? 'Connect your Google script first. Settings has the steps.' : D.error.message);
    if (!p) {
      show(h('div', { className: 'empty hub' }, D.busy || (!D.cites && !err) ? h('p', {}, 'Reading the Doc…') : err ? [h('p', { className: 'err' }, err), h('p', {}, 'Nothing in your Doc was changed.'), h('div', { className: 'pick' }, h('button', { className: 'btn', onclick: refresh }, 'Try again'), h('button', { className: 'btn', onclick: settings }, 'Settings'))]
        : !D.cites.length ? [h('p', {}, 'No linked citations in this Doc yet.'), h('p', {}, 'If its citations are plain text, CiteStack can find them and link them to the reference list.'), h('button', { className: 'btn go', onclick: scanView }, 'Link typed citations')]
          : h('p', {}, S.pid ? 'This paper is no longer cited in the Doc.' : 'Choose a paper to see its details and everywhere it is cited.')));
      S.view = 'paper'; return;
    }
    const { x, it } = p, mine = D.cites.filter((c) => c.cite.i.some((y) => Refs.idOf(y) === S.pid));
    const where = [Refs.plain(it['container-title'] || it.publisher || ''), Refs.year(it), it.volume && it.volume + (it.issue ? '(' + it.issue + ')' : ''), it.page].filter(Boolean).join(', ');
    show(h('div', { className: 'head' }, h('span', { className: 'sp' }), D.busy && h('span', { className: 'spin', title: 'Reading the Doc' }), h('button', { className: 'x', title: 'Close', 'aria-label': 'Close paper', onclick: shut }, '×')),
      h('div', { className: 'scroll hub' }, h('div', { className: 'about' }, h('h1', {}, Refs.plain(it.title)), h('p', {}, (it.author || it.editor || []).map((a) => a.literal || [a.given, a.family].filter(Boolean).join(' ')).join(', ') || 'No author'), h('p', { className: 'note' }, where),
        it.DOI && h('p', {}, h('a', { className: 'link', href: Refs.doiUrl(it.DOI), target: '_blank', rel: 'noopener' }, it.DOI)),
        Lib.flag(it) && h('p', {}, h('span', { className: 'tag warn' }, Lib.flag(it)), { 'No year': 'The online record has no year.', 'Title Case?': 'Many styles want sentence case.', Preprint: 'Check for a published version.' }[Lib.flag(it)]),
        h('div', { className: 'pick' }, h('button', { className: 'btn go', onclick: () => editPaper(x) }, 'Edit details'), h('button', { className: 'btn', onclick: () => swapView(p) }, 'Replace paper'))),
      h('div', { className: 'sec' }, 'Cited ' + (mine.length === 1 ? 'once' : mine.length + ' times') + '. Click ' + (mine.length === 1 ? 'it' : 'one') + ' to change its page or wording.'),
      mine.map((c) => h('button', { className: 'row', onclick: () => { S.doc = null; editCite(c, true); } }, h('span', { className: 'ctx' }, c.before.trim() && (c.before.length > 55 ? '…' : '') + c.before.trim().slice(-55) + ' ', h('b', {}, c.cite.o === 'n' ? Refs.placeholder(c.cite, merged) : c.text)), c.note ? h('small', {}, 'Footnote ' + c.note) : c.cite.o === 'n' ? h('small', {}, 'Reference list only') : '')),
      err && h('p', { className: 'empty err' }, err)));
    S.view = 'paper'; app.querySelector('.hub').scrollTop = top;
  }
  // Swap one paper for another everywhere this Doc cites it.
  function swapView(p) {
    finder('Replace with…', () => home(true), '', (it) => {
      const n = D.cites.filter((c) => c.cite.i.some((y) => Refs.idOf(y) === S.pid)), pages = n.some((c) => c.cite.i.some((y) => y.p && Refs.idOf(y) === S.pid));
      if ('doi:' + it.DOI === S.pid) return home(true);
      show(head('Replace this paper?', () => swapView(p)), h('div', { className: 'pad' }, h('p', { className: 'note' }, 'Now'), h('p', {}, h('b', {}, Refs.plain(p.it.title)), ' (' + Refs.who(p.it) + ', ' + Refs.year(p.it) + ')'), h('p', { className: 'note' }, 'New'), h('p', {}, h('b', {}, Refs.plain(it.title)), ' (' + Refs.who(it) + ', ' + Refs.year(it) + ')'),
        h('p', {}, 'This changes ' + n.length + (n.length === 1 ? ' citation' : ' citations') + ' and the reference list in the Doc.' + (pages ? ' Page numbers stay as they are, so check them.' : '')), h('button', { className: 'btn go', onclick: () => swap(S.pid, it.DOI) }, 'Replace')));
    });
  }
  async function swap(from, doi) {
    try {
      working('Replacing the paper…');
      const d = await readDoc(), to = 'doi:' + doi; let n = 0;
      for (const c of d.cites) {
        if (!c.cite || !c.cite.i.some((y) => Refs.idOf(y) === from)) continue;
        const has = c.cite.i.some((y) => Refs.idOf(y) === to); n++;
        c.cite.i = c.cite.i.flatMap((y) => Refs.idOf(y) !== from ? [y] : has ? [] : [{ d: doi, ...Object.fromEntries(['p', 'a', 'z', 's'].filter((k) => y[k]).map((k) => [k, y[k]])) }]);
      }
      if (!n) return home();
      S.pid = to; send({ type: 'select', id: to });
      await formatDoc(d);
    } catch (e) { problem(e); }
  }

  // ---------- export and unformat ----------
  async function exportView() {
    try {
      working('Reading the Doc…');
      const d = await readDoc(), cites = d.cites.filter((c) => c.cite);
      await ensure(cites.map((c) => c.cite)); D.cites = cites;
      const items = docPapers().map((p) => p.it);
      if (!items.length) return show(head('Export references'), h('div', { className: 'pad' }, h('p', {}, 'No linked citations in this Doc yet.')));
      const name = (d.name || 'references').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim().slice(0, 80) || 'references', said = h('p', { className: 'note', role: 'status' });
      const save = (ext, text, type) => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name + ext }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); said.textContent = 'Saved ' + name + ext + ' to your downloads.'; };
      show(head('Export references'), h('div', { className: 'pad' }, h('p', {}, items.length + (items.length === 1 ? ' paper' : ' papers') + ' cited in this Doc, with your corrections.'),
        h('div', { className: 'pick' }, h('button', { className: 'btn', onclick: () => save('.bib', Export.bibtex(items), 'application/x-bibtex') }, 'BibTeX (.bib)'), h('button', { className: 'btn', onclick: () => save('.ris', Export.ris(items), 'application/x-research-info-systems') }, 'RIS (.ris)')), h('p', { className: 'note', style: 'margin-top:10px' }, 'Zotero, Paperpile and EndNote open either one.'), said));
    } catch (e) { problem(e); }
  }
  function unformatView() {
    show(head('Unformat citations'), h('div', { className: 'pad' }, h('p', {}, 'This turns every linked citation back into a plain working form, like (Rad & Ginges, 2018), whatever style the Doc is in. That is easier to read while you edit a numbered draft.'), h('p', {}, 'The links stay, and the reference list is left alone. Format citations brings the style back.'), h('button', { className: 'btn go', onclick: unformat }, 'Unformat')));
  }
  async function unformat() {
    try {
      working('Unformatting…');
      const d = await readDoc(), good = d.cites.filter((c) => c.cite);
      const lost = new Set(await ensure(good.map((c) => c.cite))), updates = {}; let n = 0;
      d.cites.forEach((c, i) => {
        if (!c.cite || c.cite.i.some((x) => x.d && lost.has(x.d))) return;
        const { f, ...cite } = c.cite, text = Refs.placeholder(cite, merged);
        updates[i] = { url: Refs.encode(cite, merged(cite.i[0])), segs: [{ t: text }], gap: !c.note }; n++;
      });
      if (n) { await script('write', { expect: d.cites.map((c) => c.url), updates }); await wrote(d, updates); }
      show(head('Done'), h('div', { className: 'pad' }, h('p', {}, n + (n === 1 ? ' citation is' : ' citations are') + ' unformatted.'), h('button', { className: 'btn go', onclick: close }, 'Close')));
    } catch (e) { problem(e); }
  }

  // A clean copy for submission: same words and look, no CiteStack links.
  async function stripView() {
    try {
      working('Reading the Doc…');
      const d = await readDoc(), n = d.cites.length;
      if (!n) return show(head('Remove citation links'), h('div', { className: 'pad' }, h('p', {}, 'No citation links in this Doc.')));
      show(head('Remove citation links'), h('div', { className: 'pad' }, h('p', {}, 'Use this on a copy you are about to submit. In Docs, choose File > Make a copy, then run it there.'),
        h('p', {}, 'You are in “' + d.name + '”. This turns ' + n + (n === 1 ? ' citation' : ' citations') + ' and the reference list into ordinary text. The wording stays the same, and web addresses printed in the list stay clickable. This Doc can’t be renumbered or restyled afterwards, unless you link the citations again.'),
        h('div', { className: 'pick' }, h('button', { className: 'btn go', onclick: strip }, 'Remove links here'), h('button', { className: 'btn', onclick: close }, 'Cancel'))));
    } catch (e) { problem(e); }
  }
  async function strip() {
    try {
      working('Removing links…');
      const scan = await script('scan'), links = [];
      scan.els.forEach((e, el) => {
        const add = (start, end, url, keep) => links.push({ el, start, end, text: e.t.slice(start, end), url, ...(keep ? { keep: true } : {}) });
        (e.own || []).forEach(([a, b]) => add(a, b + 1, null));
        if (e.list && e.t) { add(0, e.t.length, null, true); if (e.list !== 'extra') { const m = e.t.match(/https?:\/\/\S+$/); if (m) add(m.index, e.t.length, m[0]); } }
      });
      const r = await script('link', { count: scan.els.length, links });
      await store.remove(seenKey()); D.cites = []; await keep([]); await dropMarks();
      show(head('Done'), h('div', { className: 'pad' }, h('p', {}, r.failed.length ? r.failed.length + ' links could not be removed. Run it once more.' : 'The citation links are gone. The wording is unchanged.'), h('button', { className: 'btn go', onclick: close }, 'Close')));
    } catch (e) { problem(e); }
  }

  // ---------- linking citations that were typed by hand ----------
  const V = { els: [], entries: [], cites: [], off: new Set(), picks: new Map(), mode: '', tab: null };
  const hash = (t) => { let a = 5381; for (const c of t) a = ((a * 33) ^ c.codePointAt(0)) >>> 0; return a.toString(36) + t.length; };
  const usable = (e) => !!e && (e.st === 'sure' || e.st === 'text');
  const label = (it) => [authors(it), Refs.year(it), Refs.plain(it['container-title'] || it.publisher || '')].filter(Boolean).join(' · ');

  async function scanView() {
    const bar = h('div', { className: 'bar' }, h('i', {})), say = h('p', {}, 'Reading the Doc…');
    show(head('Link typed citations'), h('div', { className: 'pad' }, say, bar, h('p', { className: 'note' }, 'Nothing changes until you approve it.')));
    try {
      const [scan, doc] = [await script('scan'), await readDoc()];
      const found = Scan.findList(scan.els);
      Object.assign(V, { els: scan.els, numbered: found.numbered, off: new Set(), picks: new Map(), tab: null });
      // Papers already cited with CiteStack count too, so typed citations of them can be linked.
      const linked = doc.cites.filter((c) => c.cite).map((c) => c.cite), known = new Map();
      await ensure(linked);
      for (const c of linked) for (const x of c.i) known.set(Refs.idOf(x), x.d ? { d: x.d, ...(x.e ? { e: x.e, t: x.t } : {}) } : { m: x.m, ...(x.t ? { t: x.t } : {}) });
      V.entries = found.entries.map((e) => ({ ...e, st: 'none' }));
      if (!V.entries.length && !known.size) return show(head('No reference list found'), h('div', { className: 'pad' }, h('p', {}, found.found ? 'There is a references heading, but nothing under it to read.' : 'This looks for a line that says References, Bibliography or Works Cited, with the papers listed under it. Add that heading above your list and run this again.')));
      await matchEntries((n, all) => { say.textContent = 'Finding papers: ' + n + ' of ' + all; bar.firstChild.style.width = Math.round(100 * n / all) + '%'; });
      for (const x of known.values()) V.entries.push({ own: true, st: 'sure', x, els: [], text: '', raw: '' });
      resolve(); review();
    } catch (e) { problem(e); }
  }

  async function matchEntries(progress) {
    const email = await mail(), all = V.entries, set = (e, it, how) => { e.st = how; e.x = { d: it.DOI }; S.items.set('doi:' + it.DOI, it); };
    const saved = await store.get(all.map((e) => 'match:' + hash(e.text)));
    const todo = [];
    for (const e of all) {
      const m = saved['match:' + hash(e.text)];
      // Misses and doubts from an older version are looked up again; settled papers are kept.
      if (m && (m.v === 2 || (m.it && m.how === 'sure')) && Date.now() - m.at < 30 * 864e5) { if (m.it) set(e, m.it, m.how); else fromText(e); } else todo.push(e);
    }
    let n = all.length - todo.length; progress(n, all.length);
    const keep = async (e, it, how, slim) => {
      if (it) { set(e, it, how); await remember(it, false, slim); } else fromText(e);
      await store.set({ ['match:' + hash(e.text)]: { it: it || null, how, v: 2, at: Date.now() } });
      progress(++n, all.length);
    };
    // A DOI in the entry settles it, unless it opens some other paper.
    const withDoi = todo.filter((e) => Refs.findDoi(e.text)), left = todo.filter((e) => !Refs.findDoi(e.text));
    if (withDoi.length) {
      const { items } = await Refs.byDois([...new Set(withDoi.map((e) => Refs.findDoi(e.text)))], { mail: email });
      for (const e of withDoi) {
        const it = items.get(Refs.findDoi(e.text));
        if (!it) { left.push(e); continue; }
        const s = Scan.score(e.text, it);
        await keep(e, it, s.title >= 0.6 || (s.author && s.gap <= 2 && s.journal) ? 'sure' : 'check');
      }
    }
    for (const e of left) {
      const list = await Refs.search(e.text.replace(/https?:\/\/\S+/g, '').slice(0, 350), { mail: email, rows: 6 });
      const b = Scan.best(e.text, list);
      await keep(e, b && b.it, b && b.how, b && (b.it.type === 'article' || b.it.type === 'book'));
    }
  }
  // No DOI agency knows it (many books, reports): use the details typed in the list.
  function fromText(e) {
    const m = Scan.parseEntry(e.text); if (m) delete m._book;
    if (m && (m.author || m.editor) && m.issued) { e.st = 'text'; e.x = { m: { id: 'l' + hash(e.text), ...m } }; } else { e.st = 'none'; delete e.x; }
  }

  // Publishers leave gaps in their records (a chapter with no year, say). Your own list fills them.
  function fillGaps(e) {
    if (e.own || e.st !== 'sure' || !e.x || !e.x.d) return;
    const it = merged(e.x), had = e.x.e || {}, m = Scan.parseEntry(e.text) || {}, y = parseInt((Scan.entryYear(e.text) || '').split('/').pop(), 10), add = {};
    const want = { 'article-journal': ['volume', 'issue', 'page'], chapter: ['page', 'publisher', 'editor'], book: ['publisher'] }[it.type] || [];
    if (!it.issued && !('issued' in had) && y) add.issued = { 'date-parts': [[y]] };
    for (const k of want) if (!it[k] && !(k in had) && m[k]) add[k] = m[k];
    if (Object.keys(add).length) { e.x.e = { ...had, ...add }; e.x.t = Math.round(Date.now() / 1000); }
  }

  function resolve() {
    V.entries.forEach(fillGaps);
    const refs = [], seen = new Map(), byNum = new Map(), skip = new Set();
    V.entries.forEach((e, k) => {
      e.els.forEach((i) => skip.add(i));
      if (e.num != null) byNum.set(e.num, k);
      const it = e.x && merged(e.x), id = e.x && Refs.idOf(e.x);
      e.same = usable(e) && seen.has(id) ? seen.get(id) : null;
      if (usable(e) && !seen.has(id)) seen.set(id, k);
      if (e.same == null) refs.push(Scan.makeRef(k, { item: usable(e) ? it : null, text: e.text }));
      else { const r = refs.find((q) => q.key === e.same), more = Scan.makeRef(k, { item: it, text: e.text }); more.years.forEach((y) => r.years.add(y)); r.sets.push(...more.sets); }
    });
    const got = Scan.findCitations(V.els, refs, { numberedList: V.numbered, byNum, skip });
    V.mode = got.mode;
    V.cites = got.list.map((c) => {
      const id = c.el + ':' + c.start, o = { ...c, id };
      if (c.ask) { const k = V.picks.get(id); if (k == null) return { ...o, items: null, why: 'ask' }; o.items = [{ ...c.items[0], key: k }]; o.picked = true; }
      if (!o.items) return o;
      const no = o.items.map((x) => V.entries[x.key]).filter((e) => !usable(e));
      return no.length ? { ...o, items: null, why: 'paper', needs: no } : o;
    });
    V.used = new Set(V.cites.flatMap((c) => (c.items || []).map((x) => x.key)));
  }

  function yearMoved(e) {
    if (e.st !== 'sure' || e.own) return null;
    const t = (Scan.entryYear(e.text) || '').split('/'), a = parseInt(t[t.length - 1], 10), b = parseInt(Refs.year(merged(e.x)), 10);
    return a && b && a !== b ? [a, b, t.length > 1 ? parseInt(t[0], 10) : 0] : null;
  }
  function review(tab) {
    const list = V.entries.filter((e) => !e.own), ready = V.cites.filter((c) => c.items), on = ready.filter((c) => !V.off.has(c.id));
    const badCites = V.cites.filter((c) => !c.items && c.why !== 'paper'), badPapers = list.filter((e) => !usable(e) && !e.left), moved = list.filter(yearMoved);
    // Nearly every journal article has a DOI, so one without a record may be mistyped or not exist.
    const odd = list.filter((e) => e.st === 'text' && !e.fine && e.x.m.type === 'article-journal');
    const look_ = badCites.length + badPapers.length + moved.length + odd.length;
    tab = tab || V.tab || (look_ ? 'look' : 'cites'); V.tab = tab;
    const at = app.querySelector('.scroll') && app.querySelector('.scroll').scrollTop;
    const ctx_ = (c) => (c.before.trim() ? '…' + c.before.trim().slice(-55) : 'Start of paragraph');
    const paper = (e) => {
      const it = e.x && merged(e.x), y = yearMoved(e);
      const tag = e.left ? 'Left as text' : { check: 'Is this it?', none: 'No match', text: e.x && e.x.m && e.x.m.type === 'article-journal' && !e.fine ? 'No online record' : 'From your list' }[e.st];
      return h('button', { className: 'row', onclick: () => paperView(e) }, h('b', {}, it ? Refs.plain(it.title) : e.raw), h('small', {}, tag && h('span', { className: 'tag' + ((e.st === 'text' && tag !== 'No online record') || e.left ? '' : ' warn') }, tag), y && h('span', { className: 'tag warn' }, 'Year ' + y[0] + ' → ' + y[1]), usable(e) && !V.used.has(V.entries.indexOf(e)) && e.same == null && h('span', { className: 'tag' }, 'Not cited'), it ? label(it) : 'Click to find it'));
    };
    const why = (c) => c.why === 'number' ? 'A number here isn’t in your list' : 'Not in your list' + (c.which ? ': ' + c.which.join('; ') : '');
    const rows = tab === 'papers' ? list.map(paper) : tab === 'cites'
      ? ready.map((c) => h('label', { className: 'row tick' }, h('input', { type: 'checkbox', checked: !V.off.has(c.id), onchange: (e) => { if (e.target.checked) V.off.delete(c.id); else V.off.add(c.id); review('cites'); } }), h('span', {}, h('b', {}, c.raw), h('small', {}, ctx_(c)))))
      : [...badPapers.map(paper),
        ...badCites.map((c) => h('div', { className: 'row still' }, h('b', {}, c.raw), h('small', {}, c.why === 'ask' ? 'Which paper is this?' : why(c)),
          c.why === 'ask' && h('div', { className: 'pick' }, c.ask.map((k) => { const e = V.entries[k]; return h('button', { className: 'btn', disabled: !usable(e), onclick: () => { V.picks.set(c.id, k); resolve(); review('look'); } }, e.x ? (merged(e.x).author || []).map((a) => a.family || a.literal).slice(0, 4).join(', ') + ' ' + Refs.year(merged(e.x)) + ': ' + Refs.plain(merged(e.x).title).slice(0, 48) : e.raw.slice(0, 70)); })))),
        ...odd.map(paper), ...moved.map(paper)];
    const held = V.cites.filter((c) => c.why === 'paper').length;
    const sum = V.cites.length + (V.cites.length === 1 ? ' typed citation' : ' typed citations') + ' found, ' + ready.length + ' ready to link.' + (held ? ' ' + held + (held === 1 ? ' waits' : ' wait') + ' for a paper you haven’t confirmed.' : '');
    // Numbers left as typed don't move when the rest are renumbered.
    const loose = V.mode !== 'names' ? V.cites.length - on.length : 0;
    const box = h('div', { className: 'scroll' }, rows.length ? rows : h('div', { className: 'empty' }, tab === 'look' ? 'Nothing needs a look.' : tab === 'cites' ? 'No typed citations matched your list.' : 'No papers found.'));
    show(head('Review before linking'), h('div', { className: 'pad tight' }, h('p', {}, sum), h('p', { className: 'note' }, 'Your Doc hasn’t changed. Linking keeps the wording as it is.'), loose > 0 && h('p', { className: 'err' }, (loose === 1 ? 'One numbered citation' : loose + ' numbered citations') + ' won’t be linked. If you change the style later, they keep their old number and may point to the wrong paper.')),
      h('div', { className: 'tabs', role: 'tablist' }, [['look', 'To check (' + look_ + ')'], ['cites', 'Citations (' + ready.length + ')'], ['papers', 'Papers (' + list.length + ')']].map(([k, l]) => h('button', { role: 'tab', 'aria-selected': String(k === tab), onclick: () => { app.querySelector('.scroll').scrollTop = 0; review(k); } }, l))),
      box, h('div', { className: 'foot' }, h('span', { className: 'sp' }), h('button', { className: 'btn go', disabled: !on.length, onclick: () => linkAll(on) }, 'Link ' + on.length + (on.length === 1 ? ' citation' : ' citations'))));
    if (at) box.scrollTop = at;
  }

  function paperView(e) {
    const back = () => { resolve(); review(); }, it = e.x && merged(e.x), y = yearMoved(e);
    const mine = () => { const m = Scan.parseEntry(e.text) || { type: 'article-journal', title: e.text.slice(0, 200), author: Scan.entryAuthors(e.text) }; delete m._book; const x = e.st === 'text' ? e.x : { m: { id: 'l' + hash(e.text), ...m } }; form(x, (ok) => { if (ok) { e.x = x; e.st = 'text'; e.fine = true; e.left = false; back(); } else paperView(e); }); };
    show(head(e.st === 'check' ? 'Is this the paper?' : 'Paper', back), h('div', { className: 'scroll' }, h('div', { className: 'pad', style: 'padding-top:12px' },
      h('p', { className: 'note' }, 'In your list'), h('p', {}, e.raw),
      it && h('p', { className: 'note' }, e.st === 'text' ? 'Read from your list, because no online record matched' : 'Online record'), it && h('p', {}, h('strong', {}, Refs.plain(it.title)), h('br', {}), label(it), it.DOI ? h('br', {}) : '', it.DOI || ''),
      y && h('p', {}, 'Your list says ' + y[0] + '. The record gives ' + y[1] + ', the year of the printed issue, and formatting will use that. ', h('button', { className: 'link', onclick: () => { e.x.e = { ...(e.x.e || {}), issued: { 'date-parts': [[y[0]]] }, ...(y[2] ? { 'original-date': { 'date-parts': [[y[2]]] } } : {}) }; e.x.t = Math.round(Date.now() / 1000); back(); } }, 'Keep ' + y[0])),
      h('div', { className: 'pick' },
        e.st === 'check' && h('button', { className: 'btn go', onclick: async () => { e.st = 'sure'; e.left = false; await store.set({ ['match:' + hash(e.text)]: { it: base(e.x), how: 'sure', v: 2, at: Date.now() } }); back(); } }, 'Yes, use it'),
        h('button', { className: 'btn', onclick: () => pickView(e) }, 'Find another'),
        h('button', { className: 'btn', onclick: mine }, e.st === 'text' ? 'Fix details' : 'Type the details'),
        e.st === 'text' && !e.fine && h('button', { className: 'btn', onclick: () => { e.fine = true; back(); } }, 'It’s fine'),
        !usable(e) && !e.left && h('button', { className: 'btn', onclick: () => { e.left = true; back(); } }, 'Leave as text')))));
  }
  function finder(title, back, start, onPick) {
    let my = 0, t;
    const box = h('div', { className: 'scroll' }), draw_ = (l, none) => { box.replaceChildren(...(l.length ? l.map((it) => h('button', { className: 'row', onclick: async () => { it = { ...it }; delete it._under; await remember(it, false, it.type === 'article' || it.type === 'book'); onPick(it); } }, h('b', {}, Refs.plain(it.title)), h('small', {}, it.type === 'article' && h('span', { className: 'tag warn' }, 'Preprint'), label(it)))) : none ? [h('div', { className: 'empty' }, none)] : [])); fit(); };
    const go = async (v) => {
      const n = ++my, doi = Refs.findDoi(v); draw_([], 'Searching…');
      try { const l = doi ? [...(await Refs.byDois([doi], { mail: await mail() })).items.values()] : await Refs.searchVersions(v, { mail: await mail() }); if (n === my) draw_(l, 'Nothing found. Try the first author, the year and a word from the title.'); }
      catch (x) { if (n === my) draw_([], 'The lookup service could not be reached. Try again in a moment.'); }
    };
    const q = h('input', { type: 'text', placeholder: 'Keywords, or paste a DOI', 'aria-label': 'Search for a paper', spellcheck: false, oninput: () => { clearTimeout(t); const v = q.value.trim(); if (v.length > 2) t = setTimeout(go, 400, v); } });
    show(head(title, back), h('div', { className: 'search' }, q), box); q.focus();
    if (start) go(start);
  }
  const pickView = (e) => finder('Find the paper', () => paperView(e), e.text.replace(/https?:\/\/\S+/g, '').slice(0, 350), async (it) => {
    e.x = { d: it.DOI }; e.st = 'sure'; e.left = false;
    await store.set({ ['match:' + hash(e.text)]: { it, how: 'sure', v: 2, at: Date.now() } }); resolve(); review();
  });

  async function linkAll(on) {
    working('Linking citations…');
    try {
      const links = [], used = new Set();
      for (const c of on) {
        const i = c.items.map(({ key, ...rest }) => { used.add(key); return { ...V.entries[key].x, ...rest }; });
        const first = merged(i[0]);
        links.push({ el: c.el, start: c.start, end: c.end, text: V.els[c.el].t.slice(c.start, c.end), url: Refs.encode({ n: Refs.nonce(), i, ...(c.v ? { v: 1 } : {}) }, first) });
      }
      const nCites = links.length;
      V.entries.forEach((e, k) => { const mine = used.has(k) || (e.same != null && used.has(e.same)); for (const el of e.els) { const t = V.els[el].t; if (t) links.push({ el, start: 0, end: t.length, text: t, ...(mine ? { url: Refs.itemUrl(merged(e.x)).split('#')[0] + '#citelist=plain' } : { url: 'https://citationstyles.org/#citelist=extra', keep: true }) }); } });
      const r = await script('link', { count: V.els.length, links });
      await store.remove(citesKey()); // read once more, now that there is something to list
      const lost = r.failed.filter((i) => i < nCites).length, plain = V.entries.filter((e) => !e.own && !used.has(V.entries.indexOf(e)) && !(e.same != null && used.has(e.same))).length;
      show(head('Linked'), h('div', { className: 'pad' }, h('p', {}, (nCites - lost) + (nCites - lost === 1 ? ' citation is' : ' citations are') + ' now linked to ' + used.size + (used.size === 1 ? ' paper' : ' papers') + '. The wording hasn’t changed.'),
        lost ? h('p', { className: 'err' }, lost + ' could not be linked: ' + r.failed.filter((i) => i < nCites).map((i) => links[i].text).join(' ') + '. They are still plain text.') : '',
        plain ? h('p', {}, plain + (plain === 1 ? ' entry' : ' entries') + ' in your list had no linked citation. When you format, they are kept as typed, below the new list.') : '',
        h('p', {}, 'Pick a journal style whenever you like. That rewrites the citations and the list, so keep a copy of an important manuscript first (File > Make a copy).'),
        h('div', { className: 'pick' }, h('button', { className: 'btn go', onclick: styleView }, 'Choose a style'), h('button', { className: 'btn', onclick: close }, 'Close'))));
    } catch (e) { if (e.code === 'changed') return show(head('The Doc was edited'), h('div', { className: 'pad' }, h('p', {}, e.message), h('button', { className: 'btn go', onclick: scanView }, 'Scan again'))); problem(e); }
  }

  addEventListener('keydown', (e) => { if (e.key !== 'Escape' || S.view === 'paper') return; e.preventDefault(); if (S.drawer && S.view === 'home') { const m = app.querySelector('.menu'); if (m && !m.hidden) m.hidden = true; else send({ type: 'blur' }); } else close(); });
  async function card(url) {
    const c = { url, cite: Refs.parse(url) };
    if (!c.cite) return shut();
    try { await ensure([c.cite]); } catch (e) { /* offline: the DOI stands in for the title */ }
    editCite(c, true);
  }
  function go(mode, url) {
    Object.assign(S, { chips: [], sel: null, how: '', own: '', card: false, editing: null, doc: null, pending: null });
    if (mode === 'format') formatDoc();
    else if (mode === 'style') styleView();
    else if (mode === 'list') listView('cites');
    else if (mode === 'scan') scanView();
    else if (mode === 'strip') stripView();
    else if (mode === 'export') exportView();
    else if (mode === 'unformat') unformatView();
    else if (mode === 'paper') home(!!D.cites);
    else if (mode === 'settings') settings();
    else if (mode === 'drawer') home();
    else if (mode === 'card') card(url);
    else citeView('');
  }
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== DOCS || !e.data) return;
    const m = e.data;
    if ((m.type === 'start' && !ctx) || (m.type === 'go' && S.drawer)) {
      ctx = { docId: m.docId, tab: m.tab, authuser: m.authuser };
      if (m.lib) { S.lib = true; if (m.id !== undefined) S.pid = m.id; }
      if (m.drawer) { S.drawer = true; document.documentElement.classList.add('drawer'); }
      if (m.moved) { Object.assign(D, { cites: null, style: null, error: null }); J.id = null; }
      go(m.mode, m.url);
    }
    if (m.type === 'added' && S.drawer) added(m);
    if (m.type === 'jumped') jumped(m);
    if (m.type === 'refresh' && S.drawer && S.view === 'home') open_();
  });
})();
