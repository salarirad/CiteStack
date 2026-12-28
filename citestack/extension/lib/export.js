// The Doc's papers as a BibTeX or RIS file, for Zotero, Paperpile, LaTeX and the like.
(function (root) {
  const R = root.Refs || require('./refs.js');
  const nameOf = (a) => a.literal ? '{' + a.literal + '}' : a.family + (a.suffix ? ', ' + a.suffix : '') + (a.given ? ', ' + a.given : '');
  const tex = (s) => String(s).replace(/<(\/?)(i|b|sup|sub)>/g, (m, c, t) => c ? '\u0002' : '\\' + { i: 'textit', b: 'textbf', sup: 'textsuperscript', sub: 'textsubscript' }[t] + '\u0001')
    .replace(/([&%$#_])/g, '\\$1').replace(/~/g, '\\textasciitilde{}').replace(/\u0001/g, '{').replace(/\u0002/g, '}').replace(/–/g, '--');
  const BIB = { 'article-journal': 'article', book: 'book', chapter: 'incollection', 'paper-conference': 'inproceedings', thesis: 'phdthesis', report: 'techreport' };
  const RIS = { 'article-journal': 'JOUR', book: 'BOOK', chapter: 'CHAP', 'paper-conference': 'CPAPER', thesis: 'THES', report: 'RPRT', article: 'UNPB', webpage: 'ELEC', dataset: 'DATA' };

  function bibtex(items) {
    const seen = new Set();
    return items.map((it) => {
      const slug = (s) => String(s || '').normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      const a = (it.author || it.editor || [])[0] || {}, word = R.plain(it.title).split(/\s+/).find((w) => slug(w).length > 3) || 'paper';
      let key = (slug(a.family || a.literal) || 'anon') + (R.year(it) === 'n.d.' ? '' : R.year(it)) + slug(word), k = key;
      for (let n = 98; seen.has(k); n++) k = key + String.fromCharCode(n);
      seen.add(k);
      const type = BIB[it.type] || 'misc', box = { article: 'journal', incollection: 'booktitle', inproceedings: 'booktitle' }[type] || 'howpublished';
      const pub = { phdthesis: 'school', techreport: 'institution' }[type] || 'publisher', f = [];
      const put = (n, v) => { if (v) f.push('  ' + n + ' = {' + v + '}'); };
      put('author', (it.author || []).map((x) => tex(nameOf(x).replace(/^\{|\}$/g, '')).replace(/^(.*)$/, x.literal ? '{$1}' : '$1')).join(' and '));
      put('editor', (it.editor || []).map((x) => tex(nameOf(x).replace(/^\{|\}$/g, '')).replace(/^(.*)$/, x.literal ? '{$1}' : '$1')).join(' and '));
      put('title', '{' + tex(it.title) + '}');
      put(box, it['container-title'] && tex(it['container-title']));
      put('year', R.year(it) === 'n.d.' ? '' : R.year(it));
      put('volume', it.volume); put('number', it.issue); put('pages', it.page && tex(it.page).replace(/(\d)-(\d)/g, '$1--$2'));
      put('edition', it.edition); put(pub, it.publisher && tex(it.publisher)); put('address', it['publisher-place'] && tex(it['publisher-place']));
      put('doi', it.DOI); put('url', !it.DOI && it.URL);
      return '@' + type + '{' + k + ',\n' + f.join(',\n') + '\n}';
    }).join('\n\n') + '\n';
  }
  function ris(items) {
    return items.map((it) => {
      const l = ['TY  - ' + (RIS[it.type] || 'GEN')], put = (t, v) => { if (v) l.push(t + '  - ' + R.plain(v)); };
      const who = (a) => a.literal || a.family + (a.given ? ', ' + a.given : '') + (a.suffix ? ', ' + a.suffix : '');
      (it.author || []).forEach((a) => put('AU', who(a))); (it.editor || []).forEach((a) => put(it.author ? 'A2' : 'ED', who(a)));
      put('TI', it.title); put('T2', it['container-title']); put('JA', it['container-title-short']); put('PY', R.year(it) === 'n.d.' ? '' : R.year(it));
      put('VL', it.volume); put('IS', it.issue);
      const p = String(it.page || '').split(/[-–]/); put('SP', p[0]); put('EP', p.length === 2 ? p[1] : '');
      put('ET', it.edition); put('PB', it.publisher); put('CY', it['publisher-place']); put('DO', it.DOI); put('UR', it.DOI ? R.doiUrl(it.DOI) : it.URL);
      return l.join('\r\n') + '\r\nER  - \r\n';
    }).join('\r\n');
  }
  root.Export = { bibtex, ris };
  if (typeof module !== 'undefined') module.exports = root.Export;
})(typeof window !== 'undefined' ? window : globalThis);
