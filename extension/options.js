const $ = (id) => document.getElementById(id), store = chrome.storage.local;
if (location.hash === '#drawer') {
  document.documentElement.classList.add('drawer');
  $('back').onclick = () => { location.href = 'panel.html'; };
  $('shut').onclick = () => parent.postMessage({ type: 'close' }, 'https://docs.google.com');
}
if (!/Mac/.test(navigator.platform)) $('k').textContent = 'Ctrl+Alt+P';
(async () => {
  let { scriptKey, scriptUrl, mail } = await store.get(['scriptKey', 'scriptUrl', 'mail']);
  if (!scriptKey) { scriptKey = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join(''); await store.set({ scriptKey }); }
  $('url').value = scriptUrl || ''; $('mail').value = mail || '';
  const copy = (to, say) => async () => {
    const code = (await (await fetch(chrome.runtime.getURL('script/Code.gs'))).text()).replace('__KEY__', scriptKey);
    await navigator.clipboard.writeText(code); $(to).textContent = say;
  };
  $('card').checked = !(await store.get('cardOff')).cardOff;
  $('card').onchange = () => store.set({ cardOff: !$('card').checked });
  $('marks').checked = !(await store.get('marksOff')).marksOff;
  $('marks').onchange = () => store.set({ marksOff: !$('marks').checked });
  $('copy').onclick = copy('copied', 'Copied. Paste it into the new project.');
  $('copy2').onclick = copy('copied2', 'Copied. Paste it over the old code.');
  const check = async () => {
    const r = await chrome.runtime.sendMessage({ type: 'script', payload: { action: 'ping' } }), new_ = r.ok && r.version >= 3;
    $('ver').className = new_ ? 'good' : 'bad'; $('ver').textContent = new_ ? 'Up to date.' : r.ok ? 'Still the old version. Deploy a new version in step 3.' : r.error;
    if (new_) $('upstate').textContent = 'Your script is up to date. Nothing to do here.';
  };
  $('check').onclick = check;
  if (scriptUrl) check(); else $('up').style.display = 'none';
  $('mail').onchange = () => store.set({ mail: $('mail').checkValidity() ? $('mail').value.trim() : '' });
  $('save').onclick = async () => {
    const u = $('url').value.trim().split('?')[0], s = $('state');
    if (!/^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(u)) { s.className = 'bad'; s.textContent = 'That doesn’t look like a web app URL. It starts with https://script.google.com and ends with /exec.'; return; }
    await store.set({ scriptUrl: u }); s.className = ''; s.textContent = 'Testing…';
    const r = await chrome.runtime.sendMessage({ type: 'script', payload: { action: 'ping' } });
    s.className = r.ok ? 'good' : 'bad'; if (r.ok) { $('up').style.display = ''; check(); } s.textContent = r.ok ? 'Connected. CiteStack › Format citations now works.' : r.error;
  };
  $('csl').onchange = async () => {
    const f = $('csl').files[0]; if (!f) return;
    const xml = await f.text(), d = new DOMParser().parseFromString(xml, 'text/xml'), t = d.querySelector('info > title');
    if (d.querySelector('parsererror') || d.documentElement.localName !== 'style' || !t) { $('cslmsg').className = 'bad'; $('cslmsg').textContent = 'That file isn’t a CSL style.'; return; }
    const id = 'own-' + f.name.replace(/\.\w+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await store.set({ ['own:' + id]: { title: t.textContent.trim(), xml } });
    $('cslmsg').className = 'good'; $('cslmsg').textContent = 'Added “' + t.textContent.trim() + '”. Find it under CiteStack › Citation style.';
  };
})();
