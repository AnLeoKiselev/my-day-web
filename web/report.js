(function (root) {
  'use strict';
  const DAY = 86400000;
  const shift = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
  // Calendar periods up to today: the day, the week from Monday, the month from the 1st.
  function periodDays(today, period) {
    const weekday = (new Date(today).getUTCDay() + 6) % 7;
    const length = period === 'month' ? Number(today.slice(8)) : period === 'week' ? weekday + 1 : 1;
    return Array.from({ length }, (_, i) => shift(today, i - length + 1));
  }
  // Adds only known values and says for how many days they were known. Nothing known is null, not zero.
  function sumKnown(days, valueOf) {
    const values = days.map(valueOf).filter(v => typeof v === 'number' && Number.isFinite(v));
    return { total: values.length ? values.reduce((a, b) => a + Math.round(b * 100), 0) / 100 : null,
      known: values.length, days: days.length };
  }
  function summarize(data, period) {
    const days = periodDays(data.date, period);
    const byDate = new Map(data.snapshots.map(s => [s.date, s]));
    return {
      days,
      // Snapshots are states: the latest one is the current total, they are never added up.
      latest: data.snapshots.length ? data.snapshots[data.snapshots.length - 1] : null,
      series: key => days.map(d => byDate.get(d)?.values[key] ?? null),
      newTasks: sumKnown(days, d => byDate.get(d)?.newTasks),
      newHandoffs: sumKnown(days, d => byDate.get(d)?.newHandoffs),
      spending: sumKnown(days, d => data.spending?.[d])
    };
  }
  // A private service opens only after someone has marked its owner-auth address as verified.
  function serviceUrl(service) {
    if (!service || service.verified !== true) return '';
    try {
      const url = new URL(service.url);
      const clean = url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
      return clean ? url.href : '';
    } catch (e) { return ''; }
  }
  const api = { periodDays, sumKnown, summarize, serviceUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MyDayReport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
