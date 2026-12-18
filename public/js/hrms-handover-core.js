/* Read-only deployment-stage recruitment summaries. Never infer employment or headcount. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SafwatHandoverCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function summarize(cases, core) {
    const groups = new Map();
    for (const row of Array.isArray(cases) ? cases : []) {
      if (!row || core.state(row.stage) !== 'deployed') continue;
      const client = String(row.client || '').trim() || '(Unassigned)';
      let group = groups.get(client);
      if (!group) groups.set(client, group = { client, cases: 0, arrivalRecorded: 0, workStartRecorded: 0 });
      group.cases++;
      if (core.isoDate(row.dateArrivalKsa)) group.arrivalRecorded++;
      if (core.isoDate(row.dateWorkStarted)) group.workStartRecorded++;
    }
    const rows = [...groups.values()];
    const totals = { cases: 0, clients: rows.filter(r => r.client !== '(Unassigned)').length, arrivalMissing: 0, workStartMissing: 0 };
    for (const row of rows) {
      totals.cases += row.cases;
      totals.arrivalMissing += row.cases - row.arrivalRecorded;
      totals.workStartMissing += row.cases - row.workStartRecorded;
    }
    return { rows, totals };
  }
  function selectRows(model, { query = '', sort = 'cases', missingOnly = false } = {}) {
    const term = String(query).trim().toLowerCase();
    return model.rows.filter(row => row.client.toLowerCase().includes(term) &&
      (!missingOnly || row.arrivalRecorded < row.cases || row.workStartRecorded < row.cases))
      .sort((a, b) => (sort === 'client' ? 0 : sort === 'missing' ?
        (b.cases * 2 - b.arrivalRecorded - b.workStartRecorded) - (a.cases * 2 - a.arrivalRecorded - a.workStartRecorded) :
        b.cases - a.cases) || a.client.localeCompare(b.client));
  }
  return { summarize, selectRows };
});
