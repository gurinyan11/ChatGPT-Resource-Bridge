(() => {
  const get = id => document.getElementById(id);
  const toggle = get('show'), button = get('refresh');
  let tabId, waiting = false, state;
  function draw() {
    const now = Date.now();
    button.disabled = waiting || !!state?.busy || (state?.blocked > now) || !tabId;
    const label = !tabId ? 'ChatGPT のタブで開いてください。' :
      waiting || state?.busy ? '取得中…' : state?.error ? '取得不能　'+state.error :
      state?.snapshot ? Quota.details(state.snapshot,now) : '未取得';
    if (get('result').textContent !== label) get('result').textContent = label;
    const result = !state ? '' : state.attach ?
      'このタブの自動付加　'+(state.outcome || 'ON・送信待ち') : 'このタブの自動付加　OFF';
    if (get('outcome').textContent !== result) get('outcome').textContent = result;
    get('note').textContent = !state ? '導入直後は会話を再読み込みしてください。' :
      state.blocked > now ? '再取得まで '+Math.ceil((state.blocked-now)/1000)+' 秒' :
      toggle.checked && !state.mounted ? '入力欄を検出できません。ここで確認できます。' : '';
  }
  async function read(manual) {
    if (waiting || !tabId) return;
    waiting = true;
    if (manual) draw();
    try {
      state = await browser.tabs.sendMessage(tabId,{type:manual ? 'rb-refresh' : 'rb-read'});
    } catch { tabId = 0; state = null; }
    waiting = false;
    draw();
  }
  async function init() {
    toggle.checked = (await browser.storage.local.get({show:true})).show;
    toggle.disabled = false;
    toggle.onchange = () => browser.storage.local.set({show:toggle.checked});
    const attach = get('attach');
    const permission = {data_collection:['websiteContent']};
    const sync = async () => {
      attach.checked = await browser.runtime.sendMessage({type:'rb-consent'});
      attach.disabled = false;
    };
    attach.onclick = async () => {
      attach.disabled = true;
      get('consent').textContent = '';
      try {
        if (attach.checked) await browser.permissions.request(permission);
        else await browser.permissions.remove(permission);
      } catch (err) {
        get('consent').textContent = 'Firefox 権限エラー '+err.message;
      } finally { await sync(); }
    };
    browser.storage.onChanged.addListener((changes,area) => {
      if (area==='local' && changes.attach) attach.checked = changes.attach.newValue===true;
    });
    sync().catch(() => {get('consent').textContent = '自動付加の設定を取得できません。';});
    button.onclick = () => read(true);
    const [tab] = await browser.tabs.query({active:true,currentWindow:true});
    tabId = tab?.id;
    if (!tabId) return draw();
    await read(false);
    setInterval(() => { if (!document.hidden && !waiting) read(false); },1500);
  }
  init();
})();
