#!/usr/bin/env node
// Tessarch LAN hub. Serves the game and relays messages over your WiFi. Needs Node.js only.
//   node tessarch-lan.js [port]
// Then open the printed address on every phone connected to the same WiFi.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const PORT = +process.argv[2] || 8787;
// Looks next to this file first (a downloaded release), then in the build folder (a source checkout)
const GAME = ['index.html', 'tessarch.html', '../dist/index.html'].map(f => path.join(__dirname, f)).find(f => fs.existsSync(f));
if (!GAME) { console.error('Put index.html next to this file, or run "npm run build" first.'); process.exit(1); }

const rooms = new Map(); // code -> { host, peers: Map(id -> socket) }

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/tessarch-lan.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ hub: true, rooms: [...rooms.keys()] }));
  }
  if (url === '/' || url === '/index.html' || url === '/tessarch.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    return fs.createReadStream(GAME).pipe(res);
  }
  res.writeHead(404); res.end('Not found');
});

function sendFrame(sock, text) {
  if (sock.destroyed) return;
  const data = Buffer.from(text);
  let head;
  if (data.length < 126) head = Buffer.from([0x81, data.length]);
  else if (data.length < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(data.length, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
  sock.write(Buffer.concat([head, data]));
}

server.on('upgrade', (req, sock) => {
  if (req.url.split('?')[0] !== '/tessarch-hub') return sock.destroy();
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const id = crypto.randomBytes(4).toString('hex');
  let buf = Buffer.alloc(0), room = null, code = null, parts = [];

  const leave = () => {
    if (!room) return;
    room.peers.delete(id);
    if (room.host === id) { for (const s of room.peers.values()) sendFrame(s, JSON.stringify({ gone: id })); rooms.delete(code); }
    else if (room.peers.has(room.host)) sendFrame(room.peers.get(room.host), JSON.stringify({ gone: id }));
    room = null;
  };
  const onText = text => {
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (m.join) {
      code = String(m.join).toUpperCase().slice(0, 12);
      if (m.role === 'host') {
        if (rooms.has(code)) return sendFrame(sock, JSON.stringify({ error: 'That room code is in use.' }));
        room = { host: id, peers: new Map([[id, sock]]) };
        rooms.set(code, room);
        sendFrame(sock, JSON.stringify({ joined: id }));
      } else {
        room = rooms.get(code);
        if (!room) return sendFrame(sock, JSON.stringify({ error: 'No game has that room code.' }));
        room.peers.set(id, sock);
        sendFrame(sock, JSON.stringify({ joined: id, host: room.host }));
        sendFrame(room.peers.get(room.host), JSON.stringify({ peer: id }));
      }
    } else if (m.to && room && room.peers.has(m.to)) {
      sendFrame(room.peers.get(m.to), JSON.stringify({ from: id, d: m.d }));
    }
  };
  sock.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 15, fin = buf[0] & 128, masked = buf[1] & 128;
      let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 64 * 1024 * 1024) return sock.destroy();
      const total = off + (masked ? 4 : 0) + len;
      if (buf.length < total) return;
      const mask = masked ? buf.subarray(off, off + 4) : null;
      const data = Buffer.from(buf.subarray(off + (masked ? 4 : 0), total));
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(total);
      if (op === 8) { leave(); return sock.destroy(); }
      if (op === 9) { const pong = Buffer.concat([Buffer.from([0x8A, data.length]), data]); sock.write(pong); continue; }
      if (op === 1 || op === 0) {
        parts.push(data);
        if (fin) { onText(Buffer.concat(parts).toString()); parts = []; }
      }
    }
  });
  sock.on('close', leave);
  sock.on('error', leave);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('Tessarch is running. Open one of these on each phone on this WiFi:');
  for (const list of Object.values(os.networkInterfaces())) for (const a of list) {
    if (a.family === 'IPv4' && !a.internal) console.log('  http://' + a.address + ':' + PORT);
  }
  console.log('Press Ctrl+C to stop.');
});
