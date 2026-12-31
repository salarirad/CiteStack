/**
 * CiteStack: the part that reads and updates your Google Docs.
 *
 * It runs in your own Google account and only opens the Doc you press a Cite
 * command in. It answers only to requests that carry the private KEY below.
 * It changes citation links and the reference list, plus the typed citations
 * you approve in "Link typed citations". To show you a citation, it adds a
 * bookmark there and removes it again shortly after.
 */
var KEY = '__KEY__';
var VERSION = 3;

function doGet() {
  return ContentService.createTextOutput('CiteStack script is running. Copy this page\'s web app address into the CiteStack settings page.');
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents);
    if (KEY.indexOf('__') === 0 || req.key !== KEY) {
      out = { ok: false, code: 'key', error: 'The script and the extension have different keys. Copy the script again from CiteStack settings and deploy a new version.' };
    } else if (req.action === 'ping') {
      out = { ok: true, version: VERSION };
    } else {
      var lock = LockService.getUserLock();
      lock.waitLock(20000);
      try {
        out = req.action === 'read' ? readDoc_(req) : req.action === 'write' ? writeDoc_(req) : req.action === 'scan' ? scanDoc_(req) : req.action === 'link' ? linkDoc_(req) : req.action === 'mark' ? markDoc_(req) : { ok: false, error: 'Unknown request.' };
      } finally {
        lock.releaseLock();
      }
    }
  } catch (err) {
    out = { ok: false, code: 'script', error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the editor if you want to approve access before deploying. */
function authorize() {
  DocumentApp.openById; // makes Google ask for permission to edit Docs
}

// ---------------------------------------------------------------- reading

function open_(req) {
  var doc = DocumentApp.openById(req.docId);
  var part = doc;
  if (req.tab && doc.getTab) {
    var tab = doc.getTab(req.tab);
    if (tab) part = tab.asDocumentTab();
  }
  return { doc: doc, part: part, body: part.getBody() };
}

/** Calls fn(textElement, footnoteNumber, bodyChildIndex, footnote) for all text in reading order, footnotes where they are cited. */
function eachText_(body, fn) {
  var T = DocumentApp.ElementType, note = 0;
  function walk(el, inNote, top, foot) {
    var type = el.getType();
    if (type === T.TEXT) { fn(el.asText(), inNote, top, foot); return; }
    if (type === T.TABLE_OF_CONTENTS) return;
    if (type === T.FOOTNOTE) {
      note++;
      var contents = el.asFootnote().getFootnoteContents();
      if (contents) walk(contents, note, -1, el);
      return;
    }
    if (!el.getNumChildren) return;
    for (var i = 0; i < el.getNumChildren(); i++) walk(el.getChild(i), inNote, top, foot);
  }
  for (var i = 0; i < body.getNumChildren(); i++) {
    var c = body.getChild(i), t = c.getType();
    walk(c, 0, t === T.PARAGRAPH || t === T.LIST_ITEM ? i : -1);
  }
}

/** Every citation link in reading order. */
function collect_(body) {
  var found = [];
  eachText_(body, function (el, inNote, top, foot) {
    var s = el.getText();
    if (!s) return;
    var cuts = el.getTextAttributeIndices(), run = null;
    for (var i = 0; i < cuts.length; i++) {
      var from = cuts[i], to = (i + 1 < cuts.length ? cuts[i + 1] : s.length) - 1;
      if (to < from) continue;
      var url = el.getLinkUrl(from);
      if (url && url.indexOf('#cite=') > 0) {
        if (run && run.url === url && run.end === from - 1) { run.end = to; continue; }
        run = { el: el, start: from, end: to, url: url, note: inNote, foot: foot };
        found.push(run);
      } else {
        run = null;
      }
    }
  });
  return found;
}

/** Paragraphs that belong to the reference list: they hold links ending in #citelist=... */
function listParas_(body) {
  var T = DocumentApp.ElementType, out = [];
  for (var i = 0; i < body.getNumChildren(); i++) {
    var p = body.getChild(i);
    var item = p.getType() === T.LIST_ITEM;
    if (!item && p.getType() !== T.PARAGRAPH) continue;
    p = item ? p.asListItem() : p.asParagraph();
    if (!p.getText()) continue;
    var ours = [], foreign = false, url = null;
    for (var c = 0; c < p.getNumChildren(); c++) {
      var k = p.getChild(c);
      if (k.getType() !== T.TEXT) { foreign = true; continue; }
      var t = k.asText(), s = t.getText(), cuts = t.getTextAttributeIndices();
      for (var j = 0; j < cuts.length; j++) {
        var from = cuts[j], to = (j + 1 < cuts.length ? cuts[j + 1] : s.length) - 1;
        if (to < from) continue;
        var u = t.getLinkUrl(from);
        if (u && u.indexOf('#citelist=') > 0) { ours.push({ el: t, start: from, end: to }); url = url || u; }
        else if (/\S/.test(s.substring(from, to + 1))) foreign = true;
      }
    }
    if (ours.length) out.push({ p: p, runs: ours, foreign: foreign, item: item, url: url, text: p.getText() });
  }
  return out;
}

function readDoc_(req) {
  var o = open_(req);
  var cites = collect_(o.body).map(function (r) {
    var s = r.el.getText();
    return { url: r.url, text: s.substring(r.start, r.end + 1), before: s.substring(Math.max(0, r.start - 60), r.start), note: r.note };
  });
  var style = null;
  listParas_(o.body).some(function (l) {
    var m = l.url.match(/#citelist=([^&]+)/);
    if (m && m[1] !== 'here' && m[1] !== 'plain' && m[1] !== 'extra') { style = decodeURIComponent(m[1]); return true; }
    return false;
  });
  return { ok: true, name: o.doc.getName(), cites: cites, style: style };
}

// ---------------------------------------------------------------- showing a citation

/**
 * Google Docs can open at a bookmark, so this puts one just after each citation
 * you asked to see. req.drop holds the ones from last time, which are removed.
 */
function markDoc_(req) {
  var o = open_(req), ids = [];
  (req.drop || []).forEach(function (id) {
    var b = o.part.getBookmark(id);
    if (b) b.remove();
  });
  if (req.want && req.want.length) {
    var found = collect_(o.body);
    ids = req.want.map(function (w) {
      var r = found[w.at] && found[w.at].url === w.url ? found[w.at] : found.filter(function (f) { return f.url === w.url; })[0];
      if (!r) return null;
      try {
        return o.part.addBookmark(o.part.newPosition(r.el, r.end + 1)).getId();
      } catch (e) {
        if (!r.foot) return null;
      }
      try {
        // Where a footnote can't hold one, use its number in the main text.
        var p = r.foot.getParent();
        return o.part.addBookmark(o.part.newPosition(p, p.getChildIndex(r.foot) + 1)).getId();
      } catch (e) {
        return null;
      }
    });
  }
  o.doc.saveAndClose();
  return { ok: true, ids: ids };
}

// ---------------------------------------------------------------- writing

function writeDoc_(req) {
  var o = open_(req);
  var found = collect_(o.body);
  var same = found.length === req.expect.length && found.every(function (r, i) { return r.url === req.expect[i]; });
  if (!same) return { ok: false, code: 'changed', error: 'The Doc changed while it was being formatted.' };

  // Look of the surrounding text, for the reference list.
  var model = found.length ? look_(found[0]) : {};
  var changed = 0;
  // Last to first, so earlier positions stay valid.
  for (var i = found.length - 1; i >= 0; i--) {
    var up = req.updates[i];
    if (!up || !up.segs.length) continue;
    var r = found[i], look = look_(r), t = segText_(up.segs);
    r.el.insertText(r.start, t);
    r.el.deleteText(r.start + t.length, r.end + t.length);
    paint_(r.el, r.start, up.segs, up.url, look);
    if (up.gap) gap_(r.el, r.start, !!up.segs[0].sup);
    changed++;
  }
  var refs = req.bib ? writeList_(o.body, req.bib, model) : 0;
  o.doc.saveAndClose();
  return { ok: true, changed: changed, refs: refs };
}

/** Raised numbers sit against the word; everything else needs a space before it. */
function gap_(el, at, raised) {
  if (at < 1 || el.getLinkUrl(at - 1)) return;
  var c = el.getText().charAt(at - 1);
  if (raised && c === ' ' && at > 1) el.deleteText(at - 1, at - 1);
  else if (!raised && !/[\s(\[{\/\u2014\u2013\u201c\u2018"-]/.test(c)) el.insertText(at, ' ').setLinkUrl(at, at, null);
}

function segText_(segs) { return segs.map(function (s) { return s.t; }).join(''); }

/** Font, size, colour and bold of the text next to a citation. */
function look_(r) {
  var s = r.el.getText(), at = -1;
  if (r.start > 0 && !r.el.getLinkUrl(r.start - 1)) at = r.start - 1;
  else if (r.end + 1 < s.length && !r.el.getLinkUrl(r.end + 1)) at = r.end + 1;
  var from = at < 0 ? r.start : at;
  return {
    font: r.el.getFontFamily(from), size: r.el.getFontSize(from),
    color: at < 0 ? null : r.el.getForegroundColor(from),
    bold: at < 0 ? false : !!r.el.isBold(from)
  };
}

/** Styles text already in place. Links are kept, but made to look like normal text. */
function paint_(el, start, segs, url, look) {
  var A = DocumentApp.TextAlignment, at = start, last = start + segText_(segs).length - 1;
  el.setLinkUrl(start, last, url);
  el.setUnderline(start, last, false);
  el.setForegroundColor(start, last, look.color || '#000000');
  if (look.font) el.setFontFamily(start, last, look.font);
  if (look.size) el.setFontSize(start, last, look.size);
  el.setBold(start, last, !!look.bold);
  el.setItalic(start, last, false);
  el.setTextAlignment(start, last, A.NORMAL);
  segs.forEach(function (s) {
    var end = at + s.t.length - 1;
    if (s.i) el.setItalic(at, end, true);
    if (s.b) el.setBold(at, end, true);
    if (s.u) el.setUnderline(at, end, true);
    if (s.sup) el.setTextAlignment(at, end, A.SUPERSCRIPT);
    if (s.sub) el.setTextAlignment(at, end, A.SUBSCRIPT);
    at = end + 1;
  });
}

function writeList_(body, bib, model) {
  var all = listParas_(body), isExtra = function (l) { return l.url.indexOf('#citelist=extra') > 0; };
  var extra = all.filter(isExtra), old = all.filter(function (l) { return !isExtra(l); }), reuse = [], drop = [], cur = null, i;
  var pos = old.length ? body.getChildIndex(old[0].p) : extra.length ? body.getChildIndex(extra[0].p) : -1;
  old.forEach(function (l) {
    if (!l.foreign) {
      // Entries from an automatic numbered list are replaced by plain paragraphs, or the numbers would double.
      if (l.item) drop.push(l); else reuse.push(l);
      return;
    }
    // You typed something of your own in this paragraph: take out only our text.
    for (var k = l.runs.length - 1; k >= 0; k--) l.runs[k].el.deleteText(l.runs[k].start, l.runs[k].end);
  });
  if (pos < 0 && bib.entries.length) {
    pos = body.getNumChildren();
    if (!endsWithHeading_(body)) {
      body.appendParagraph('References').setHeading(DocumentApp.ParagraphHeading.HEADING1);
      pos = body.getNumChildren();
    }
  }
  for (i = 0; i < bib.entries.length; i++) {
    var en = bib.entries[i], text = segText_(en.segs), l = reuse.shift(), p, look = model;
    if (l) {
      p = l.p;
      var isMarker = l.url.indexOf('#citelist=here') > 0;
      if (!isMarker) {
        var t0 = l.runs[0].el, a0 = l.runs[0].start;
        look = { font: t0.getFontFamily(a0), size: t0.getFontSize(a0), color: t0.getForegroundColor(a0), bold: false };
      }
      if (!isMarker && !bib.force && l.text === text && l.url === en.url) { cur = p; continue; }
      p.clear();
      if (isMarker || bib.force) shape_(p, bib);
    } else {
      p = body.insertParagraph(cur ? body.getChildIndex(cur) + 1 : pos, '');
      p.setHeading(DocumentApp.ParagraphHeading.NORMAL);
      if (cur) follow_(p, cur); else shape_(p, bib);
    }
    paint_(p.appendText(text), 0, en.segs, en.url, look);
    cur = p;
  }
  if (drop.length && body.getChildIndex(drop[drop.length - 1].p) === body.getNumChildren() - 1) body.appendParagraph('');
  drop.concat(reuse).forEach(function (l) {
    if (body.getChildIndex(l.p) === body.getNumChildren() - 1) l.p.clear(); // Docs never lets the last paragraph go
    else l.p.removeFromParent();
  });
  if (cur) extrasLast_(body, extra, cur);
  return bib.entries.length;
}

/** Entries of yours that no linked citation uses: kept word for word, moved below the list. */
function extrasLast_(body, extra, cur) {
  var at = body.getChildIndex(cur) + 1;
  var inPlace = extra.every(function (l, i) { return body.getChildIndex(l.p) === at + i; });
  if (!extra.length || inPlace) return;
  if (body.getChildIndex(extra[extra.length - 1].p) === body.getNumChildren() - 1) body.appendParagraph('');
  extra.forEach(function (l) {
    var c = l.p.copy(), to = body.getChildIndex(cur) + 1;
    cur = l.item ? body.insertListItem(to, c) : body.insertParagraph(to, c);
    l.p.removeFromParent();
  });
}

function endsWithHeading_(body) {
  for (var i = body.getNumChildren() - 1; i >= 0; i--) {
    var c = body.getChild(i);
    if (c.getType() !== DocumentApp.ElementType.PARAGRAPH) return false;
    var s = c.asParagraph().getText().trim();
    if (s) return /^(references|reference list|bibliography|works cited|literature cited)$/i.test(s);
  }
  return false;
}

/** First-time layout: hanging indent if the style uses one. */
function shape_(p, bib) {
  p.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
  p.setIndentFirstLine(0);
  p.setIndentStart(bib.hanging ? (bib.numbered ? 24 : 36) : 0);
}

/** Later entries copy whatever spacing you gave the one above. */
function follow_(p, from) {
  var v;
  if ((v = from.getAlignment()) != null) p.setAlignment(v);
  if ((v = from.getIndentStart()) != null) p.setIndentStart(v);
  if ((v = from.getIndentFirstLine()) != null) p.setIndentFirstLine(v);
  if ((v = from.getLineSpacing()) != null) p.setLineSpacing(v);
  if ((v = from.getSpacingAfter()) != null) p.setSpacingAfter(v);
  if ((v = from.getSpacingBefore()) != null) p.setSpacingBefore(v);
}

// ------------------------------------------- linking typed citations

/** The Doc's text, piece by piece, so the extension can look for typed citations. Changes nothing. */
function scanDoc_(req) {
  var o = open_(req), N = DocumentApp.ParagraphHeading.NORMAL, T = DocumentApp.ElementType, els = [];
  eachText_(o.body, function (el, note, top) {
    var s = el.getText(), e = { t: s, top: top, note: note, sup: [], own: [] };
    if (s) {
      var cuts = el.getTextAttributeIndices();
      for (var i = 0; i < cuts.length; i++) {
        var from = cuts[i], to = (i + 1 < cuts.length ? cuts[i + 1] : s.length) - 1;
        if (to < from) continue;
        var url = el.getLinkUrl(from), last;
        if (url && url.indexOf('#cite=') > 0) e.own.push([from, to]);
        if (url && url.indexOf('#citelist=') > 0) e.list = url.split('#citelist=')[1];
        if (el.getTextAlignment(from) === DocumentApp.TextAlignment.SUPERSCRIPT) {
          last = e.sup[e.sup.length - 1];
          if (last && last[1] === from - 1) last[1] = to; else e.sup.push([from, to]);
        }
      }
    }
    if (top >= 0) {
      var p = o.body.getChild(top), item = p.getType() === T.LIST_ITEM;
      e.kind = item ? 'L' : 'P';
      e.h = !item && p.asParagraph().getHeading() !== N;
    }
    els.push(e);
  });
  return { ok: true, els: els };
}

/**
 * Puts links on the citations you approved, and marks the entries they use in
 * the reference list. The words and their look stay exactly as they are.
 */
function linkDoc_(req) {
  var o = open_(req), els = [];
  eachText_(o.body, function (el) { els.push(el); });
  var same = els.length === req.count && req.links.every(function (l) {
    return els[l.el] && els[l.el].getText().substring(l.start, l.end) === l.text;
  });
  if (!same) return { ok: false, code: 'changed', error: 'The Doc was edited after it was scanned, so nothing was linked. Run the scan again.' };
  var failed = [];
  req.links.forEach(function (l, i) {
    try { relink_(els[l.el], l.start, l.end - 1, l.url, l.keep); } catch (e) { failed.push(i); }
  });
  o.doc.saveAndClose();
  return { ok: true, linked: req.links.length - failed.length, failed: failed };
}

/** Setting a link turns text blue and underlined, so put each stretch's own look back. */
function relink_(el, start, end, url, keepOldLinks) {
  var cuts = el.getTextAttributeIndices(), looks = [], len = el.getText().length;
  for (var i = 0; i < cuts.length; i++) {
    var from = Math.max(start, cuts[i]), to = Math.min(end, (i + 1 < cuts.length ? cuts[i + 1] : len) - 1);
    if (to >= from) looks.push([from, to, el.getForegroundColor(from), !!el.isUnderline(from), el.getLinkUrl(from)]);
  }
  looks.forEach(function (k) {
    if (keepOldLinks && k[4] && k[4].indexOf('#citelist=') < 0) return;
    el.setLinkUrl(k[0], k[1], url);
    el.setForegroundColor(k[0], k[1], k[2] || '#000000');
    el.setUnderline(k[0], k[1], k[3]);
  });
}
