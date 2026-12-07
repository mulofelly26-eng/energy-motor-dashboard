// SQLite storage using Node's built-in node:sqlite (no native install needed).
const { DatabaseSync } = require('node:sqlite');
const conn = new DatabaseSync('data.db');
conn.exec(`CREATE TABLE IF NOT EXISTS readings (
  id INTEGER PRIMARY KEY, device_id TEXT NOT NULL, ts INTEGER NOT NULL,
  voltage REAL, amps REAL, power REAL, energy REAL, freq REAL, pf REAL,
  delta_kwh REAL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS idx_dev_ts ON readings(device_id, ts);`);

const ins = conn.prepare('INSERT INTO readings (device_id,ts,voltage,amps,power,energy,freq,pf,delta_kwh) VALUES (?,?,?,?,?,?,?,?,?)');
const cols = 'device_id AS deviceId, ts, voltage, amps, power, energy, freq, pf';
const lastQ = conn.prepare(`SELECT ${cols} FROM readings WHERE device_id=? ORDER BY ts DESC LIMIT 1`);
const todayQ = conn.prepare('SELECT SUM(delta_kwh) AS kwh FROM readings WHERE device_id=? AND ts>=?');
const histQ = conn.prepare('SELECT ts, power FROM readings WHERE device_id=? ORDER BY ts DESC LIMIT ?');
const dailyQ = conn.prepare(`SELECT strftime('%Y-%m-%d', ts/1000, 'unixepoch', 'localtime') AS day, SUM(delta_kwh) AS kwh
  FROM readings WHERE device_id=? AND ts>=? GROUP BY day ORDER BY day`);

const prevEnergy = new Map(); // last cumulative kWh per device, to compute the consumption between readings

function save(r) {
  if (!prevEnergy.has(r.deviceId)) prevEnergy.set(r.deviceId, lastEnergy(r.deviceId));
  const prev = prevEnergy.get(r.deviceId);
  // If the meter's counter was reset (energy < prev), count 0 instead of a negative value.
  const deltaKwh = prev > 0 && r.energy >= prev ? r.energy - prev : 0;
  prevEnergy.set(r.deviceId, r.energy);
  ins.run(r.deviceId, r.ts, r.voltage, r.amps, r.power, r.energy, r.freq ?? null, r.pf ?? null, deltaKwh);
  return { ...r, deltaKwh };
}
function lastEnergy(id) { return lastQ.get(id)?.energy || 0; }
function count() { return conn.prepare('SELECT COUNT(*) AS n FROM readings').get().n; }
function tx(fn) { conn.exec('BEGIN'); try { fn(); conn.exec('COMMIT'); } catch (e) { conn.exec('ROLLBACK'); throw e; } }
function startOfDay(offset = 0) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return +d; }

function devices() {
  return conn.prepare('SELECT DISTINCT device_id AS id FROM readings').all().map(({ id }) => ({
    id, latest: lastQ.get(id), todayKwh: todayQ.get(id, startOfDay()).kwh || 0 }));
}
function history(id, limit) { return histQ.all(id, limit).reverse(); }
function daily(id) { return dailyQ.all(id, startOfDay(-6)); }

module.exports = { save, lastEnergy, count, tx, devices, history, daily };
