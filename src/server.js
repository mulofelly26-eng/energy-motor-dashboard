const express = require('express');
const db = require('./db');
const sim = require('./simulator');

const C = {
  port: +process.env.PORT || 3000,
  simulator: process.env.SIMULATOR !== 'false',
  key: process.env.API_KEY || '',
  tariff: +process.env.TARIFF || 0,
  currency: process.env.CURRENCY || '',
};
// Friendly names for the dashboard. Add your real device IDs here when the hardware is ready.
const NAMES = Object.fromEntries(sim.devices.map(d => [d.id, d.name]));

const app = express();
app.use(express.json());
app.use(express.static('public'));
app.use('/vendor', express.static('node_modules/chart.js/dist'));

const clients = new Set();
// The single entry point for readings: the simulator and the ESP32s both end up here.
function handle(r) {
  const row = db.save(r);
  const msg = `data: ${JSON.stringify(row)}\n\n`;
  clients.forEach(c => c.write(msg));
}

const num = v => typeof v === 'number' && isFinite(v);
app.post('/api/readings', (req, res) => {
  if (C.key && req.get('x-api-key') !== C.key) return res.status(401).json({ error: 'bad api key' });
  const r = req.body || {};
  if (!r.deviceId || !['voltage', 'amps', 'power', 'energy'].every(k => num(r[k])))
    return res.status(400).json({ error: 'need deviceId, voltage, amps, power, energy (numbers)' });
  handle({ deviceId: String(r.deviceId), ts: Date.now(), voltage: r.voltage, amps: r.amps, power: r.power,
           energy: r.energy, freq: num(r.freq) ? r.freq : null, pf: num(r.pf) ? r.pf : null });
  res.sendStatus(201);
});

app.get('/api/devices', (req, res) => res.json({ tariff: C.tariff, currency: C.currency,
  devices: db.devices().map(d => ({ ...d, name: NAMES[d.id] || d.id })) }));
app.get('/api/history', (req, res) => res.json(db.history(req.query.deviceId, Math.min(+req.query.limit || 100, 1000))));
app.get('/api/daily', (req, res) => res.json(db.daily(req.query.deviceId)));
app.get('/api/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  clients.add(res);
  req.on('close', () => clients.delete(res));
});

app.listen(C.port, '0.0.0.0', () => {
  console.log(`Dashboard: http://localhost:${C.port}  (${C.simulator ? 'fake data' : 'waiting for ESP32 readings'})`);
  if (C.simulator) sim.start(handle);
});
