// What the library page knows about each Google Doc. Kept in Chrome's own storage, never sent anywhere.
(() => {
  // A Doc's first tab has the same text with or without "tab=t.0" in its address.
  const key = (c) => 'lib:' + c.docId + ':' + (c.tab || 't.0');
  /** Every paper once, with its newest correction and how often the text cites it. */
  function papers(cites) {
    const m = new Map();
    for (const c of cites) for (const x of c.i) {
      const k = Refs.idOf(x), o = m.get(k), n = c.o === 'n' ? 0 : 1;
      if (!o) m.set(k, { x, n }); else { o.n += n; if ((x.t || 0) > (o.x.t || 0)) o.x = x; }
    }
    return [...m.values()];
  }
  const bare = (x) => x.d ? { d: x.d, ...(x.e ? { e: x.e, t: x.t } : {}) } : { m: x.m, ...(x.t ? { t: x.t } : {}) };
  function merged(x, base) {
    const it = { ...(x.m || base || { title: x.d, DOI: x.d }), ...(x.e || {}) };
    for (const k in it) if (it[k] === null) delete it[k];
    return it;
  }
  const entry = (c, name, style, cites) => ({ docId: c.docId, tab: c.tab || '', u: c.authuser || '', name, style: style || '', at: Date.now(), papers: papers(cites).map((p) => ({ x: bare(p.x), n: p.n })) });
  const authors = (it) => { const a = (it.author || it.editor || []).map((x) => x.family || x.literal); return a.length > 3 ? a.slice(0, 3).join(', ') + ' et al.' : a.join(', ') || 'No author'; };
  const flag = (it) => !it.issued ? 'No year' : Refs.looksTitleCase(it.title) ? 'Title Case?' : it.type === 'article' ? 'Preprint' : '';
  const link = (c) => 'https://docs.google.com/document/' + (c.u ? 'u/' + c.u + '/' : '') + 'd/' + c.docId + '/edit' + (c.tab ? '?tab=' + encodeURIComponent(c.tab) : '');
  function fromLink(s) {
    const m = String(s).match(/docs\.google\.com\/document\/(?:u\/(\d+)\/)?d\/([\w-]{5,})/);
    if (!m || m[2] === 'e') return null;
    const t = String(s).match(/[?&]tab=([\w.-]+)/);
    return { docId: m[2], tab: t ? t[1] : '', u: m[1] || '' };
  }
  globalThis.Lib = { key, papers, bare, merged, entry, authors, flag, link, fromLink };
})();
