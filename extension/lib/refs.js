// References: looking them up, cleaning them, and storing them inside the link.
(function (root) {
  const KEEP = 'DOI,title,subtitle,author,editor,type,published-print,published-online,issued,container-title,short-container-title,volume,issue,page,article-number,publisher,publisher-location';
  const TYPES = {
    'journal-article': 'article-journal', 'book-chapter': 'chapter', 'book-section': 'chapter', 'book-part': 'chapter',
    'reference-entry': 'entry-encyclopedia', 'proceedings-article': 'paper-conference', 'posted-content': 'article',
    'dissertation': 'thesis', 'report': 'report', 'report-component': 'report', 'dataset': 'dataset', 'peer-review': 'review',
    'book': 'book', 'monograph': 'book', 'edited-book': 'book', 'reference-book': 'book', 'book-set': 'book', 'book-series': 'book',
    'proceedings': 'book', 'standard': 'standard'
  };
  const SEARCH_TYPES = ['journal-article', 'book-chapter', 'book', 'monograph', 'edited-book', 'reference-book', 'reference-entry', 'proceedings-article', 'posted-content', 'dissertation', 'report'];

  // ---------- text cleaning ----------
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
  function decode(s) {
    return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
      return ENT[e.toLowerCase()] || m;
    });
  }
  function clean(s) {
    if (Array.isArray(s)) s = s[0];
    if (s == null) return '';
    s = String(s).replace(/<\/?(?:jats:|mml:)?(\w+)[^>]*>/g, (m, t) => {
      t = t.toLowerCase(); if (t === 'italic' || t === 'em') t = 'i'; if (t === 'bold' || t === 'strong') t = 'b';
      return ['i', 'b', 'sup', 'sub'].includes(t) ? (m[1] === '/' ? '</' : '<') + t + '>' : '';
    });
    s = decode(decode(s)).replace(/\s+/g, ' ').trim();
    return s.replace(/<(i|b)>\s+/g, ' <$1>').replace(/\s+<\/(i|b)>/g, '</$1> ').replace(/(<\/\w+>)\s+([:;,.?!)])/g, '$1$2').replace(/\s+/g, ' ').trim();
  }
  const plain = (s) => String(s || '').replace(/<[^>]+>/g, '');
  const fixCase = (n) => (n && n.length > 3 && n === n.toUpperCase() && /[A-Z]/.test(n)) ? n.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : n;

  function names(list) {
    return (list || []).map((a) => {
      if (a.family) { const o = { family: fixCase(clean(a.family)) }; if (a.given) o.given = fixCase(clean(a.given)); if (a.suffix) o.suffix = clean(a.suffix); return o; }
      return { literal: clean(a.name || a.literal || a.given || '') };
    }).filter((a) => a.family || a.literal);
  }

  // Crossref's own search record, or CSL-JSON from another DOI agency, to a tidy CSL item.
  function toCsl(w) {
    const doi = String(w.DOI || '').toLowerCase();
    const type = TYPES[w.type] || (w.type || 'document');
    let title = clean(w.title);
    const sub = clean(w.subtitle);
    if (sub && !plain(title).toLowerCase().includes(plain(sub).toLowerCase())) title += (/[?!:]$/.test(title) ? ' ' : ': ') + sub;
    const it = { type, title: title || '[No title]' };
    if (doi) it.DOI = doi;
    const au = names(w.author), ed = names(w.editor);
    if (au.length) it.author = au;
    if (ed.length) it.editor = ed;
    const date = w['published-print'] || w.issued || w['published-online'];
    const parts = date && date['date-parts'] && date['date-parts'][0];
    if (parts && parts[0]) it.issued = { 'date-parts': [parts.filter(Boolean).map(Number)] };
    const put = (k, v) => { v = clean(v); if (v) it[k] = v; };
    put('container-title', w['container-title']);
    put('container-title-short', w['short-container-title'] || w['container-title-short'] || w.journalAbbreviation);
    put('volume', w.volume); put('issue', w.issue);
    put('page', w.page || w['article-number']);
    if (it.page) it.page = it.page.replace(/^(\w+)[-–]\1$/, '$1');
    if (type !== 'article-journal') { put('publisher', String(w.publisher || '').replace(/([a-z])(?:New York|Oxford|London|Cambridge)(?:, .*)?$/, '$1')); put('publisher-place', w['publisher-location'] || w['publisher-place']); put('edition', w['edition-number'] || w.edition); if (it.edition === '1') delete it.edition; }
    if (type === 'article') {
      if (w.institution && w.institution[0] && w.institution[0].name) put('publisher', w.institution[0].name);
      else if (/^10\.31234\//.test(doi)) it.publisher = 'PsyArXiv';
      else if (/^10\.31219\//.test(doi)) it.publisher = 'OSF Preprints';
      else if (/^10\.2139\//.test(doi)) it.publisher = 'SSRN';
      if (w.type === 'posted-content') it.genre = 'Preprint';
      delete it['container-title']; delete it['container-title-short'];
    }
    return it;
  }

  // ---------- lookups ----------
  function findDoi(s) {
    let t = String(s || '').trim();
    try { t = decodeURIComponent(t); } catch (e) { /* leave as typed */ }
    const m = t.match(/10\.\d{4,9}\/[^\s"<>?#]+/);
    if (!m) return null;
    let d = m[0].replace(/[.,;:\]}'”’]+$/, '');
    if (d.endsWith(')') && (d.match(/\(/g) || []).length < (d.match(/\)/g) || []).length) d = d.slice(0, -1);
    return d.replace(/\/(full|abstract|pdf|epdf)$/i, '').toLowerCase();
  }
  class NotFound extends Error {}
  async function getJson(url, opts) {
    for (let go = 0; ; go++) {
      let r;
      try { r = await fetch(url, opts); } catch (e) { if (e.name === 'AbortError' || go >= 1) throw e; await new Promise((ok) => setTimeout(ok, 800)); continue; }
      if ((r.status === 429 || r.status >= 500) && go < 3) { await new Promise((ok) => setTimeout(ok, 1200 * (go + 1))); continue; }
      if (r.status === 404 || r.status === 400) throw new NotFound('not found');
      if (!r.ok) throw new Error('Lookup service answered ' + r.status);
      return r.json();
    }
  }
  const api = (path, mail) => 'https://api.crossref.org/works?' + path + (mail ? '&mailto=' + encodeURIComponent(mail) : '');
  async function search(q, { signal, mail, rows = 8 } = {}) {
    const f = SEARCH_TYPES.map((t) => 'type:' + t).join(',');
    const j = await getJson(api('query.bibliographic=' + encodeURIComponent(q) + '&rows=' + rows + '&filter=' + f + '&select=' + KEEP, mail), { signal });
    return j.message.items.map(toCsl);
  }
  // The same work often has several records: article, preprint, reprint in a book.
  const flat = (t) => plain(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function sameWork(a, b) {
    const f = (x) => { const n = (x.author || x.editor || [])[0]; return n ? flat(n.family || n.literal) : ''; };
    if (!f(a) || f(a) !== f(b)) return false;
    const x = flat(a.title), y = flat(b.title), [s, l] = x.length < y.length ? [x, y] : [y, x];
    return s === l || (s.split(' ').length >= 4 && l.startsWith(s + ' '));
  }
  const RANK = { 'article-journal': 0, 'paper-conference': 1, book: 2, chapter: 3, article: 5 };
  const rankOf = (it) => RANK[it.type] == null ? 4 : RANK[it.type];
  function groupVersions(items) {
    const groups = [];
    for (const it of items) { const g = groups.find((q) => q.some((o) => sameWork(o, it))); if (g) g.push(it); else groups.push([it]); }
    return groups.map((g) => g.map((it, i) => ({ it, i })).sort((a, b) => rankOf(a.it) - rankOf(b.it) || a.i - b.i).map((x) => x.it));
  }
  // Search with the journal article first and its other versions marked _under it.
  async function searchVersions(q, opts = {}) {
    let groups = groupVersions(await search(q, { ...opts, rows: 20 }));
    // Crossref can return a preprint or reprint and leave the article itself out, so ask for it by title.
    const lone = groups.slice(0, 3).find((g) => (g[0].type === 'article' || g[0].type === 'chapter') && g[0].author);
    if (lone) {
      try {
        const a = lone[0], j = await getJson(api('query.bibliographic=' + encodeURIComponent(plain(a.title)) + '&query.author=' + encodeURIComponent(a.author[0].family || a.author[0].literal) + '&rows=4&filter=type:journal-article&select=' + KEEP, opts.mail), { signal: opts.signal });
        const more = j.message.items.map(toCsl).filter((x) => sameWork(x, a) && !groups.some((g) => g.some((o) => o.DOI === x.DOI)));
        if (more.length) groups = groups.map((g) => g === lone ? groupVersions(more.concat(g))[0] : g);
      } catch (e) { if (e.name === 'AbortError') throw e; /* the first results still stand */ }
    }
    return groups.slice(0, 8).flatMap((g) => g.map((it, i) => i ? { ...it, _under: it.type === 'article' && g[0].type !== 'article' ? 'Preprint' : parseInt(year(it), 10) > parseInt(year(g[0]), 10) ? 'Reprint' : 'Other version' } : it));
  }
  async function byAgency(doi, signal) {
    const tries = [
      ['https://citation.doi.org/metadata?doi=' + encodeURIComponent(doi), { signal }],
      ['https://doi.org/' + encodeURI(doi), { signal, headers: { Accept: 'application/vnd.citationstyles.csl+json' } }]
    ];
    let last;
    for (const [u, o] of tries) {
      try { const w = await getJson(u, o); if (w && (w.title || w.author)) { w.DOI = w.DOI || doi; return toCsl(w); } }
      catch (e) { if (e.name === 'AbortError') throw e; last = e; }
    }
    throw last || new NotFound('not found');
  }
  // Returns { items: Map(doi -> csl), missing: [doi] }. Network trouble throws.
  async function byDois(dois, { signal, mail } = {}) {
    const items = new Map(), missing = [];
    for (let i = 0; i < dois.length; i += 40) {
      const part = dois.slice(i, i + 40);
      // Commas split Crossref filters, so DOIs that contain one are asked for singly below.
      const safe = part.filter((d) => !d.includes(','));
      if (safe.length) {
        const j = await getJson(api('rows=' + safe.length * 2 + '&filter=' + safe.map((d) => 'doi:' + encodeURIComponent(d)).join(',') + '&select=' + KEEP, mail), { signal }).catch((e) => { if (e instanceof NotFound) return { message: { items: [] } }; throw e; });
        for (let w of j.message.items) {
        // Preprint servers and book editions are only in the full record.
        if (/^(posted-content|book|monograph|edited-book|reference-book)$/.test(w.type)) {
          const slim = w;
          w = await getJson('https://api.crossref.org/works/' + encodeURIComponent(w.DOI) + (mail ? '?mailto=' + encodeURIComponent(mail) : ''), { signal }).then((r) => r.message, (e) => { if (e.name === 'AbortError') throw e; return slim; });
        }
        items.set(w.DOI.toLowerCase(), toCsl(w));
      }
      }
      for (const d of part) {
        if (items.has(d)) continue;
        try { items.set(d, await byAgency(d, signal)); } catch (e) { if (e instanceof NotFound) missing.push(d); else throw e; }
      }
    }
    return { items, missing };
  }

  // ---------- the link is the storage ----------
  // https://doi.org/10.x/y#cite=<base64url JSON>
  // { n: random id, i: [{ d: doi | m: whole item, e: my edits, t: time of edit, p: locator, a: before, z: after, s: 1 hide author }], v: 1 (narrative), f: 1 (formatted),
  //   o: 'a' names only | 'y' always name and year | 'n' in the reference list only, c: 'my own wording' }
  const b64 = (o) => { const b = new TextEncoder().encode(JSON.stringify(o)); let s = ''; b.forEach((c) => { s += String.fromCharCode(c); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = (s) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
  const nonce = () => Math.random().toString(36).slice(2, 7);
  const doiUrl = (d) => 'https://doi.org/' + encodeURI(d).replace(/#/g, '%23').replace(/\?/g, '%3F');
  function itemUrl(it) {
    if (it.DOI) return doiUrl(it.DOI);
    if (/^https?:\/\/[^\s#]+$/.test(it.URL || '')) return it.URL;
    return 'https://scholar.google.com/scholar?q=' + encodeURIComponent(plain(it.title).slice(0, 80));
  }
  function encode(cite, first) { return itemUrl(first).split('#')[0] + '#cite=' + b64(cite); }
  function parse(url) {
    const m = String(url).match(/#cite=([\w-]+)$/);
    if (!m) return null;
    try { const c = unb64(m[1]); return c && Array.isArray(c.i) && c.i.length && c.i.every((x) => x.d || x.m) ? c : null; } catch (e) { return null; }
  }
  const idOf = (x) => x.d ? 'doi:' + x.d : 'm:' + x.m.id;

  // ---------- titles ----------
  const SMALL = new Set('a an and as at but by for from in into nor of on or over per the to up via vs with is are be do does'.split(' '));
  const NAMES = new Set(('ramadan islam islamic muslim muslims quran christian christians christianity jewish jews judaism hindu hindus buddhist buddhists catholic catholics protestant protestants january february april june july august september october november december monday tuesday wednesday thursday friday saturday sunday ' +
    'america american americans europe european europeans africa african africans asia asian asians iran iranian iranians israel israeli israelis palestine palestinian palestinians iraq iraqi afghanistan afghan syria syrian turkey turkish egypt egyptian arab arabs arabic persian china chinese japan japanese korea korean india indian indians indonesia indonesian pakistan pakistani britain british england english scotland scottish ireland irish france french germany german germans italy italian spain spanish russia russian ukraine ukrainian canada canadian mexico mexican brazil brazilian australia australian zealand netherlands dutch sweden swedish norway norwegian denmark danish poland polish greece greek latino latinos hispanic hispanics western bayesian freudian facebook twitter york').split(' '));
  function looksTitleCase(t) {
    const w = plain(t).split(/\s+/).slice(1).filter((x) => /^\p{L}/u.test(x) && !SMALL.has(x.toLowerCase()) && x.length > 3);
    if (w.length < 3) return false;
    return w.filter((x) => /^\p{Lu}/u.test(x)).length / w.length > 0.7;
  }
  function sentenceCase(t) {
    const caps = plain(t) === plain(t).toUpperCase();
    let start = true;
    return t.split(/(<[^>]+>|\s+)/).map((w) => {
      if (!w || /^\s+$/.test(w) || w[0] === '<') return w;
      const wasStart = start;
      start = /[:?!.]["”’)]?$/.test(w) && !/^(vs|e\.g|i\.e|cf)\.$/i.test(w);
      if (!caps && (/\p{L}.*\p{Lu}/u.test(w.replace(/-\p{Lu}/gu, '-x')) || /\d/.test(w) || /^[("“‘]?I[)"”’]?$/.test(w))) return w;
      const low = w.toLowerCase();
      if (NAMES.has(low.replace(/[’']s$/, '').replace(/[^a-z]/g, ''))) return low.replace(/\p{L}/u, (c) => c.toUpperCase());
            return wasStart ? low.replace(/\p{L}/u, (c) => c.toUpperCase()) : low;
    }).join('').replace(/\bunited (states|kingdom|nations)\b/gi, (m) => m.replace(/\b\w/g, (c) => c.toUpperCase()));
  }

  // ---------- plain text shown until you press Format ----------
  const who = (it) => { const a = it.author || it.editor || []; const n = (x) => x.family || x.literal; return !a.length ? plain(it.title).split(' ').slice(0, 4).join(' ') : a.length === 1 ? n(a[0]) : a.length === 2 ? n(a[0]) + ' & ' + n(a[1]) : n(a[0]) + ' et al.'; };
  const year = (it) => (it.issued && it.issued['date-parts'] && String(it.issued['date-parts'][0][0])) || 'n.d.';
  function placeholder(cite, get) {
    const bit = (x) => { const it = get(x); return { w: who(it), y: year(it) + (x.p ? ', ' + (/^\D/.test(x.p) ? x.p : (/\d\s*[-–,]\s*\d/.test(x.p) ? 'pp. ' : 'p. ') + x.p) : '') }; };
    if (cite.c) return cite.c;
    if (cite.o === 'n') return '[In reference list only: ' + cite.i.map((x) => who(get(x)) + ', ' + year(get(x))).join('; ') + ']';
    if (cite.o === 'a') return cite.i.map((x) => who(get(x)).replace(' & ', ' and ')).join('; ');
    if (cite.v) { const b = bit(cite.i[0]); return b.w.replace(' & ', ' and ') + ' (' + (cite.i[0].a ? cite.i[0].a + ' ' : '') + b.y + (cite.i[0].z ? ', ' + cite.i[0].z : '') + ')'; }
    return '(' + cite.i.map((x) => { const b = bit(x); return (x.a ? x.a + ' ' : '') + (x.s ? '' : b.w + ', ') + b.y + (x.z ? ', ' + x.z : ''); }).join('; ') + ')';
  }

  const api_ = { searchVersions, groupVersions, sameWork, toCsl, clean, plain, decode, findDoi, search, byDois, NotFound, encode, parse, idOf, nonce, doiUrl, itemUrl, looksTitleCase, sentenceCase, placeholder, who, year };
  root.Refs = api_;
  if (typeof module !== 'undefined') module.exports = api_;
})(typeof window !== 'undefined' ? window : globalThis);
