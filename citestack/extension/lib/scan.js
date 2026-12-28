// Turning a Doc with typed citations into linked ones: pure text work, no Doc access here.
(function (root) {
  const R = root.Refs || require('./refs.js');

  // Same length in, same length out, so positions found here are positions in the Doc.
  const fold = (s) => Array.from({ length: s.length }, (_, i) => {
    const c = s[i];
    if (/[‘’ʼ`´]/.test(c)) return "'";
    if (/[‐‑‒–—−]/.test(c)) return '-';
    if (/\s/.test(c)) return ' ';
    return c.normalize('NFD')[0].toLowerCase()[0] || c;
  }).join('');
  const norm = (s) => fold(R.plain(R.decode(String(s || '')))).replace(/&/g, ' and ').replace(/'/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // ---------- the reference list ----------
  const HEADING = /^\s*(?:\d+\.?\s*)?(references?(?: list| cited)?|bibliography|works cited|literature cited|cited literature)\s*:?\s*$/i;
  const AFTER = /^\s*(appendix|appendices|supplement|supporting information|figure|fig\.|table|footnotes?|endnotes?|author note|acknowledg|notes?\s*:?$)/i;
  // Sections that journals put after the list. "Competing interests: None" is not a paper.
  const BACK = /^\s*(?:(?:declaration of |statement of |potential )?(?:competing|conflicts? of|conflicting|financial) interests?(?: statement| disclosure)?|conflicts? of interests?|disclosures?|data(?:,| and)? ?(?:(?:code|materials?|software),? ?(?:and |& )?(?:code|materials?)? ?)?(?:availability|accessibility|access|sharing)(?: statement)?|(?:code|materials?) (?:and data )?availability(?: statement)?|availability of data(?: and materials?)?|open (?:practices|science|data)(?: statement)?|ethics(?: approval| statement| declarations?)?|ethical (?:approval|statement)|informed consent|funding(?: statement| information| sources?)?|authors?[’']? contributions?|author contributions? statement|credit author(?:ship)?.{0,40}|correspondence|preregistration|supplementa(?:ry|l) (?:materials?|information|data)|acknowledge?ments?|author information|additional information)\s*(?:[:.—–]|$)/i;

  // els: [{ t, top, kind, h, sup, own, list }] from the script, in reading order.
  function findList(els) {
    const paras = [];
    els.forEach((e, i) => {
      if (e.top < 0) return;
      const last = paras[paras.length - 1];
      if (last && last.top === e.top) { last.t += e.t; last.els.push(i); last.list = last.list || e.list; }
      else paras.push({ top: e.top, t: e.t, els: [i], h: e.h, kind: e.kind, list: e.list });
    });
    let at = -1;
    paras.forEach((p, i) => { if (HEADING.test(p.t)) at = i; });
    if (at < 0) return { found: false, entries: [] };
    const entries = [];
    for (const p of paras.slice(at + 1)) {
      if (!p.t.trim()) continue;
      if (p.h || BACK.test(p.t) || (AFTER.test(p.t) && !/\(\d{4}/.test(p.t))) break;
      if (p.list && p.list !== 'extra') continue; // already managed by CiteStack
      const m = p.t.match(/^\s*[[(]?(\d{1,3})(?:[\].)]+\s*|\t\s*)(?=\S)/);
      entries.push({ top: p.top, els: p.els, raw: p.t.trim(), text: p.t.slice(m ? m[0].length : 0).trim(), num: m ? +m[1] : null, item: p.kind === 'L' });
    }
    const typed = entries.filter((e) => e.num != null).length;
    const numbered = entries.length > 0 && (typed >= entries.length * 0.8 || entries.filter((e) => e.item).length >= entries.length * 0.8);
    entries.forEach((e, i) => { if (typed < entries.length * 0.8) { e.num = i + 1; } });
    return { found: true, entries, numbered };
  }

  const YEAR = "(?:(?:1[5-9]|20)\\d\\d(?:/(?:1[5-9]|20)\\d\\d)?[a-z]?|n\\.d\\.(?:-?[a-z]\\b)?|in press|forthcoming)";
  function entryYear(t) {
    const f = fold(t);
    const m = f.match(new RegExp('\\((' + YEAR + ')[^)]*\\)')) || f.match(new RegExp('(?:^|[^\\d./-])(' + YEAR + ')(?![\\d/-])'));
    return m ? m[1] : null;
  }

  // Names at the head of an entry, whatever the style, best effort.
  function entryAuthors(t) {
    const stop = t.search(/\(\s*(?:\d{4}|n\.d\.|in press)/i);
    const head = (stop > 0 ? t.slice(0, stop) : t.slice(0, 300)).replace(/\s+/g, ' ').trim();
    const L = "[\\p{L}][\\p{L}'’\\-]*(?: [\\p{L}][\\p{L}'’\\-]*){0,3}";
    const out = [];
    let m;
    const apa = new RegExp('(' + L + ')(?:,? (Jr\\.|Sr\\.|II|III))?, ((?:\\p{Lu}\\.[ \\-]?)+)', 'gu');
    const first = /^(?:\p{Lu}\.[ -]?)+\s*\p{L}{2}/u.test(head); // "M. S. Rad, J. Ginges": initials come first
    while (!first && (m = apa.exec(head))) out.push({ family: m[1].replace(/^(?:and|et) /, ''), given: m[3].trim() });
    if (out.length) return out;
    const van = new RegExp('(?:^|, )(' + L + ') (\\p{Lu}{1,3})(?=[,.]|$)', 'gu');
    while (!first && (m = van.exec(head))) out.push({ family: m[1], given: m[2].split('').join('. ') + '.' });
    if (out.length) return out;
    const ini = new RegExp('(?:^|, |and |& )((?:\\p{Lu}\\.[ \\-]?)+)(' + L + ')', 'gu');
    while ((m = ini.exec(head))) out.push({ family: m[2].replace(/ (?:and|et al)$/, ''), given: m[1].trim() });
    if (out.length) return out;
    m = head.match(new RegExp('^(' + L + '), (\\p{Lu}\\p{L}+(?: \\p{Lu}\\.?)*)', 'u')); // Family, Firstname
    if (m && stop <= 0) return [{ family: m[1], given: m[2] }];
    return stop > 0 ? [{ literal: head.replace(/[.,]\s*$/, '') }] : [];
  }

  // An APA-like entry to a record, for papers no DOI agency knows.
  function parseEntry(t) {
    t = t.replace(/\s+/g, ' ').trim();
    return parseApa(t) || parseOther(t);
  }

  // Science, PNAS, Nature and Vancouver lists: authors, title, then the year near the end.
  function parseOther(t) {
    let people = entryAuthors(t);
    if (!people.length || people[0].literal) return null;
    const N = "\\p{L}[\\p{L}'’\\-]*(?: \\p{L}[\\p{L}'’\\-]*){0,2}", I = '(?:\\p{Lu}\\.[ \\-]?)+', J = '(?:,? (?:Jr|Sr)\\.?| I{2,3})?';
    const sep = '(?:,? ?(?:and|&) |, ?)';
    const kinds = [ // each: one author, then what ends the author list
      [I + ' ?' + N + J, ',? '], [N + ',? ' + I + J, ' ?'], [N + ' \\p{Lu}{1,3}', '\\. ']
    ];
    let rest = null;
    for (const [one, end] of kinds) {
      const m = t.match(new RegExp('^(?:' + one + ')(?:' + sep + '(?:' + one + '))*(?:,? et al\\.?)?' + end, 'u'));
      if (m && (rest == null || m[0].length > t.length - rest.length)) { rest = t.slice(m[0].length); people = entryAuthors(m[0].replace(/[\s,]+$/, '')); }
    }
    if (rest == null || !people.length) return null;
    rest = rest.replace(/^[\s,.]+/, '').replace(/\s*(?:doi:\s*|https?:\/\/)\S+$/i, '').trim();
    const it = { author: people }, year = (y) => { const [a, b] = y.split('/'); it.issued = { 'date-parts': [[+(b || a)]] }; if (b) it['original-date'] = { 'date-parts': [[+a]] }; };
    const Y = '((?:\\d{4}\\/)?(?:1[5-9]|20)\\d\\d)', PP = '([A-Za-z]?\\d[\\w–-]*)';
    let m;
    // Title (Publisher, 2007).   Title in Book, A. Smith, Ed. (Publisher, 2007), pp. 1–20.
    if ((m = rest.match(new RegExp('^(.+?)[,.]? ?\\(([^()]*?\\p{L}[^()]*?),? (?:ed\\. (\\d+),? |(\\d+)(?:st|nd|rd|th) edn?\\.?,? )?' + Y + '\\)(?:,? (?:vol\\. \\d+,? ?)?(?:pp?\\. ?([\\d–-]+))?)?\\.?$', 'u')))) {
      it.publisher = m[2].replace(/,$/, ''); year(m[5]); if (m[3] || m[4]) it.edition = m[3] || m[4];
      const c = m[1].match(/^(.+?)[,.]? in:? (.+?)(?:, | \()((?:\p{Lu}\.[ -]?)+.+?),? \(?Eds?\.?\)?$/iu) || m[1].match(/^(.+?)[,.]? In:? (.+?) \(eds?\.? (.+?)\)(?: ([\d–-]+))?$/u);
      if (c) {
        it.type = 'chapter'; it.title = c[1]; it['container-title'] = c[2]; if (m[6] || c[4]) it.page = m[6] || c[4];
        const e = [], rx = /((?:\p{Lu}\.[ -]?)+) ?([\p{L}'’-]+(?: \p{L}[\p{L}'’-]+)?)(?=,|\s*&|\s+and\b|$)/gu; let x;
        while ((x = rx.exec(c[3]))) e.push({ family: x[2], given: x[1].trim() });
        if (e.length) it.editor = e;
      } else { it.type = 'book'; it.title = m[1]; it._book = true; }
    } // Title. Journal 2(5), 343–347 (2018).
    else if ((m = rest.match(new RegExp('^(.+?[.?!]) (.+?),? (\\d+)(?: ?\\(([^)]+)\\))?[,:] ?' + PP + ' \\(' + Y + '\\)\\.?$', 'u')))) {
      it.type = 'article-journal'; it.title = m[1]; it['container-title'] = m[2]; it.volume = m[3]; if (m[4]) it.issue = m[4]; it.page = m[5]; year(m[6]);
    } // Title. Journal. 2018;2(5):343-7.
    else if ((m = rest.match(new RegExp('^(.+?[.?!]) (.+?)\\.? ' + Y + '(?: \\w{3}(?: \\d+)?)?; ?(\\d+)(?:\\(([^)]+)\\))?: ?' + PP + '\\.?$', 'u')))) {
      it.type = 'article-journal'; it.title = m[1]; it['container-title'] = m[2]; year(m[3]); it.volume = m[4]; if (m[5]) it.issue = m[5]; it.page = m[6];
    } // Title. 2nd ed. New York: Basic Books; 2007.
    else if ((m = rest.match(new RegExp('^(.+?)\\. (?:(\\d+)(?:st|nd|rd|th) ed\\.? )?([^:.;]+): ([^;]+); ?' + Y + '\\.?$', 'u')))) {
      it.type = 'book'; it.title = m[1]; if (m[2]) it.edition = m[2]; it['publisher-place'] = m[3]; it.publisher = m[4]; year(m[5]); it._book = true;
    } else return null;
    it.title = it.title.replace(/^[“"]|[”"]$/g, '').replace(/[.,]$/, '').trim();
    if (it['container-title']) it['container-title'] = it['container-title'].replace(/^[\s.,]+|[\s,]+$/g, '');
    return it.title.length > 2 ? it : null;
  }

  function parseApa(t) {
    const m = t.match(/^(.+?)\s*\((?:(\d{4})\/)?(\d{4}|n\.d\.|in press)([a-z])?(?:,[^)]*)?\)\.?\s*(.+)$/i);
    if (!m) return null;
    let rest = m[5], url;
    const eds = /\(Eds?\.\)\.?$/.test(m[1].trim());
    const people = entryAuthors(t);
    if (!people.length) return null;
    rest = rest.replace(/\s*(?:Retrieved (?:from|\w+ \d+, \d{4}, from)\s*)?(https?:\/\/\S+?)\.?$/i, (x, u) => { url = u; return ''; }).trim();
    const cut = rest.match(/^(.+?(?:\([^)]*\))?[.?!])(?:\s+(?=[\p{Lu}[(\d])(.*))?$/u);
    let title = (cut ? cut[1] : rest).replace(/\.$/, '').trim(), tail = ((cut && cut[2]) || '').replace(/\.$/, '').trim();
    const it = {};
    if (eds) it.editor = people; else it.author = people;
    if (/^\d{4}$/.test(m[3])) it.issued = { 'date-parts': [[+m[3]]] };
    if (m[2]) it['original-date'] = { 'date-parts': [[+m[2]]] };
    const ed = title.match(/\s*\((?:([\w.]+) ed\.)?[^)]*\)$/);
    if (ed && ed[1]) { it.edition = ed[1].replace(/\D+$/, '') || ed[1]; title = title.slice(0, ed.index); }
    const inn = tail.match(/^In\s+(?:(.+?)\s*\(Eds?\.\),\s*)?(.+?)\s*\((?:[^)]*?,\s*)?pp?\.\s*([\d–-]+)\)\.?\s*(.*)$/);
    const art = tail.match(/^(.+?),\s*(\d+)\s*(?:\(([^)]+)\))?(?:,\s*([\w–.-]+))?$/);
    if (inn) {
      it.type = 'chapter'; it['container-title'] = inn[2]; it.page = inn[3]; if (inn[4]) it.publisher = inn[4];
      if (inn[1]) { const e = []; const rx = /((?:\p{Lu}\.[ -]?)+)\s*([\p{L}'’-]+(?: [\p{L}'’-]+)?)(?=,|\s*&|$)/gu; let x; while ((x = rx.exec(inn[1]))) e.push({ family: x[2], given: x[1].trim() }); if (e.length) it.editor = e; }
    } else if (art) {
      it.type = 'article-journal'; it['container-title'] = art[1]; it.volume = art[2]; if (art[3]) it.issue = art[3]; if (art[4]) it.page = art[4];
    } else {
      it.type = /unpublished|dissertation|thesis/i.test(rest) ? 'thesis' : url && !tail ? 'webpage' : 'book';
      if (tail) it.publisher = tail.replace(/^\[.*?\]\s*/, '');
    }
    it.title = title.replace(/\s*\[[^\]]*\]$/, '');
    if (url) it.URL = url;
    return it.title.length > 2 ? it : null;
  }

  // ---------- is this record the paper in the entry? ----------
  const grams = (s) => { const w = s.split(' '); return w.length < 2 ? w : w.slice(1).map((x, i) => w[i] + ' ' + x); };
  function score(text, it) {
    const E = norm(text), Eg = new Set(grams(E)), full = norm(it.title);
    const main = norm(R.plain(it.title).split(/[:?]/)[0]);
    const share = (s) => { const g = grams(s); return g.filter((x) => Eg.has(x)).length / g.length; };
    let title = (' ' + E + ' ').includes(' ' + full + ' ') ? 1 : share(full);
    if (title < 0.92 && main.split(' ').length >= 4 && (' ' + E + ' ').includes(' ' + main + ' ')) title = 0.92;
    const typedAs = parseEntry(text), book = !!(typedAs && typedAs._book);
    // "The ritual animal" for "The Ritual Animal: Imitation and Cohesion...": fine for a book, if it is a book.
    const short = book && it.type === 'book' && main.split(' ').length >= 2 && norm(typedAs.title) === main;
    if (short) title = Math.max(title, 0.95);
    // The record's first author must be the entry's first author, not just someone named in it (an editor, say).
    const people = it.author || it.editor || [], mine = entryAuthors(text)[0];
    const fam = people[0] && norm(people[0].family || people[0].literal), typed = mine && norm(mine.family || mine.literal);
    const author = !!fam && (typed ? typed === fam || (' ' + typed + ' ').includes(' ' + fam + ' ') || (' ' + fam + ' ').includes(' ' + typed + ' ') : E.startsWith(fam + ' '));
    const y = entryYear(text), yi = parseInt(R.year(it), 10), yt = parseInt(String(y).split('/').pop(), 10);
    const gap = yi && yt ? Math.abs(yi - yt) : 9;
    const inEntry = (k) => { const v = norm(it[k]); return !!v && (' ' + E + ' ').includes(' ' + v + ' '); };
    const journal = inEntry('container-title') || inEntry('container-title-short');
    const vol = it.volume ? new RegExp('\\b' + String(it.volume).replace(/\W/g, '') + '\\b').test(E) : false;
    let rank = 3 * title + (author ? 1.5 : 0) + (gap === 0 ? 1 : gap <= 2 ? 0.5 : 0) + (journal ? 1 : 0) + (vol ? 0.5 : 0);
    const saysPre = /preprint|arxiv|osf\.io|ssrn/i.test(text);
    if (it.type === 'article' && !saysPre) rank -= 1; if (it.type === 'article' && saysPre) rank += 1;
    // One- and two-word titles match by accident, so they need the journal too.
    const enough = full.split(' ').length >= 3 || journal || short;
    // Some records have no year at all. The same title, author and book is enough then, and your list supplies the year.
    const undated = !yi && title === 1 && journal;
    // A review or a chapter often carries the book's name.
    const notTheBook = book && ['article-journal', 'article', 'chapter', 'paper-conference', 'review'].includes(it.type);
    // A preprint record can stand in for the article only if you say so.
    const wrongKind = (it.type === 'article' && !saysPre) || (short && gap !== 0);
    const how = notTheBook ? 'none' : title >= 0.9 && author && (gap <= 2 || undated) && enough && !wrongKind ? 'sure' : (title >= 0.65 && author) || (title >= 0.9 && enough && (gap === 0 || journal) && !(fam && typed)) ? 'check' : 'none';
    return { how, rank, title, author, gap, journal };
  }
  function best(text, list) {
    const s = list.map((it) => ({ it, ...score(text, it) })).filter((x) => x.how !== 'none');
    const order = { sure: 1, check: 0 };
    s.sort((a, b) => order[b.how] - order[a.how] || b.rank - a.rank);
    return s[0] || null;
  }

  // ---------- citations in the text ----------
  // refs: [{ key, sets: [[surname,...],...], years: Set, who }]
  function makeRef(key, { item, text, extraYears }) {
    const sets = [], years = new Set(extraYears || []);
    const add = (l) => { const a = (l || []).map((x) => x.family || x.literal).filter(Boolean); if (a.length) sets.push(a.map(fold)); };
    if (item) { add(item.author || item.editor); }
    if (text) { add(entryAuthors(text)); const y = entryYear(text); if (y) years.add(y); }
    if (!years.size && item) years.add(R.year(item));
    // "World Health Organization" is often cited as WHO.
    for (const s of sets.slice()) if (s.length === 1 && s[0].split(' ').length > 2) {
      const ac = s[0].split(' ').filter((w) => !['of', 'the', 'and', 'for', 'in', 'on'].includes(w)).map((w) => w[0]).join('');
      if (ac.length > 2) sets.push([ac]);
    }
    return { key, sets, years, who: item ? R.who(item) : '' };
  }

  const isWord = (c) => !!c && /[\p{L}\p{N}]/u.test(c);
  // Does `lead` (already folded) end in this reference's names? Returns where they start.
  function namesAtEnd(lead, ref) {
    let good = null;
    for (const A of ref.sets) {
      for (let pos = lead.lastIndexOf(A[0]); pos >= 0; pos = pos ? lead.lastIndexOf(A[0], pos - 1) : -1) {
        const end = pos + A[0].length;
        if (isWord(lead[pos - 1]) || lead[pos - 1] === '-' || isWord(lead[end]) || lead[end] === '-') continue;
        let tail = lead.slice(end).replace(/[\s,]+$/, ''), poss = false;
        if (/(?:'s|')$/.test(tail)) { poss = true; tail = tail.replace(/(?:'s|')$/, ''); }
        let exact = null;
        const etal = /^,?\s*(?:et al\.?|(?:and|&) (?:colleagues|others|coworkers|co-workers|coauthors))$/;
        if (!tail) exact = A.length === 1;
        else if (etal.test(tail)) { if (A.length > 1) exact = A.length > 2 || /colleag|others|work|auth/.test(tail); }
        else {
          let rest = tail, k = 1;
          for (; k < A.length; k++) {
            const j = rest.match(/^\s*,?\s*(?:&|and)?\s*(?:[a-z]\.\s*)*/)[0].length;
            if (!j || !rest.startsWith(A[k], j) || isWord(rest[j + A[k].length])) break;
            rest = rest.slice(j + A[k].length);
          }
          if (k > 1 && !rest) exact = k === A.length; else if (k > 1 && etal.test(rest)) exact = true;
        }
        if (exact === null) continue;
        const ini = lead.slice(0, pos).match(/(?:^|[^\p{L}])((?:[a-z]\.[\s-]*)+)$/u);
        const start = ini ? pos - ini[1].length : pos;
        if (!good || (exact && !good.exact)) good = { start, exact, poss };
        break;
      }
      if (good && good.exact) break;
    }
    return good;
  }
  function lookup(lead, year, refs) {
    const hits = [];
    for (const r of refs) if (r.years.has(year)) { const n = namesAtEnd(lead, r); if (n) hits.push({ ref: r, ...n }); }
    const exact = hits.filter((x) => x.exact);
    if (exact.length === 1) return { hit: exact[0] };
    if (hits.length) return { ask: exact.length ? exact : hits };
    // "2010" when the list has 2010a and 2010b
    if (/^\d{4}$/.test(year)) for (const r of refs) if ([...r.years].some((y) => y.length === 5 && y.startsWith(year))) { const n = namesAtEnd(lead, r); if (n) hits.push({ ref: r, ...n }); }
    return hits.length ? { ask: hits } : {};
  }

  const MONTH = /^(?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|fall|autumn|winter|since|in|by|until|before|after|study|wave|version|table|figure)$/;
  function looksNamed(raw, needMark) {
    const m = raw.match(/(\p{Lu}[\p{L}'’-]+)((?:,? (?:&|and) (?:\p{Lu}\.\s*)*\p{Lu}[\p{L}'’-]+| et al\.?| (?:and|&) colleagues)?)(,?)\s*$/u);
    return !!m && !MONTH.test(fold(m[1])) && (!needMark || !!m[2] || !!m[3]);
  }
  const LOC = /^(?:pp?\.|pages?|chapters?|ch\.|sections?|sec\.|para(?:graph|\.)?s?|tables?|figures?|fig\.)\s*[\p{L}\d][\p{L}\d\s,–—.-]*$/iu;

  // One "Names, year, year, p. 3 ..." stretch. Returns items, or what went wrong.
  function readPart(raw, refs) {
    const items = [];
    let s = raw;
    for (;;) {
      const f = fold(s), y = f.match(new RegExp('(?<![\\p{L}\\p{N}])(' + YEAR + ')(?![\\p{L}\\p{N}])', 'u'));
      if (!y) break;
      const years = [y[1]], lead = f.slice(0, y.index);
      let at = y.index + y[1].length, more;
      while ((more = f.slice(at).match(new RegExp('^\\s*,\\s*(?:and |& )?(' + YEAR + '|[a-z](?=\\s*(?:,|$)))(?![\\p{L}\\p{N}])', 'u')))) {
        years.push(more[1].length === 1 ? years[years.length - 1].replace(/[a-z]$/, '') + more[1] : more[1]);
        at += more[0].length;
      }
      if (f[at] === '/' || f[at] === '-') return { bad: s.trim(), named: looksNamed(s.slice(0, y.index), true) };
      const got = years.map((yr) => lookup(lead, yr, refs));
      const fail = got.findIndex((g) => !g.hit);
      if (fail >= 0) return { bad: s.trim(), named: looksNamed(s.slice(0, y.index), true) || !!got[fail].ask, ask: years.length === 1 ? got[fail].ask : null, plan: { raw: s, lead, at } };
      const start = got[0].hit.start, first = items.length;
      got.forEach((g) => items.push({ key: g.hit.ref.key }));
      const pre = s.slice(0, start).replace(/^[\s,]+/, '').trim();
      if (pre) items[first].a = pre;
      s = s.slice(at);
      const again = new RegExp('(?<![\\p{L}\\p{N}])' + YEAR + '(?![\\p{L}\\p{N}])', 'u').test(fold(s));
      if (again) continue;
      endPart(items[items.length - 1], s);
      s = '';
    }
    return { items };
  }
  function endPart(x, rest) {
    const colon = rest.match(/^\s*:\s*(\d[\d\s,–-]*)$/);
    if (colon) { x.p = colon[1].trim(); return; }
    const t = rest.replace(/^[\s,:]+/, '').trim();
    if (!t) return;
    if (LOC.test(t)) x.p = t.replace(/^pp?\.\s*/i, ''); else x.z = t;
  }

  function authorDate(text, refs) {
    const out = [], rx = /\(([^()]{3,700})\)/g, hasYear = new RegExp('(?<![\\p{L}\\p{N}])' + YEAR + '(?![\\p{L}\\p{N}])', 'u');
    let m;
    while ((m = rx.exec(text))) {
      const body = m[1], f = fold(body), start = m.index, end = start + m[0].length;
      if (!hasYear.test(f)) continue;
      if (new RegExp('^\\s*' + YEAR + '(?![\\p{L}\\p{N}])', 'u').test(f)) {
        // Rad and Ginges (2018, p. 4)
        const lead = text.slice(Math.max(0, start - 400), start), off = start - lead.length;
        const base = lead.replace(/\s+$/, '').length;
        const y = f.match(new RegExp(YEAR))[0], one = lookup(fold(lead).slice(0, base), y, refs);
        const got = one.hit ? readPart(lead.slice(one.hit.start, base) + ' ' + body, refs) : {};
        if (!got.items || body.includes(';')) {
          if (one.ask && !body.includes(';')) out.push({ start, end, raw: near(lead, one.ask[0].start) + m[0], ask: one.ask.map((h) => h.ref.key), items: [{ ...narr(body), s: 1 }] });
          else if (looksNamed(lead, false)) out.push({ start, end, raw: near(lead, -1) + m[0], why: 'none' });
          continue;
        }
        const items = got.items.map(({ a, ...x }) => x), h = one.hit;
        const typed = lead.slice(h.start, base);
        if (items.length === 1 && !h.poss && typed === h.ref.who.replace(' & ', ' and ')) out.push({ start: off + h.start, end, raw: text.slice(off + h.start, end), items, v: 1 });
        else out.push({ start, end, raw: typed + ' ' + m[0], items: items.map((x) => ({ ...x, s: 1 })) }); // keep the names as you wrote them
        continue;
      }
      const items = [], bad = []; let loose = '', ask = null;
      const parts = body.split(';');
      parts.forEach((p) => {
        if (!hasYear.test(fold(p))) { const t = p.trim(); if (!t) return; if (items.length) { const l = items[items.length - 1]; l.z = l.z ? l.z + '; ' + t : t; } else loose += t + '; '; return; }
        const r = readPart(p, refs);
        if (!r.items) { bad.push(r); if (r.ask && parts.length === 1) ask = r; return; }
        if (loose) { r.items[0].a = loose + (r.items[0].a || ''); loose = ''; }
        items.push(...r.items);
      });
      if (!bad.length) { if (items.length) out.push({ start, end, raw: m[0], items }); continue; }
      if (!items.length && !bad.some((b) => b.named)) continue;
      if (ask) {
        const h = ask.ask[0], x = {}, pre = ask.plan.raw.slice(0, h.start).trim();
        if (pre) x.a = pre;
        endPart(x, ask.plan.raw.slice(ask.plan.at));
        out.push({ start, end, raw: m[0], ask: ask.ask.map((q) => q.ref.key), items: [x] });
      } else out.push({ start, end, raw: m[0], why: 'none', which: bad.map((b) => b.bad) });
    }
    return out;
  }
  const near = (lead, at) => { const t = at >= 0 ? lead.slice(at) : (lead.match(/[^.;()]{0,45}$/) || [''])[0].replace(/^\S*\s/, ''); return t.replace(/\s+$/, '') + ' '; };
  const narr = (body) => { const x = {}; endPart(x, body.replace(new RegExp('^\\s*' + YEAR, 'i'), '')); return x; };

  // [1, 3–5], superscripts, or (1, 3–5)
  function numbered(el, byNum, mode) {
    const out = [], t = el.t;
    const take = (start, end, inner, loc) => {
      const items = []; let ok = true;
      for (const bit of inner.split(/[,;]/)) {
        const m = bit.trim().match(/^(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?$/);
        if (!m) { ok = false; break; }
        const a = +m[1], b = m[2] ? +m[2] : a;
        if (b < a || b - a > 60) { ok = false; break; }
        for (let n = a; n <= b; n++) { const k = byNum.get(n); if (k == null) ok = false; else items.push({ key: k }); }
      }
      if (ok && items.length) { if (loc) items[items.length - 1].p = loc.replace(/^pp?\.\s*/i, ''); out.push({ start, end, raw: t.slice(start, end), items }); }
      else if (mode !== 'paren') out.push({ start, end, raw: t.slice(start, end), why: 'number' });
    };
    if (mode === 'sup') {
      for (const [a, b] of el.sup || []) { const s = t.slice(a, b + 1), m = s.match(/^\s*(\d{1,3}(?:\s*[-–—,;]\s*\d{1,3})*)\s*$/); // m², R², χ², ηp²: an exponent, not a citation
        if (m && /^[23]$/.test(m[1]) && /(?:^|[^\p{L}])(?:[kcmµn]?m|s|kg|ft|[RrfFdxXzNn]|[ηχωεσ]p?)\s*$|\d$/u.test(t.slice(Math.max(0, a - 6), a))) continue;
        if (m) take(a + s.indexOf(m[1]), a + s.indexOf(m[1]) + m[1].length, m[1]); }
    } else {
      const rx = mode === 'paren' ? /\((\d{1,3}(?:\s*[-–—,;]\s*\d{1,3})*)(?:,\s*(pp?\.\s*[\d–-]+))?\)/g : /\[(\d{1,3}(?:\s*[-–—,;]\s*\d{1,3})*)(?:,\s*(pp?\.\s*[\d–-]+))?\]/g;
      let m; while ((m = rx.exec(t))) take(m.index, m.index + m[0].length, m[1], m[2]);
    }
    return out;
  }

  // skip: set of element numbers that belong to the reference list.
  function findCitations(els, refs, { numberedList, byNum, skip }) {
    const free = (e, c) => !(e.own || []).some(([a, b]) => c.start <= b && c.end > a);
    const all = (fn) => { const o = []; els.forEach((e, i) => { if (skip.has(i) || !e.t) return; for (const c of fn(e)) if (free(e, c)) o.push({ ...c, el: i, before: e.t.slice(Math.max(0, c.start - 70), c.start) }); }); return o; };
    const ad = all((e) => authorDate(e.t, refs));
    if (!numberedList) return { mode: 'names', list: ad };
    const ready = (l) => l.filter((c) => c.items).length, tries = [['names', ad]];
    for (const mode of ['bracket', 'sup', 'paren']) tries.push([mode, all((e) => numbered(e, byNum, mode))]);
    // Bracketed or raised numbers win over bare "(1)", which may just be counting points.
    tries.sort((a, b) => (ready(b[1]) * (b[0] === 'paren' ? 0.5 : 1)) - (ready(a[1]) * (a[0] === 'paren' ? 0.5 : 1)));
    return { mode: tries[0][0], list: tries[0][1] };
  }

  const api = { fold, norm, findList, entryYear, entryAuthors, parseEntry, score, best, makeRef, namesAtEnd, authorDate, numbered, findCitations };
  root.Scan = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
