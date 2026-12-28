// Talks to your own Google script. Nothing else is sent there, and the script
// only accepts requests that carry the private key made on the settings page.
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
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

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.type === 'script') { callScript(msg.payload, msg.authuser).then(reply); return true; }
  if (msg.type === 'options') { chrome.runtime.openOptionsPage(); }
});
