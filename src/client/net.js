// Multiplayer. One device hosts and holds the true game state. Everyone else sends
// requests to the host and replays the actions it broadcasts. Four transports:
//  - Online room: a room code and link that work over the internet (WebRTC, introduced by a public PeerJS server)
//  - WebRTC direct: serverless, phones exchange a code or QR once, then talk over WiFi
//  - LAN hub: the included tessarch-lan.js server relays over WebSocket on your network
//  - Room: the artifact's own room channel, when the game is opened from its shared link
(function () {
  const T = globalThis.T;
  const N = T.Net = {};
  const CHUNK = 12000;

  // ---------- Compression and codes ----------
  async function pipeBytes(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  const b64u = {
    enc(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    dec(s) { s = s.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, ''); const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; },
  };
  N.pack = async function (obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'undefined') return 'R' + b64u.enc(raw);
    return 'Z' + b64u.enc(await pipeBytes(raw, new CompressionStream('deflate-raw')));
  };
  N.unpack = async function (code) {
    code = String(code).trim();
    // A pasted QR link carries the code after #join=
    const m = code.match(/#(?:join|answer)=([A-Za-z0-9_-]+)/);
    if (m) code = m[1];
    const body = code.slice(1);
    const u = b64u.dec(body);
    const raw = code[0] === 'Z' ? await pipeBytes(u, new DecompressionStream('deflate-raw')) : u;
    return JSON.parse(new TextDecoder().decode(raw));
  };

  // ---------- A base connection with chunking ----------
  class Conn {
    constructor() { this.onmsg = null; this.onclose = null; this.parts = {}; this.open = false; this.chunk = CHUNK; }
    send(obj) {
      const s = JSON.stringify(obj), size = this.chunk;
      if (s.length <= size) { this._raw('0' + s); return; }
      // Named after its content, so sending it again fills in whatever pieces were lost the first time
      let k = 0; for (let i = 0; i < s.length; i++) k = (Math.imul(k, 31) + s.charCodeAt(i)) | 0;
      const id = (k >>> 0).toString(36) + s.length.toString(36), n = Math.ceil(s.length / size);
      for (let i = 0; i < n; i++) this._raw(`1${id}|${i}|${n}|${s.slice(i * size, (i + 1) * size)}`);
    }
    _recv(data) {
      if (data[0] === '0') { this._deliver(JSON.parse(data.slice(1))); return; }
      const a = data.indexOf('|'), b = data.indexOf('|', a + 1), c = data.indexOf('|', b + 1);
      const id = data.slice(1, a), i = +data.slice(a + 1, b), n = +data.slice(b + 1, c);
      const st = this.parts[id] = this.parts[id] || { got: 0, arr: new Array(n) };
      if (!st.arr[i]) { st.arr[i] = data.slice(c + 1); st.got++; }
      if (st.got === n) { delete this.parts[id]; this._deliver(JSON.parse(st.arr.join(''))); }
    }
    _deliver(m) { if (this.onmsg) this.onmsg(m, this); }
    _closed() { if (this.open) { this.open = false; if (this.onclose) this.onclose(this); } }
  }

  // ---------- WebRTC: no servers. ICE uses host candidates on the shared WiFi. ----------
  class RtcConn extends Conn {
    // iceServers: none for a link on one WiFi; STUN and TURN servers for a link over the internet (online rooms)
    constructor(iceServers) {
      super();
      this.pc = new RTCPeerConnection({ iceServers: iceServers || [] });
      this.pc.onconnectionstatechange = () => {
        if (['failed', 'closed', 'disconnected'].includes(this.pc.connectionState)) this._closed();
      };
    }
    _wire(ch) {
      this.ch = ch;
      ch.onopen = () => { this.open = true; if (this.onopen) this.onopen(this); };
      ch.onclose = () => this._closed();
      ch.onmessage = e => this._recv(e.data);
    }
    _raw(s) { if (this.ch && this.ch.readyState === 'open') this.ch.send(s); }
    close() { try { this.ch && this.ch.close(); this.pc.close(); } catch (e) { /* already closed */ } this._closed(); }
    _gathered() {
      return new Promise(res => {
        if (this.pc.iceGatheringState === 'complete') return res();
        const done = () => { if (this.pc.iceGatheringState === 'complete') res(); };
        this.pc.addEventListener('icegatheringstatechange', done);
        setTimeout(res, 2500);
      });
    }
    async makeOffer() {
      this._wire(this.pc.createDataChannel('t', { ordered: true }));
      await this.pc.setLocalDescription(await this.pc.createOffer());
      await this._gathered();
      return N.pack({ t: 'o', sdp: this.pc.localDescription.sdp });
    }
    async acceptOffer(code) {
      const o = await N.unpack(code);
      if (o.t !== 'o') throw new Error('That is not an invite code.');
      this.pc.ondatachannel = e => this._wire(e.channel);
      await this.pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
      await this.pc.setLocalDescription(await this.pc.createAnswer());
      await this._gathered();
      return N.pack({ t: 'a', sdp: this.pc.localDescription.sdp });
    }
    async acceptAnswer(code) {
      const o = await N.unpack(code);
      if (o.t !== 'a') throw new Error('That is not a reply code.');
      await this.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp });
    }
  }
  N.RtcConn = RtcConn;
  N.rtcAvailable = () => typeof RTCPeerConnection !== 'undefined' && !(globalThis.claude && globalThis.claude.use);

  // ---------- Online rooms: a room code that works over the internet ----------
  // The two browsers still talk directly, over a WebRTC data channel. They only need help finding
  // each other: PeerJS's free public server passes the connection details between them, the same
  // way Crownfall does it. STUN servers tell each device its public address. When the networks
  // will not allow a direct link, PeerJS's TURN servers relay the (encrypted) messages instead.
  const TURN = ['eu-0.turn.peerjs.com:3478', 'us-0.turn.peerjs.com:3478'];
  const ICE = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    { urls: TURN.flatMap(t => ['turn:' + t, 'turn:' + t + '?transport=tcp']), username: 'peerjs', credential: 'peerjsp' },
  ];
  // Where rooms are announced. ?sig=host:port in the address points the game at another PeerJS
  // server: test/signaling.js for the tests, or one you run yourself.
  const sigServer = (() => {
    const m = /[?&]sig=([\w.-]+):(\d+)/.exec(typeof location === 'undefined' ? '' : location.search);
    return m ? { host: m[1], port: +m[2], secure: false, local: true } : { host: '0.peerjs.com', port: 443, secure: true };
  })();
  const ROOM_PREFIX = 'tessarch-v1-';
  // How long a guest waits for the room to answer, and then for the link to open
  const FIND_MS = 12000, CONNECT_MS = 25000;
  // Room codes avoid the look-alikes 0, O, 1 and I
  const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  N.roomCode = n => Array.from({ length: n || 5 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
  N.cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

  // Online rooms need WebRTC and a page that may open web sockets, which rules out the claude.ai frame
  N.onlineAvailable = () => N.rtcAvailable() && typeof WebSocket !== 'undefined';

  // The address that opens the game straight into a room. The app and the single-file game have
  // no address of their own to share, so they point at the website's copy.
  const PLAY_URL = 'https://lionblaze55.github.io/tessarch/play/';
  N.playLink = function (hash) {
    const here = /^https?:$/.test(location.protocol) && !sigServer.local && !(globalThis.claude && globalThis.claude.use);
    return (here ? location.href.split('#')[0] : PLAY_URL) + hash;
  };
  N.roomLink = code => N.playLink('#room=' + code);

  // One web socket to the PeerJS server, under the id other peers reach us by.
  // h: { open(), msg(m), err(text), lost() }
  class Signal {
    constructor(id, h) {
      this.alive = true;
      const token = Math.random().toString(36).slice(2);
      const url = `${sigServer.secure ? 'wss' : 'ws'}://${sigServer.host}:${sigServer.port}/peerjs?key=peerjs&id=${encodeURIComponent(id)}&token=${token}&version=1.5.4`;
      try { this.ws = new WebSocket(url); }
      catch (e) { setTimeout(() => h.err('Could not reach the matchmaking server.'), 0); return; }
      this.ws.onmessage = ev => {
        let m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.type === 'OPEN') h.open();
        else if (m.type === 'ID-TAKEN') h.err('ID-TAKEN');
        else if (m.type === 'ERROR' || m.type === 'INVALID-KEY') h.err('Matchmaking error: ' + ((m.payload && m.payload.msg) || m.type));
        else h.msg(m);
      };
      this.ws.onerror = () => { if (this.alive) h.err('Could not reach the matchmaking server. Check your internet connection.'); };
      this.ws.onclose = () => { clearInterval(this.beat); if (this.alive && h.lost) h.lost(); this.alive = false; };
      // The server drops sockets that stay silent
      this.beat = setInterval(() => { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ type: 'HEARTBEAT' })); }, 5000);
    }
    send(type, dst, payload) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ type, dst, payload })); }
    close() { this.alive = false; clearInterval(this.beat); try { this.ws.close(); } catch (e) { /* already closed */ } }
  }

  // A data-channel connection whose setup messages travel through a Signal. Network candidates
  // that arrive before the other side's description wait in a queue.
  function signalled(sig, peerId) {
    const c = new RtcConn(ICE);
    const early = [];
    c.pc.onicecandidate = e => { if (e.candidate) sig.send('CANDIDATE', peerId, { candidate: e.candidate.toJSON(), type: 'data' }); };
    c.addCandidate = async cand => {
      if (!c.pc.remoteDescription) { early.push(cand); return; }
      try { await c.pc.addIceCandidate(cand); } catch (e) { /* a candidate for a network we cannot use */ }
    };
    c.describe = async sdp => { await c.pc.setRemoteDescription(sdp); while (early.length) await c.addCandidate(early.shift()); };
    return c;
  }

  /*
   * Opens (role 'host') or joins (role 'guest') the online room with this code.
   * onPeer gets a connection for each player who links up, as with the hub. The promise resolves
   * with { close } once the room is open (host) or found (guest), and rejects with a message to show.
   * The host's room stays open during the game, so players can join late or come back.
   */
  N.onlineJoin = function (code, role, onPeer) {
    const hostId = ROOM_PREFIX + code;
    return new Promise((res, rej) => {
      let settled = false, sig;
      const fail = text => { if (settled) return; settled = true; if (sig) sig.close(); rej(new Error(text)); };
      const ok = () => { if (settled) return; settled = true; res({ close: () => sig.close() }); };

      if (role === 'host') {
        const pending = {}; // peer id -> connection still being set up
        sig = new Signal(hostId, {
          open: ok,
          err: text => fail(text),
          lost: () => { /* players already linked keep playing; only new joins need the server */ },
          msg: async m => {
            if (m.type === 'OFFER') {
              if (pending[m.src]) pending[m.src].close();
              const c = pending[m.src] = signalled(sig, m.src);
              c.pc.ondatachannel = e => c._wire(e.channel);
              c.onopen = () => { delete pending[m.src]; onPeer(c); };
              setTimeout(() => { if (pending[m.src] === c) { delete pending[m.src]; c.close(); } }, CONNECT_MS);
              try {
                await c.describe(m.payload.sdp);
                const answer = await c.pc.createAnswer();
                await c.pc.setLocalDescription(answer);
                sig.send('ANSWER', m.src, { sdp: { type: answer.type, sdp: answer.sdp }, type: 'data' });
              } catch (e) { delete pending[m.src]; c.close(); }
            } else if (m.type === 'CANDIDATE' && pending[m.src]) pending[m.src].addCandidate(m.payload.candidate);
          },
        });
        return;
      }

      // Guest
      let c, findTimer, linkTimer;
      const giveUp = text => { clearTimeout(findTimer); clearTimeout(linkTimer); if (c && !c.open) c.close(); fail(text); };
      sig = new Signal(hostId + '-' + N.roomCode(6).toLowerCase(), {
        err: text => giveUp(text === 'ID-TAKEN' ? 'Could not join. Try again.' : text),
        open: async () => {
          c = signalled(sig, hostId);
          c._wire(c.pc.createDataChannel('game', { ordered: true }));
          c.onopen = () => {
            clearTimeout(findTimer); clearTimeout(linkTimer);
            setTimeout(() => sig.close(), 1500); // the link is up; the matchmaking server is no longer needed
            ok();
            onPeer(c);
          };
          try {
            const offer = await c.pc.createOffer();
            await c.pc.setLocalDescription(offer);
            sig.send('OFFER', hostId, { sdp: { type: offer.type, sdp: offer.sdp }, type: 'data', connectionId: 'dc_' + N.roomCode(8), label: 'game', serialization: 'json', reliable: true });
          } catch (e) { giveUp('This browser could not set up the connection.'); return; }
          findTimer = setTimeout(() => giveUp(`Room ${code} didn't answer. Check the code, and that the host still has the room open.`), FIND_MS);
        },
        msg: async m => {
          if (m.type === 'ANSWER') {
            clearTimeout(findTimer);
            linkTimer = setTimeout(() => giveUp("Found the room, but your networks won't connect to each other. Try another network, or a direct WiFi link if you are in the same place."), CONNECT_MS);
            try { await c.describe(m.payload.sdp); } catch (e) { giveUp('This browser could not set up the connection.'); }
          } else if (m.type === 'CANDIDATE') c.addCandidate(m.payload.candidate);
          else if (m.type === 'EXPIRE' || m.type === 'LEAVE') giveUp(`Room ${code} wasn't found. Check the code, and that the host still has the room open.`);
        },
      });
    });
  };

  // ---------- LAN hub, served by tessarch-lan.js ----------
  class HubConn extends Conn {
    constructor(ws, peer) { super(); this.ws = ws; this.peer = peer; this.open = true; }
    _raw(s) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ to: this.peer, d: s })); }
    close() { this._closed(); }
  }
  N.hubUrl = () => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/tessarch-hub';
  N.hubAvailable = async function () {
    if (!/^https?:$/.test(location.protocol)) return false;
    try { const r = await fetch('/tessarch-lan.json', { cache: 'no-store' }); if (!r.ok) return false; return await r.json(); } catch (e) { return false; }
  };
  /* Opens a room on the hub. onPeer is called with a connection for each peer. */
  N.hubJoin = function (room, role, onPeer) {
    return new Promise((res, rej) => {
      const ws = new WebSocket(N.hubUrl());
      const peers = {};
      ws.onopen = () => ws.send(JSON.stringify({ join: room, role }));
      ws.onerror = () => rej(new Error('Could not reach the LAN hub.'));
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.joined) { res({ ws, id: m.joined, close() { ws.close(); } }); if (role === 'guest' && m.host) { const c = peers[m.host] = new HubConn(ws, m.host); onPeer(c); } }
        else if (m.error) rej(new Error(m.error));
        else if (m.peer) { if (role === 'host') { const c = peers[m.peer] = new HubConn(ws, m.peer); onPeer(c); } }
        else if (m.gone) { if (peers[m.gone]) peers[m.gone]._closed(); delete peers[m.gone]; }
        else if (m.from && peers[m.from]) peers[m.from]._recv(m.d);
      };
      ws.onclose = () => { for (const p of Object.values(peers)) p._closed(); };
    });
  };

  // ---------- Room capability, when opened from the published link ----------
  class RoomConn extends Conn {
    // Room messages are capped at 4 KiB and should stay under about 40 a second, so large ones are paced.
    constructor(room, me, peer) { super(); this.room = room; this.me = me; this.peer = peer; this.open = true; this.chunk = 2600; this.q = []; this.timer = null; }
    _raw(s) { this.q.push(s); if (!this.timer) this._pump(); }
    _pump() {
      const s = this.q.shift();
      if (s === undefined) { this.timer = null; return; }
      try { const r = this.room.emit('t', { f: this.me, to: this.peer, d: s }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* the sync ping recovers dropped messages */ }
      this.timer = setTimeout(() => this._pump(), 40);
    }
    close() { this._closed(); }
  }
  N.roomApi = async function () {
    if (!globalThis.claude || !globalThis.claude.use) return null;
    try { return await globalThis.claude.use('room'); } catch (e) { return null; }
  };
  N.roomJoin = async function (api, code, role, onPeer) {
    const room = api.join ? await api.join('tessarch-' + code.toLowerCase()) : api;
    const me = Math.random().toString(36).slice(2, 10);
    const peers = {};
    room.on('t', ev => {
      const m = ev && (ev.data || ev);
      if (!m || m.to !== me) return;
      if (!peers[m.f] && role === 'host') { const c = peers[m.f] = new RoomConn(room, me, m.f); onPeer(c); }
      if (peers[m.f]) peers[m.f]._recv(m.d);
    });
    room.on('h', ev => {
      const m = ev && (ev.data || ev);
      if (!m) return;
      if (role === 'host' && m.hello && !peers[m.hello]) {
        const c = peers[m.hello] = new RoomConn(room, me, m.hello);
        onPeer(c);
        room.emit('h', { host: me, to: m.hello });
      }
      if (role === 'guest' && m.host && m.to === me && !peers[m.host]) {
        const c = peers[m.host] = new RoomConn(room, me, m.host);
        onPeer(c);
      }
    });
    if (role === 'guest') {
      // Room messages can drop, so keep knocking until the host answers
      let tries = 0;
      const knock = () => { if (Object.keys(peers).length || ++tries > 6) return; room.emit('h', { hello: me }); setTimeout(knock, 1200); };
      knock();
    }
    return { me, close() { try { room.leave && room.leave(); } catch (e) { /* ignore */ } } };
  };

  // ---------- QR code generator (byte mode, low error correction) ----------
  const ECC = [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  const BLK = [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];
  function rawModules(v) {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  }
  const gfMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; };
  function rsDiv(deg) {
    const r = new Array(deg).fill(0); r[deg - 1] = 1;
    let root = 1;
    for (let i = 0; i < deg; i++) {
      for (let j = 0; j < deg; j++) { r[j] = gfMul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; }
      root = gfMul(root, 2);
    }
    return r;
  }
  function rsRem(data, div) {
    const r = div.map(() => 0);
    for (const b of data) {
      const f = b ^ r.shift(); r.push(0);
      div.forEach((c, i) => { r[i] ^= gfMul(c, f); });
    }
    return r;
  }
  N.qr = function (text) {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 1, cap = 0;
    for (; v <= 40; v++) {
      cap = Math.floor(rawModules(v) / 8) - ECC[v] * BLK[v];
      const head = 4 + (v < 10 ? 8 : 16);
      if (head + bytes.length * 8 <= cap * 8) break;
    }
    if (v > 40) return null;
    const bits = [];
    const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(4, 4); push(bytes.length, v < 10 ? 8 : 16);
    bytes.forEach(b => push(b, 8));
    push(0, Math.min(4, cap * 8 - bits.length));
    push(0, (8 - bits.length % 8) % 8);
    for (let p = 0xEC; bits.length < cap * 8; p ^= 0xEC ^ 0x11) push(p, 8);
    const words = [];
    for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    // Blocks and interleave
    const nblk = BLK[v], ecl = ECC[v], raw = Math.floor(rawModules(v) / 8);
    const nShort = nblk - raw % nblk, shortLen = Math.floor(raw / nblk);
    const div = rsDiv(ecl), blocks = [];
    let k = 0;
    for (let i = 0; i < nblk; i++) {
      const dl = shortLen - ecl + (i < nShort ? 0 : 1);
      const dat = words.slice(k, k + dl); k += dl;
      const ec = rsRem(dat, div);
      if (i < nShort) dat.push(-1);
      blocks.push(dat.concat(ec));
    }
    const all = [];
    for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecl || j >= nShort) all.push(b[i]); });

    // Matrix
    const size = v * 4 + 17;
    const m = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, on) => { m[y][x] = on; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const pos = [];
    if (v > 1) {
      const n = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
      pos.push(6);
      for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
    }
    pos.forEach((a, i) => pos.forEach((b, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const drawFormat = mask => {
      const data = (1 << 3) | mask; // low error correction
      let rem = data;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((data << 10) | rem) ^ 0x5412;
      const g = i => ((b >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) set(8, i, g(i));
      set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i));
      set(8, size - 8, true);
    };
    drawFormat(0);
    if (v >= 7) {
      let rem = v;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      const b = (v << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const on = ((b >>> i) & 1) !== 0, a = size - 11 + i % 3, c = Math.floor(i / 3);
        set(a, c, on); set(c, a, on);
      }
    }
    // Data
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!fn[y][x] && i < all.length * 8) { m[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0; i++; }
      }
    }
    // Mask 0 keeps it simple. Scanners read any valid mask.
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && (x + y) % 2 === 0) m[y][x] = !m[y][x];
    return { size, m };
  };
  N.qrDataUrl = function (text, px) {
    const q = N.qr(text);
    if (!q) return null;
    const s = Math.max(2, Math.floor((px || 320) / (q.size + 8)));
    const c = document.createElement('canvas');
    c.width = c.height = (q.size + 8) * s;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000';
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.m[y][x]) g.fillRect((x + 4) * s, (y + 4) * s, s, s);
    return c.toDataURL();
  };

  // ---------- Camera scan where the browser offers it ----------
  N.scanSupported = () => typeof BarcodeDetector !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (location.protocol === 'https:' || location.hostname === 'localhost');
  N.scan = async function (video, onCode) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream; await video.play();
    const det = new BarcodeDetector({ formats: ['qr_code'] });
    let stop = false;
    (async function tick() {
      while (!stop) {
        try {
          const r = await det.detect(video);
          if (r.length) { stop = true; stream.getTracks().forEach(t => t.stop()); onCode(r[0].rawValue); return; }
        } catch (e) { /* keep trying */ }
        await new Promise(q => setTimeout(q, 250));
      }
    })();
    return () => { stop = true; stream.getTracks().forEach(t => t.stop()); };
  };
})();
