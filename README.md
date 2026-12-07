# Energy monitor: backend and dashboard
<img width="1280" height="655" alt="Screenshot 2026-12-07 142615" src="https://github.com/user-attachments/assets/95171ff5-59df-4d11-9bab-268e8322f778" />

Node.js + Express + SQLite (built in), with a Chart.js dashboard. Needs Node 22.13 or newer.

## Run it (fake data)
    npm install
    npm start
Open http://localhost:3000. The first run fills 7 days of fake history, then adds a new fake reading every 3 seconds.

## Structure
    src/server.js      API routes, live stream (SSE), single entry point handle()
    src/db.js          SQLite schema and queries
    src/simulator.js   fake devices (socket1, socket2) shaped like PZEM-004T data
    public/            dashboard (index.html, style.css, app.js)
    .env               SIMULATOR, PORT, API_KEY, TARIFF, CURRENCY

## What the ESP32 must send
POST http://<your-PC-IP>:3000/api/readings   with header  x-api-key: <API_KEY>   and JSON:

    { "deviceId": "socket1", "voltage": 239.8, "amps": 1.21, "power": 275.4,
      "energy": 12.345, "freq": 50.0, "pf": 0.95 }

Units: volts, amps, watts, energy in cumulative kWh (the PZEM counter), hertz. freq and pf are optional.
The server adds the timestamp itself, so the ESP32 needs no clock.

## Switching to real hardware
1. Set SIMULATOR=false in .env.
2. Delete data.db (and data.db-wal / data.db-shm if present) to remove the fake history.
3. Use the same deviceId values as in NAMES in src/server.js, or add your new IDs there.
4. Put the PC and the ESP32s on the same 2.4 GHz Wi-Fi and allow Node.js through the Windows firewall (private network).
5. Test the endpoint before the hardware exists:
    curl -X POST http://localhost:3000/api/readings -H "Content-Type: application/json" -H "x-api-key: change-me" -d "{\"deviceId\":\"socket1\",\"voltage\":240,\"amps\":1,\"power\":230,\"energy\":1.5}"
