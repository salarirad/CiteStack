// Talks to your own Google script. Nothing else is sent there, and the script
// only accepts requests that carry the private key made on the settings page.
const library = (d) => chrome.tabs.create({ url: chrome.runtime.getURL('library.html') + (d && d.docId ? '#' + new URLSearchParams({ doc: d.docId, tab: d.tab || '', u: d.authuser || '' }) : '') });
chrome.action.onClicked.addListener(async () => { if ((await chrome.storage.local.get('scriptUrl')).scriptUrl) library(); else chrome.runtime.openOptionsPage(); });
chrome.runtime.onInstalled.addListener((d) => { if (d.reason === 'install') chrome.runtime.openOptionsPage(); });

async function callScript(payload, authuser) {
  const { scriptUrl, scriptKey } = await chrome.storage.local.get(['scriptUrl', 'scriptKey']);
  if (!scriptUrl) return { ok: false, code: 'setup', error: 'The Google script is not connected yet.' };
  const url = scriptUrl + (authuser ? '?authuser=' + encodeURIComponent(authuser) : '');
  let res, body;
  try {
    res = await fetch(url, {
      method: 'POST', credentials: 'include', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, key: scriptKey })
    });
    body = await res.text();
  } catch (e) {
    return { ok: false, code: 'network', error: 'Could not reach your Google script. Check your connection, and that this Chrome profile is signed in to the Google account that owns the script.' };
  }
  try { return JSON.parse(body); } catch (e) {
    return { ok: false, code: 'signin', error: 'Google answered with a web page instead of the script. Usually this means Chrome is signed in to a different Google account from the one that owns the script, or the script needs to be deployed again.' };
  }
}

// Bookmarks at the citations, so the sidebar can jump to them. One job at a time, and the list of which
// belongs to which is written here, so it is kept even if the sidebar closes meanwhile.
let line = Promise.resolve();
function mark(payload, authuser, key) {
  const job = line.then(async () => {
    const ids = (await chrome.storage.local.get(key))[key] || {}, drop = payload.drop || [];
    const want = (payload.want || []).filter((w) => !ids[w.key] || drop.includes(ids[w.key]));
    if (!want.length && !drop.length) return { ok: true, ids: [] };
    const r = await callScript({ ...payload, want }, authuser);
    if (!r.ok) return r;
    for (const k in ids) if (drop.includes(ids[k])) delete ids[k];
    want.forEach((w, i) => { if (r.ids[i]) ids[w.key] = r.ids[i]; });
    if (Object.keys(ids).length) await chrome.storage.local.set({ [key]: ids }); else await chrome.storage.local.remove(key);
    return { ...r, missed: want.filter((w, i) => !r.ids[i]) };
  });
  line = job.catch(() => {});
  return job;
}
// A citation that was just inserted gets its bookmark once Google has saved it. Several in a row go together.
const soon = new Map();
function markSoon(m, tries) {
  const q = soon.get(m.marks) || { ...m, want: [] };
  q.want.push(...(m.want || [{ at: -1, url: m.url, key: m.key }]));
  clearTimeout(q.timer);
  q.timer = setTimeout(async () => {
    soon.delete(m.marks);
    const no = 'no' + m.marks, s = await chrome.storage.local.get(['scriptUrl', 'marksOff', no]); if (!s.scriptUrl || s.marksOff || s[no]) return;
    const r = await mark({ action: 'mark', docId: q.docId, tab: q.tab, want: q.want }, q.authuser, q.marks);
    if (r.ok && r.missed && r.missed.length && !tries) markSoon({ ...q, want: r.missed }, 1); // not saved yet: once more
  }, tries ? 8000 : 4000);
  soon.set(m.marks, q);
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.type === 'script') { (msg.marks ? mark(msg.payload, msg.authuser, msg.marks) : callScript(msg.payload, msg.authuser)).then(reply); return true; }
  if (msg.type === 'markSoon') markSoon(msg);
  if (msg.type === 'library') library(msg.doc);
  if (msg.type === 'options') { chrome.runtime.openOptionsPage(); }
});
