// All times in the UI model are milliseconds. Keep only numbers and fixed labels.
const Quota = (() => {
  const durations = [18000, 604800];
  const labels = ['5時間', '週間'];
  const lifetime = 90000;
  function windows(group, now) {
    const candidates = [group?.primary_window, group?.secondary_window].filter(Boolean);
    const rows = durations.map(seconds => {
      const matches = candidates.filter(w => w.limit_window_seconds === seconds);
      if (matches.length !== 1) return null;
      const {used_percent: used, reset_at: epoch, reset_after_seconds: delay} = matches[0];
      if (!Number.isFinite(used) || used < 0 || used > 100) return null;
      let reset = null;
      if (epoch != null) {
        if (!Number.isSafeInteger(epoch) || epoch <= 0) return null;
        reset = epoch < 1e11 ? epoch * 1000 : epoch;
      } else if (delay != null) {
        if (!Number.isFinite(delay) || delay <= 0) return null;
        reset = now + delay * 1000;
      }
      if (reset !== null && (reset <= now || reset > now + (seconds + 300) * 1000)) return null;
      return {left: Math.round((100 - used) * 100) / 100, reset};
    });
    const widths = candidates.map(w => w.limit_window_seconds)
      .filter(x => Number.isSafeInteger(x) && x > 0 && x <= 31622400);
    return {rows, widths};
  }
  function parse(data, now) {
    const base = windows(data?.rate_limit, now);
    const extra = Array.isArray(data?.additional_rate_limits)
      ? data.additional_rate_limits.slice(0, 20).map(item => windows(item?.rate_limit ?? item, now)) : [];
    const plan = ['plus','pro','free','team','business','edu','enterprise'].includes(data?.plan_type)
      ? data.plan_type : '不明';
    return {at:now, plan, base, extra};
  }
  function valid(snapshot, now) {
    return snapshot && now >= snapshot.at && now < snapshot.at + lifetime &&
      [snapshot.base, ...snapshot.extra].every(g => g.rows.every(r => !r?.reset || now < r.reset));
  }
  const two = n => String(n).padStart(2,'0');
  function clock(ms, withDate = true) {
    const d = new Date(ms);
    return (withDate ? (d.getMonth()+1)+'/'+d.getDate()+' ' : '') + two(d.getHours())+':'+two(d.getMinutes());
  }
  function countdown(reset, now) {
    if (!reset) return '時刻不明';
    const mins = Math.max(0, Math.ceil((reset-now)/60000));
    const days = Math.floor(mins/1440), hours = Math.floor(mins/60)%24;
    return 'あと'+(days ? days+'日' : '')+(hours ? hours+'時間' : '')+(mins%60 || !hours && !days ? mins%60+'分' : '');
  }
  function summary(snapshot, now) {
    if (!valid(snapshot,now)) return '取得不能';
    const [h,w] = snapshot.base.rows;
    return '5h '+(h ? '残'+h.left+'%  '+countdown(h.reset,now) : '取得不能')+'　週 '+(w ? '残'+w.left+'%' : '取得不能');
  }
  function details(snapshot, now) {
    if (!valid(snapshot,now)) return '取得不能';
    const lines = ['取得 '+clock(snapshot.at,false)+'  ·  '+snapshot.plan+'  ·  端末時刻'];
    [snapshot.base, ...snapshot.extra].forEach(({rows,widths},i) => {
      lines.push('', (i ? '追加枠 '+i : '基本枠')+'  /  '+(widths.join('・') || '不明')+' 秒');
      rows.forEach((row,j) => {
        lines.push(labels[j]+'　'+(row ? '残'+row.left+'%' : '取得不能'));
        if (row) lines.push(row.reset ? 'リセット '+clock(row.reset)+'  '+countdown(row.reset,now) : 'リセット時刻不明');
      });
    });
    return lines.join('\n');
  }
  function feedback(snapshot, now) {
    const rows = valid(snapshot,now) ? snapshot.base.rows : [];
    if (!rows.some(Boolean)) return '[Resource Bridge: 残量取得不能]';
    const fields = labels.map((label,i) => {
      const r = rows[i];
      return label+'枠'+(r ? '残'+r.left+'%'+(r.reset ? '（'+clock(r.reset)+' リセット）' : '') : '取得不能');
    });
    return '[Resource Bridge: '+fields.join(' / ')+']';
  }
  return {parse, valid, summary, details, feedback};
})();
