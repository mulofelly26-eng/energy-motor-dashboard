const args = process.argv.slice(2);
const deviceId = args.find(a => !a.startsWith('--')) || 'socket1';
const testMode = args.includes('--test');
const urlArg = args.find(a => a.startsWith('--url='));
const ENDPOINT = urlArg ? urlArg.slice(6) : `http://localhost:${process.env.PORT || 3000}/api/readings`;
const API_KEY = process.env.API_KEY || '';
const INTERVAL_MS = 2000;

const rnd = (a, b) => a + Math.random() * (b - a);
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

// State that makes the fake data look like a real socket
let energyKwh = 0;   // cumulative counter, like the one inside the PZEM
let drift = 0;       // slow random wander of the base load
let kettleUntil = 0; // a "kettle" switches on now and then for 30 seconds

// Build one reading with exactly the JSON fields the real ESP32 will send
function nextReading() {
  drift = Math.max(-30, Math.min(30, drift + rnd(-5, 5)));
  if (Date.now() > kettleUntil && Math.random() < 0.01) kettleUntil = Date.now() + 30000;
  let power = 90 + drift + rnd(-4, 4);
  if (Date.now() < kettleUntil) power += 1500;
  const voltage = rnd(237, 243), pf = rnd(0.9, 0.98);
  energyKwh += power * INTERVAL_MS / 3.6e9; // W x ms -> kWh
  return {
    deviceId,
    voltage: round(voltage, 1),
    amps: round(power / (voltage * pf), 3),
    power: round(power, 1),
    energy: round(energyKwh, 3), // the PZEM counts whole Wh, so this moves in 0.001 kWh steps
    freq: round(rnd(49.9, 50.1), 1),
    pf: round(pf, 2),
  };
}

// POST one reading and return the HTTP status code
async function send(body, key = API_KEY) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(3000),
  });
  return res.status;
}

const explain = e => `Cannot reach ${ENDPOINT} (${e.name}). Is the server running? Start it with: npm start`;

// Test mode: the server must accept good data and reject bad data
async function runTests() {
  const good = nextReading();
  const tests = [
    ['valid reading', () => send(good), 201],
    ['wrong API key', () => send(good, 'wrong-key'), 401],
    ['missing fields', () => send({ deviceId }), 400],
    ['text instead of a number', () => send({ ...good, power: 'abc' }), 400],
  ];
  let failed = 0;
  for (const [name, run, expected] of tests) {
    if (name === 'wrong API key' && !API_KEY) {
      console.log('SKIP  wrong API key (API_KEY is empty in .env, so the server does not check keys)');
      continue;
    }
    try {
      const status = await run();
      if (status !== expected) failed++;
      console.log(`${status === expected ? 'PASS' : 'FAIL'}  ${name}: expected ${expected}, got ${status}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${name}: ${explain(e)}`);
    }
  }
  console.log(failed ? `${failed} test(s) failed` : 'All tests passed');
  process.exit(failed ? 1 : 0);
}

// Normal mode: send one reading and print what happened
async function tick() {
  const r = nextReading();
  try {
    const status = await send(r);
    console.log(`${new Date().toLocaleTimeString()}  ${deviceId} -> ${status}  ${r.power} W  ${r.voltage} V  ${r.energy} kWh`);
    if (status === 401) console.log('  Wrong API key: API_KEY in .env must match the server.');
  } catch (e) {
    console.log(explain(e));
  }
}

if (testMode) {
  runTests();
} else {
  console.log(`Sending readings as "${deviceId}" to ${ENDPOINT} every 2 seconds. Press Ctrl+C to stop.`);
  tick();
  setInterval(tick, INTERVAL_MS);
}