// Runs in the page itself. Google Docs only accepts a scripted paste that is
// created here, so the rest of the extension hands the text over by event.
(() => {
  document.addEventListener('citebox-paste', (ev) => {
    let handled = false;
    try {
      const { html, text } = JSON.parse(ev.detail);
      const frame = document.querySelector('iframe.docs-texteventtarget-iframe');
      const doc = frame.contentDocument;
      const target = doc.querySelector('[contenteditable="true"]') || doc.body;
      frame.contentWindow.focus();
      target.focus();
      const data = new DataTransfer();
      data.setData('text/html', html);
      data.setData('text/plain', text);
      const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data });
      paste.docs_plus_ = true;
      target.dispatchEvent(paste);
      handled = paste.defaultPrevented;
    } catch (e) {
      handled = false;
    }
    document.dispatchEvent(new CustomEvent('citebox-pasted', { detail: JSON.stringify({ handled }) }));
  });
})();
