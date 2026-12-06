(() => {
  'use strict';
  const quantity = new Intl.NumberFormat('en-US');
  const estimate = new Intl.NumberFormat('en-US', { maximumFractionDigits:2 });
  const when = new Intl.DateTimeFormat('en-US', {
    timeZone:'America/Los_Angeles', month:'short', day:'numeric', hour:'numeric', minute:'2-digit',
  });

  function totals(usage) {
    return usage.rows.reduce((result, row) => ({
      credits: result.credits + row.creditCents,
      runs: result.runs + row.runCount,
    }), { credits:0, runs:0 });
  }

  function period(usage) {
    const cycle = when.formatRange(new Date(usage.startsAt), new Date(usage.endsAt)) + ' PT';
    return (usage.endsAt <= Date.now() ? 'Last recorded cycle · ' : 'Weekly cycle · ') + cycle +
      ' · synced ' + when.format(usage.checkedAt) + ' PT';
  }

  window.JobsUsage = {
    totals, period, runs: value => quantity.format(value),
    credits: cents => estimate.format(cents / 100),
  };
})();
