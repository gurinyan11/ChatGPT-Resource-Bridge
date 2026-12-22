// Executed only in Firefox's isolated content script. Never pass session material to the DOM.
const readQuota = async () => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  let stage = '認証', issue = '', backoff = 0;
  async function get(path, headers = {}) {
    const response = await fetch('https://chatgpt.com'+path, {
      method:'GET', credentials:'same-origin', cache:'no-store', redirect:'error',
      referrerPolicy:'no-referrer', signal:controller.signal, headers:{Accept:'application/json', ...headers}
    });
    if (!response.ok) {
      issue = 'HTTP '+response.status;
      if (response.status === 429) {
        const retry = response.headers.get('Retry-After');
        const seconds = Number(retry) || (Date.parse(retry) - Date.now()) / 1000;
        backoff = Math.max(300, seconds || 0) * 1000;
      } else if ([401,403].includes(response.status)) backoff = 120000;
      throw new Error();
    }
    issue = '応答形式';
    const json = await response.json();
    issue = '';
    return json;
  }
  try {
    const session = await get('/api/auth/session');
    const token = session?.accessToken, account = session?.account?.id;
    if (typeof token !== 'string' || !token.trim()) return {error:'認証・ログイン要確認', backoff:120000};
    const headers = {Authorization:'Bearer '+token};
    if (account != null) {
      if (typeof account !== 'string' || !/^[a-z0-9._:-]{1,200}$/i.test(account)) return {error:'アカウント形式'};
      headers['ChatGPT-Account-Id'] = account;
    }
    stage = '利用枠';
    const data = await get('/backend-api/wham/usage', headers);
    if (account && data?.account_id && data.account_id !== account) return {error:'アカウント不一致'};
    if (!data?.rate_limit && !Array.isArray(data?.additional_rate_limits)) return {error:'利用枠・構造不明'};
    return {snapshot:Quota.parse(data, Date.now())};
  } catch {
    return {error:stage+'・'+(controller.signal.aborted ? '時間切れ' : issue || '通信失敗'), backoff};
  } finally {
    clearTimeout(timeout);
  }
};
