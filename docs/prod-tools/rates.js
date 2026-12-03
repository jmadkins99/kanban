// Read-only: prod Firestore counts per period (P, default 300s; P=60s per minute), last N hours, Denver time.
// node rates.js [document/write_count|document/read_count] [hours]
const tok = require(process.env.USERPROFILE + '/.config/configstore/firebase-tools.json').tokens.access_token;
const hours = +process.argv[3] || 8, metric = process.argv[2] || 'document/write_count';
const end = new Date(), start = new Date(end - hours * 3600e3);
const q = new URLSearchParams({ filter: `metric.type="firestore.googleapis.com/${metric}"`, 'interval.startTime': start.toISOString(), 'interval.endTime': end.toISOString(),
  'aggregation.alignmentPeriod': process.env.P || '300s', 'aggregation.perSeriesAligner': 'ALIGN_SUM', 'aggregation.crossSeriesReducer': 'REDUCE_SUM' });
fetch('https://monitoring.googleapis.com/v3/projects/jmadkins-kanban/timeSeries?' + q, { headers: { Authorization: 'Bearer ' + tok } })
  .then(r => r.json()).then(j => { if (!j.timeSeries) return console.log(JSON.stringify(j).slice(0, 500));
    j.timeSeries[0].points.reverse().forEach(p => { const n = +p.value.int64Value; if (n) console.log(new Date(p.interval.endTime).toLocaleString('en-US', { timeZone: 'America/Denver' }), n); }); });
