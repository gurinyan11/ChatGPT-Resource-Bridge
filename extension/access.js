// Keep content scripts in sync with Firefox, including when a permission
// prompt dismisses the action popup on mobile. Never persist usage or drafts.
const syncConsent = async () => {
  const permissions = await browser.permissions.getAll();
  const attach = permissions.data_collection?.includes('websiteContent') === true;
  await browser.storage.local.set({attach});
  return attach;
};
browser.permissions.onAdded.addListener(syncConsent);
browser.permissions.onRemoved.addListener(syncConsent);
browser.runtime.onMessage.addListener(msg => {
  if (msg?.type === 'rb-consent') return syncConsent();
});

// Only the companion's content script, in its own top-level chat tab.
browser.runtime.onMessageExternal.addListener((message,sender) => {
  if (sender.id !== 'chatgpt-mode-control@gurinyan11' || !Number.isInteger(sender.tab?.id) ||
      sender.frameId !== 0 || !sender.url?.startsWith('https://chatgpt.com/')) return;
  if (message?.type === 'mode-quota-v1') {
    return browser.tabs.sendMessage(sender.tab.id,{type:'rb-mode-quota-v1'},{frameId:0})
      .catch(() => ({state:'offline'}));
  }
  if (message?.type === 'mode-strategy-v1') {
    let url;
    try { url = new URL(sender.url); } catch { return {state:'invalid'}; }
    if (typeof message.path !== 'string' || message.path !== url.pathname ||
        typeof message.name !== 'string' || message.name.length > 80 ||
        typeof message.block !== 'string' || message.block.length > 12500) return {state:'invalid'};
    return browser.tabs.sendMessage(sender.tab.id,{
      type:'rb-mode-strategy-v1',path:message.path,name:message.name,block:message.block
    },{frameId:0}).catch(() => ({state:'offline'}));
  }
  return undefined;
});
