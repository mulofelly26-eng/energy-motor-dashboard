const $ = id => document.getElementById(id);
const fmt = (n, d = 1) => (n == null ? '-' : n.toFixed(d));
const time = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
let meta = { tariff: 0, currency: '' }, devices = [], current = null;

const lineChart = new Chart($('power-chart'), { type: 'line',
  data: { labels: [], datasets: [{ data: [], borderColor: '#0b6bcb', borderWidth: 2, pointRadius: 0, tension: 0.3 }] },
  options: { maintainAspectRatio: false, animation: false, plugins: { legend: { display: false } },
    scales: { x: { ticks: { maxTicksLimit: 6 } }, y: { beginAtZero: true, title: { display: true, text: 'Watts' } } } } });
const barChart = new Chart($('daily-chart'), { type: 'bar',
  data: { labels: [], datasets: [{ data: [], backgroundColor: '#c77700' }] },
  options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
    scales: { y: { beginAtZero: true, title: { display: true, text: 'kWh' } } } } });

function renderNumbers() {
  const d = devices.find(x => x.id === current), l = d && d.latest;
  $('watts').textContent = l ? Math.round(l.power) : '-';
  $('voltage').textContent = l ? fmt(l.voltage) + ' V' : '-';
  $('amps').textContent = l ? fmt(l.amps, 2) + ' A' : '-';
  $('freq').textContent = l && l.freq ? fmt(l.freq) + ' Hz' : '-';
  $('pf').textContent = l && l.pf ? fmt(l.pf, 2) : '-';
  $('kwh').textContent = d ? fmt(d.todayKwh, 2) + ' kWh' : '-';
  $('cost').textContent = d ? `${meta.currency} ${Math.round(d.todayKwh * meta.tariff).toLocaleString()}` : '-';
}
function renderTabs() {
  $('tabs').replaceChildren(...devices.map(d => {
    const b = document.createElement('button');
    b.textContent = d.name; b.setAttribute('aria-pressed', d.id === current);
    b.onclick = () => { current = d.id; renderTabs(); renderNumbers(); loadCharts(); };
    return b;
  }));
}
async function loadCharts() {
  if (!current) return;
  const [hist, daily] = await Promise.all([
    fetch(`/api/history?deviceId=${current}&limit=100`).then(r => r.json()),
    fetch(`/api/daily?deviceId=${current}`).then(r => r.json())]);
  lineChart.data.labels = hist.map(p => time(p.ts)); lineChart.data.datasets[0].data = hist.map(p => p.power); lineChart.update();
  barChart.data.labels = daily.map(p => p.day.slice(5)); barChart.data.datasets[0].data = daily.map(p => +p.kwh.toFixed(3)); barChart.update();
}
async function loadDevices() {
  const data = await fetch('/api/devices').then(r => r.json());
  meta = data; devices = data.devices;
  if (!current && devices.length) { current = devices[0].id; loadCharts(); }
  renderTabs(); renderNumbers();
}

new EventSource('/api/stream').onmessage = e => {
  const r = JSON.parse(e.data), d = devices.find(x => x.id === r.deviceId);
  if (!d) return loadDevices();
  d.latest = r; d.todayKwh += r.deltaKwh;
  if (r.deviceId !== current) return;
  renderNumbers();
  const c = lineChart.data;
  c.labels.push(time(r.ts)); c.datasets[0].data.push(r.power);
  if (c.labels.length > 100) { c.labels.shift(); c.datasets[0].data.shift(); }
  lineChart.update();
};
loadDevices();
setInterval(() => { loadDevices(); loadCharts(); }, 60000); // re-sync totals and the daily chart each minute
