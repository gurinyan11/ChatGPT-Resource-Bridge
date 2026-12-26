(() => {
  'use strict';
  // Firefox replaces the extension context on update, but an injected
  // closed-shadow host can outlive it in every already-open chat tab.
  if (globalThis.__fxgptResourceBridgeStarted) return;
  globalThis.__fxgptResourceBridgeStarted = true;
  const barId = 'fxgpt-resource-bridge';
  let show = false, attach = false, pending = null, snapshot = null, error = '', next = 0, blocked = 0;
  let strategyPath = '', strategyBlock = '';
  let host, button, lastEditor, mountTimer, resetTimer;
  function removeObsoleteBars() {
    // Even duplicate ids must all be found. The bar has no light DOM.
    for (const bar of document.querySelectorAll('div#'+barId+':empty')) {
      if (bar !== host) bar.remove();
    }
  }
  removeObsoleteBars();
  const now = () => Date.now();
  let outcome = '';
  function status() {
    const current = Quota.valid(snapshot,now()) ? snapshot : null;
    return {snapshot:current, error, attach, outcome, busy:!!pending, mounted:!!host?.isConnected, blocked};
  }
  function paint() {
    if (!button) return;
    const state = status();
    const label = state.busy ? '取得中…' : state.snapshot ? Quota.summary(state.snapshot,now()) :
      '取得不能'+(error ? '　'+error : '');
    const text = (attach ? '付加ON　' : '')+label+'　↻';
    if (button.textContent !== text) button.textContent = text;
    button.disabled = state.busy || now() < blocked;
    if (button.getAttribute('aria-label') !== text) button.setAttribute('aria-label',text);
  }
  function refresh(manual = false) {
    if (pending) return pending;
    if (now() < blocked || (!manual && (!(show || attach) || document.hidden))) return Promise.resolve();
    clearTimeout(resetTimer);
    snapshot = null;
    error = '';
    pending = readQuota().then(result => {
      snapshot = result.snapshot || null;
      error = result.error || '';
      const t = now();
      blocked = t + (result.backoff || 0);
      next = Math.max(blocked,t+60000);
      if (snapshot) {
        const resets = [snapshot.base,...snapshot.extra].flatMap(g => g.rows.map(r => r?.reset)).filter(Boolean);
        if (resets.length) {
          const due = Math.min(...resets);
          next = Math.min(next,due);
          resetTimer = setTimeout(() => {
            snapshot = null;
            next = 0;
            paint();
            refresh();
          },Math.max(0,due-t));
        }
      }
    }).catch(() => {error = '処理失敗'; next = now()+60000;}).finally(() => {
      pending = null;
      paint();
    });
    paint();
    return pending;
  }
  function mount() {
    if (!show || document.hidden) return;
    removeObsoleteBars();
    const editor = document.querySelector('#prompt-textarea') ||
      document.querySelector('form [contenteditable="true"][role="textbox"],form textarea[name="prompt-textarea"]');
    const form = editor?.closest('form');
    let anchor = form || editor?.closest('[data-testid="composer"]');
    // Do not squeeze the composer if its immediate container lays out items horizontally.
    for (let level=0; level<3 && anchor?.parentElement; level++) {
      const parent = anchor.parentElement;
      if (parent === document.body || parent.matches('main,form,[role="main"]')) break;
      const style = getComputedStyle(parent);
      if (!style.display.includes('flex') || !style.flexDirection.startsWith('row')) break;
      anchor = parent;
    }
    lastEditor = editor;
    if (!anchor?.parentElement || anchor.parentElement.isContentEditable) {
      host?.remove();
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = barId;
      host.dataset.rbVersion = browser.runtime.getManifest().version;
      const shadow = host.attachShadow({mode:'closed'});
      const style = document.createElement('style');
      style.textContent = `
        :host{all:initial;display:block;width:100%;min-width:0;flex:0 0 auto;grid-column:1/-1;text-align:center;pointer-events:none}
        button{box-sizing:border-box;pointer-events:auto;max-width:100%;background:#15282c;color:#a1efdc;
          border:1px solid #36534f;border-radius:16px;padding:5px 12px;min-height:32px;margin:3px 0;
          font:600 12px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums;cursor:pointer;touch-action:manipulation}
        button:active{background:#234644}
        button:disabled{cursor:default;color:#c6d1ce}
        button:focus-visible{outline:2px solid #61d6bb}`;
      button = document.createElement('button');
      button.type = 'button';
      button.addEventListener('click', e => {
        e.stopPropagation();
        if (e.isTrusted) refresh(true);
      });
      shadow.append(style,button);
    }
    if (host.nextElementSibling !== anchor) anchor.before(host);
    paint();
  }
  function tick() {
    if (document.hidden || !(show || attach)) return;
    if (show && (!host?.isConnected || !lastEditor?.isConnected)) mount();
    if (now() >= next || (snapshot && !Quota.valid(snapshot,now()))) refresh();
    paint();
  }
  const observer = new MutationObserver(() => {
    if (!document.hidden && !mountTimer && (!host?.isConnected || !lastEditor?.isConnected)) {
      mountTimer = setTimeout(() => { mountTimer = 0; mount(); },300);
    }
  });
  function configure(enabled) {
    show = enabled;
    observer.disconnect();
    clearTimeout(mountTimer);
    mountTimer = 0;
    if (!show) {
      host?.remove();
      removeObsoleteBars();
      tick();
      return;
    }
    observer.observe(document.documentElement,{subtree:true,childList:true});
    mount();
    tick();
  }
  browser.runtime.onMessage.addListener(message => {
    if (message?.type === 'rb-mode-strategy-v1') {
      if (message.path !== location.pathname || typeof message.block !== 'string' || message.block.length > 12500)
        return Promise.resolve({state:'stale'});
      strategyPath = message.path;
      strategyBlock = message.block;
      return Promise.resolve({state:'ok',attach});
    }
    if (message?.type === 'rb-mode-quota-v1') {
      if (document.hidden) return Promise.resolve({state:'hidden'});
      // Share the existing reader, in-flight request and retry limits.
      if (!pending && now() >= next) refresh(true);
      const s = status();
      if (s.busy || !s.snapshot) return Promise.resolve({state:s.busy?'busy':'unknown'});
      const [h,w] = s.snapshot.base.rows;
      if (!h || !w) return Promise.resolve({state:'partial'});
      const expiry = Math.min(s.snapshot.at+90000, ...[s.snapshot.base,...s.snapshot.extra]
        .flatMap(g=>g.rows.map(r=>r?.reset || Infinity)));
      return Promise.resolve({state:'ok',h:h.left,w:w.left,at:s.snapshot.at,expiry});
    }
    if (message?.type === 'rb-read') return Promise.resolve(status());
    if (message?.type === 'rb-refresh') return refresh(true).then(status);
    return undefined;
  });
  browser.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local') return;
    if (changes.attach) applyConsent(changes.attach.newValue === true);
    if (changes.show) configure(changes.show.newValue !== false);
  });
  const updateFeedback = installFeedback(() => {
    const quotaLine=Quota.feedback(status().snapshot,now());
    const block=strategyPath===location.pathname?strategyBlock:'';
    return block?quotaLine+'\n\n'+block:quotaLine;
  }, result => {
    const t = new Date();
    outcome = [t.getHours(),t.getMinutes(),t.getSeconds()].map(n => String(n).padStart(2,'0')).join(':')+'　'+result;
  });
  function applyConsent(value) {
    if (attach === value) return;
    attach = value;
    updateFeedback(attach);
    outcome = "";
    tick();
    paint();
  }
  browser.runtime.sendMessage({type:'rb-consent'}).then(applyConsent).catch(() => applyConsent(false));
  browser.storage.local.get({show:true}).then(s => configure(s.show));
  document.addEventListener('visibilitychange',tick);
  window.addEventListener('pageshow',() => { removeObsoleteBars(); tick(); });
  setInterval(tick,5000);
})();
