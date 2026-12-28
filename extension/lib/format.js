// Journal styles, and turning the Doc's citations into formatted text.
(function (root) {
  const RAW = 'https://raw.githubusercontent.com/citation-style-language/';
  const local = (p) => fetch(chrome.runtime.getURL(p)).then((r) => { if (!r.ok) throw new Error('missing ' + p); return r.text(); });
  const pick = (x, r) => (x.match(r) || [])[1];
  let indexP, bundledP;
  const index = () => (indexP = indexP || local('data/style-index.json').then(JSON.parse));
  const bundled = () => (bundledP = bundledP || local('data/bundled.json').then(JSON.parse));

  async function rawStyle(id) {
    const own = (await chrome.storage.local.get('own:' + id))['own:' + id];
    if (own) return own.xml;
    // Newest version first, then the copy that came with the extension or the last download.
    const key = 'style:' + id;
    const saved = (await chrome.storage.local.get(key))[key];
    if (saved && Date.now() - saved.at < 7 * 864e5) return saved.xml;
    try {
      const r = await fetch(RAW + 'styles/master/' + encodeURIComponent(id) + '.csl');
      if (r.ok) { const xml = await r.text(); if (/<style[\s>]/.test(xml)) { await chrome.storage.local.set({ [key]: { xml, at: Date.now() } }); return xml; } }
    } catch (e) { /* offline: fall through */ }
    if (saved) return saved.xml;
    if ((await bundled()).includes(id)) return local('data/styles/' + id + '.csl');
    throw new Error('Could not download the style “' + id + '”. Check your connection and try again.');
  }
  // Many journals simply point at a parent style (JEP: Applied -> APA).
  async function getStyle(id) {
    const row = (await index()).find((s) => s[0] === id);
    let parent = row && row[2], lang = row && row[3], xml;
    if (parent) xml = await rawStyle(parent);
    else {
      xml = await rawStyle(id);
      parent = pick(xml, /href="[^"]*\/styles\/([^"]+)"\s+rel="independent-parent"/);
      if (parent) { lang = pick(xml, /default-locale="([^"]+)"/); xml = await rawStyle(parent); }
    }
    return { id, xml, lang: lang || pick(xml, /<style[^>]*default-locale="([^"]+)"/) || 'en-US', title: await styleTitle(id) };
  }
  async function styleTitle(id) {
    const own = (await chrome.storage.local.get('own:' + id))['own:' + id];
    if (own) return own.title;
    const row = (await index()).find((s) => s[0] === id);
    return row ? row[1] : id;
  }
  const COMMON = ['apa', 'pnas', 'nature', 'science', 'chicago-author-date', 'modern-language-association', 'american-medical-association', 'ieee', 'cell', 'plos', 'elsevier-harvard', 'sage-harvard'];
  async function findStyles(q) {
    const all = await index();
    const own = Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith('own:')).map(([k, v]) => [k.slice(4), v.title + ' (yours)']);
    if (!q.trim()) return own.concat(COMMON.map((id) => all.find((s) => s[0] === id)).filter(Boolean));
    const words = q.toLowerCase().split(/[\s:&,.-]+/).filter(Boolean);
    const hit = own.concat(all).filter((s) => { const t = (s[1] + ' ' + s[0]).toLowerCase(); return words.every((w) => t.includes(w)); });
    const ql = q.trim().toLowerCase();
    const score = (s) => { const t = s[1].toLowerCase(); return (s[0] === ql || t === ql ? 0 : t.startsWith(ql) ? 1000 : 2000) + t.length; };
    return hit.sort((a, b) => score(a) - score(b)).slice(0, 40);
  }
  async function getLocales(lang) {
    const out = { 'en-US': await local('data/locales-en-US.xml') };
    if (lang === 'en-GB') out['en-GB'] = await local('data/locales-en-GB.xml');
    else if (lang !== 'en-US') {
      const full = { fr: 'fr-FR', de: 'de-DE', es: 'es-ES', pt: 'pt-PT', it: 'it-IT', nl: 'nl-NL', fa: 'fa-IR' }[lang] || lang;
      try { const r = await fetch(RAW + 'locales/master/locales-' + full + '.xml'); if (r.ok) out[lang] = out[full] = await r.text(); } catch (e) { /* English instead */ }
    }
    return out;
  }

  // Journal abbreviations for styles that want them (Crossref often has none, or drops the full stops).
  let abbrP;
  async function abbreviate(items) {
    const list = await (abbrP = abbrP || local('data/abbreviations.json').then(JSON.parse));
    for (const it of items.values()) {
      if (it.type !== 'article-journal' || !it['container-title']) continue;
      const s = it['container-title-short'], hit = list[Refs.plain(it['container-title']).toLowerCase().replace(/ & /g, ' and ')];
      if (s && s.includes('.')) continue;
      if (hit) it['container-title-short'] = hit;
      else if (s) {
        // "Nat Hum Behav" -> "Nat. Hum. Behav.": a full stop after every shortened word.
        const full = Refs.plain(it['container-title']).toLowerCase().split(/[\s\-/:,]+/);
        it['container-title-short'] = s.split(' ').map((w) => full.includes(w.toLowerCase()) || !/^\p{L}+$/u.test(w) || (w.length > 1 && w === w.toUpperCase()) ? w : w + '.').join(' ');
      }
    }
  }

  // citeproc's HTML -> [{t:'text', i:1, b:1, u:1, sup:1, sub:1}]
  function segments(html) {
    const doc = new DOMParser().parseFromString('<div id="r">' + html + '</div>', 'text/html');
    const out = [];
    const push = (t, f) => {
      t = t.replace(/[\r\n]+/g, ' ');
      if (!t) return;
      const last = out[out.length - 1];
      if (last && ['i', 'b', 'u', 'sup', 'sub'].every((k) => !!last[k] === !!f[k])) last.t += t; else out.push({ t, ...f });
    };
    (function walk(n, f) {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { if (!/^\s*\n\s*$/.test(c.nodeValue)) push(c.nodeValue, f); continue; }
        if (c.nodeType !== 1) continue;
        const g = { ...f }, tag = c.tagName.toLowerCase(), st = c.getAttribute('style') || '';
        if (tag === 'i' || tag === 'em' || /font-style:\s*italic/.test(st)) g.i = 1;
        if (/font-style:\s*normal/.test(st)) delete g.i;
        if (tag === 'b' || /font-weight:\s*bold/.test(st)) g.b = 1;
        if (/font-weight:\s*normal/.test(st)) delete g.b;
        if (/underline/.test(st)) g.u = 1;
        if (tag === 'sup') g.sup = 1;
        if (tag === 'sub') g.sub = 1;
        if (c.classList.contains('csl-left-margin')) {
          walk(c, g);
          if (out.length) { out[out.length - 1].t = out[out.length - 1].t.replace(/\s+$/, ''); push('\t', {}); }
          continue;
        }
        walk(c, g);
      }
    })(doc.getElementById('r'), {});
    if (out.length) { out[0].t = out[0].t.replace(/^[ \n]+/, ''); out[out.length - 1].t = out[out.length - 1].t.replace(/\s+$/, ''); }
    return out.filter((s) => s.t);
  }
  const segText = (s) => s.map((x) => x.t).join('');

  // "ch. 3", "chapter 3" and "para. 4" are not pages. Longer words are listed first so "ch" can't eat "chapter".
  const LABELS = [[/^(?:pages?\b|pp?(?=[.\s\d]))\.?\s*/i, 'page'], [/^(?:chapters?|chap|ch)(?![a-z])\.?\s*/i, 'chapter'], [/^(?:sections?|sec|§)(?![a-z])\.?\s*/i, 'section'], [/^(?:paragraphs?|paras?|¶)(?![a-z])\.?\s*/i, 'paragraph'], [/^(?:figures?|figs?)(?![a-z])\.?\s*/i, 'figure'], [/^(?:volumes?|vol)(?![a-z])\.?\s*/i, 'volume'], [/^(?:tables?|tab)(?![a-z])\.?\s*/i, 'table']];
  function locator(p) {
    for (const [r, label] of LABELS) if (r.test(p) && /\S/.test(p.replace(r, ''))) return { locator: p.replace(r, ''), label };
    return { locator: p, label: 'page' };
  }
  const HIDDEN = '\u200B'; // stands in the text for a paper that is only in the reference list

  // cites: [{ id, cite, note }] in reading order; items: Map(id -> csl)
  function run({ style, locales, cites, items }) {
    const sys = { retrieveLocale: (l) => locales[l] || locales['en-US'], retrieveItem: (id) => ({ ...items.get(id), id }) };
    const eng = new CSL.Engine(sys, style.xml, style.lang, true);
    const isNote = eng.opt.xclass === 'note';
    let auto = 0;
    // Two papers by the same people in one year get letters by title, so "2010a, 2010b" should read in that order.
    const names = /citation-format="author-date"/.test(style.xml), same = (x) => { const it = items.get(Refs.idOf(x)); return Refs.who(it) + JSON.stringify(it.author || 0) + Refs.year(it); }, t = (x) => Refs.plain(items.get(Refs.idOf(x)).title).replace(/^(?:the|an?) /i, '').toLowerCase();
    const tidy = (l) => { if (!names || l.some((x) => x.a || x.z)) return l; l = l.slice(); for (let n = l.length; n > 1; n--) for (let i = 0; i + 1 < n; i++) if (same(l[i]) === same(l[i + 1]) && t(l[i]) > t(l[i + 1])) [l[i], l[i + 1]] = [l[i + 1], l[i]]; return l; };
    const quiet = cites.filter((c) => c.cite.o === 'n'); cites = cites.filter((c) => c.cite.o !== 'n');
    const list = cites.map((c) => {
      const citationItems = tidy(c.cite.i).map((x) => {
        const o = { id: Refs.idOf(x) };
        if (x.p) Object.assign(o, locator(x.p));
        if (x.a) o.prefix = x.a.trim() + ' ';
        if (x.z) o.suffix = (/^[,;:.)]/.test(x.z.trim()) ? '' : ', ') + x.z.trim();
        // "Rad and Ginges (2018)": the names are written by us, the rest by the style.
        if (x.s || (c.cite.v && !isNote)) o['suppress-author'] = true;
        return o;
      });
      const properties = { noteIndex: isNote ? (c.note || ++auto) : 0 };
      // Keep your order when you wrote "see also" in front of something.
      if (c.cite.i.some((x) => x.a)) properties.unsorted = true;
      return { citationID: c.id, citationItems, properties };
    });
    const shown = new Set(cites.flatMap((c) => c.cite.i.map(Refs.idOf)));
    const res = eng.rebuildProcessorState(list, 'html', [...new Set(quiet.flatMap((c) => c.cite.i.map(Refs.idOf)))].filter((id) => !shown.has(id)));
    const text = new Map(res.map((r) => [r[0], segments(r[2])]));
    for (const c of quiet) text.set(c.id, [{ t: HIDDEN }]);
    for (const c of cites) {
      // Your own wording, names alone, or name and year whatever the style does.
      if (c.cite.c || c.cite.o) { text.set(c.id, [{ t: Refs.placeholder(c.cite, (x) => items.get(Refs.idOf(x))) }]); continue; }
      let segs = text.get(c.id) || [];
      const empty = !segs.length || /NO_PRINTED_FORM|CSL STYLE ERROR/.test(segText(segs));
      if (!(c.cite.v && !isNote) && !empty) continue;
      const names = Refs.who(items.get(Refs.idOf(c.cite.i[0]))).replace(' & ', ' and ');
      if (empty) segs = [{ t: names }]; else segs = [{ t: names + (segs[0].sup ? '' : ' ') }, ...segs];
      text.set(c.id, segs);
    }
    let bib = null;
    const b = eng.makeBibliography();
    if (b && b[1].length) {
      const p = b[0];
      bib = { entries: b[1].map((h, i) => ({ id: p.entry_ids[i][0], segs: segments(h) })), hanging: !!(p.hangingindent || p['second-field-align']), numbered: !!p['second-field-align'] };
    }
    return { text, bib, isNote };
  }

  const out = { abbreviate, getStyle, styleTitle, findStyles, getLocales, run, segments, segText, locator, HIDDEN };
  root.Fmt = out;
})(window);
