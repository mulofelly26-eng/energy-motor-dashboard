// Fake data generator. It produces the same fields the PZEM-004T gives you,
// and hands them to the same code path that real ESP32 readings use.
const db = require('./db');

const devices = [
  { id: 'socket1', name: 'Living room', base: 70, peak: 350 },
  { id: 'socket2', name: 'Study desk', base: 25, peak: 180 },
];
const energy = {}; // cumulative kWh per device, like the PZEM counter
const rnd = (a, b) => a + Math.random() * (b - a);

function make(d, t) {
  const date = new Date(t), h = date.getHours() + date.getMinutes() / 60;
  const load = Math.exp(-((h - 20) ** 2) / 8) + 0.5 * Math.exp(-((h - 13) ** 2) / 18); // evening and midday use
  let power = d.base + d.peak * load * rnd(0.7, 1.3);
  if (Math.random() < 0.002) power += 1500; // occasional kettle-like spike
  const voltage = rnd(237, 243), pf = rnd(0.9, 0.98);
  return { deviceId: d.id, ts: t, voltage, amps: power / (voltage * pf), power, freq: rnd(49.9, 50.1), pf };
}
const addEnergy = (d, r, ms) => { energy[d.id] += r.power * ms / 3.6e9; r.energy = energy[d.id]; return r; };

function start(onReading) {
  devices.forEach(d => { energy[d.id] = db.lastEnergy(d.id); });
  if (db.count() === 0) { // first run: fill 7 days of history so the charts are not empty
    const step = 5 * 60e3, now = Date.now();
    db.tx(() => { for (let t = now - 7 * 864e5; t < now; t += step) devices.forEach(d => db.save(addEnergy(d, make(d, t), step))); });
  }
  setInterval(() => devices.forEach(d => onReading(addEnergy(d, make(d, Date.now()), 3000))), 3000);
}
module.exports = { devices, start };
