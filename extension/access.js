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
