// Multiplayer screens: host lobby, invites, joining.
(function () {
  const T = globalThis.T, N = T.Net, G = T.Game;
  const UI = T.UI;
  const { h, btn, iconBtn, sheet, toast, copyText, tribeImg, show, screen } = T.UIkit;

  // ---------- Multiplayer ----------
  const netState = { name: '', tribe: null };

  async function netOptions() {
    const hub = await N.hubAvailable();
    const room = await N.roomApi();
    // A page served by the LAN relay is a local game: its room codes go through the relay, not the internet
    return { hub, room, rtc: N.rtcAvailable(), online: N.onlineAvailable() && !hub };
  }

  async function showMulti() {
    const opts = await netOptions();
    // A shared link opens straight on the Join screen: #room=CODE for a room, #join=... for a direct WiFi invite
    const link = /^#(room|join)=(.+)/.exec(location.hash);
    if (link) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
      if (link[1] === 'room') showJoin(opts, null, N.cleanCode(link[2])); else showJoin(opts, link[2]);
      return;
    }
    netState.tribe = netState.tribe && T.db.tribes[netState.tribe] ? netState.tribe : T.db.tribeIds[0];
    const any = opts.hub || opts.room || opts.rtc || opts.online;
    const body = h('div.stack', {},
      !any ? h('div.msg', {}, 'This view cannot connect to other players. Save the standalone game file and open it in your phone’s browser to play over WiFi.') : null,
      any ? h('div.card', {}, h('h3', {}, 'Host a game'), h('p.small', {}, 'This phone holds the game and runs the computer tribes.'), btn('Host', () => showHost(opts), 'gold wide')) : null,
      any ? h('div.card', {}, h('h3', {}, 'Join a game'), h('p.small', {}, 'Mods the host uses download to your phone for this game.'), btn('Join', () => showJoin(opts), 'wide')) : null,
      h('div.card', {},
        h('h3', {}, 'How phones connect here'),
        opts.online ? h('p', {}, 'Room codes work over the internet. The host gets a code and a link to send, and anyone who opens the link lands in the room.') : null,
        opts.hub ? h('p', {}, 'LAN hub found. Everyone on this WiFi can join with a room code.') : null,
        opts.rtc ? h('p', {}, 'Direct WiFi link is available. Phones swap an invite and a reply once, by QR code or by copying text.') : null,
        opts.room ? h('p', {}, 'Shared link play is available. Everyone opens this same link and enters a room code. This goes over the internet rather than local WiFi.') : null,
        h('p.small', {}, 'Direct links need both phones on one WiFi that allows devices to see each other. Guest networks often block this.')),
      btn('Connection guide', () => UI.showGuide('multi'), 'ghost wide'));
    show(screen('Multiplayer', UI.showMenu, body));
  }

  function showHost(opts) {
    if (!UI.setup.seats || UI.setup.seats.some(s => !T.db.tribes[s.tribe])) UI.setup.seats = UI.defaultSeats();
    const seats = UI.setup.seats.map((s, i) => ({ kind: i === 0 ? 'host' : i === 1 ? 'open' : 'ai', tribe: s.tribe, name: i === 0 ? (netState.name || T.db.tribes[s.tribe].name) : '' }));
    const settings = { seats, map: UI.setup.map, size: UI.setup.size, mode: UI.setup.mode, seasons: UI.setup.seasons, difficulty: UI.setup.difficulty, save: null };
    const L = G.hostLobby(settings);
    const body = h('div.stack', {});
    // Online codes are longer, because everyone using the public matchmaking server shares them
    let code = N.roomCode(opts.online ? 5 : 4);
    let online = false; // true once the online room is open
    const leave = () => { L.close(); G.ui.netStatus = () => {}; showMulti(); };
    const statusLines = h('div.stack', {});

    const render = () => {
      const guests = seats.filter(s => s.kind === 'guest').length;
      const open = seats.filter(s => s.kind === 'open').length;
      body.replaceChildren(
        statusLines,
        (opts.hub || opts.room || online) ? h('div.card', {}, h('p.small', { style: 'text-align:center' }, 'Room code'), h('div.bigcode', {}, code), h('p.small', { style: 'text-align:center' }, 'Others tap Join and enter this code.'),
          online ? roomShare(code) : null) : null,
        opts.rtc ? h('div.card', {},
          h('h3', {}, 'Invite over WiFi'),
          h('p.small', {}, 'Make one invite for each phone. They scan it, then you read their reply.'),
          btn(open ? 'Create an invite' : 'Open a seat first', () => inviteDirect(L, render), 'wide', { disabled: !open })) : null,
        h('div.card', {},
          h('h3', {}, 'Seats'),
          settings.save ? h('p.small', {}, 'Continuing ' + settings.save.title + '. Guests take the seats you left open.') : null,
          h('div.stack', {}, seats.map((s, i) => h('div.seat', {},
            h('button.tbtn', { type: 'button', click: () => { if (settings.save || s.kind === 'guest') return; UI.tribePicker(s.tribe, id => { s.tribe = id; L.broadcastLobby(); render(); }); }, 'aria-label': 'Change tribe' }, tribeImg(s.tribe, 84)),
            h('div.who', {}, h('b', {}, s.name || T.db.tribes[s.tribe].name), h('span.small', {}, s.kind === 'host' ? 'You' : s.kind === 'guest' ? 'Connected' : s.kind === 'open' ? 'Waiting for a player' : 'Computer')),
            s.kind === 'host' || s.kind === 'guest' ? null : h('select', { id: 'host-seat-' + i, 'aria-label': 'Seat type', on: { change: e => { s.kind = e.target.value; L.broadcastLobby(); render(); } } },
              h('option', { value: 'open', selected: s.kind === 'open' }, 'Open'),
              h('option', { value: 'ai', selected: s.kind === 'ai' }, 'Computer')),
            !settings.save && seats.length > 2 && s.kind !== 'host' && s.kind !== 'guest' ? iconBtn('close', () => { seats.splice(i, 1); L.broadcastLobby(); render(); }, 'Remove seat') : null))),
          !settings.save && seats.length < UI.maxSeats(settings) ? btn('Add a seat', () => { seats.push({ kind: 'open', tribe: UI.randomTribeExcept(seats.map(s => s.tribe)), name: '' }); L.broadcastLobby(); render(); }, 'ghost small') : null),
        !settings.save ? UI.settingsCard(settings, render) : null,
        h('div.card', {}, btn('Continue a saved game instead', async () => {
          const list = await G.listSaves();
          const s = sheet([h('h3', {}, 'Choose a save'), list.length ? list.map(m => btn(m.title, async () => {
            const o = await G.readSave(m.id);
            s.remove();
            if (!o) return;
            settings.save = o;
            seats.splice(0, seats.length, ...o.state.players.map(p => ({ kind: p.kind === 'human' ? 'open' : 'ai', tribe: p.tribe, name: p.name })));
            const first = seats.find(q => q.kind === 'open'); if (first) { first.kind = 'host'; }
            L.broadcastLobby(); render();
          }, 'wide')) : h('p.small', {}, 'No saved games on this phone.')]);
        }, 'ghost wide')),
        h('p.small', {}, guests ? `${guests} player${guests > 1 ? 's' : ''} connected.` : 'No one has joined yet. You can still start with computer tribes.'),
        btn('Start game', async () => {
          if (!settings.save) {
            try { settings.layout = await UI.layoutFor(settings, seats.length); } catch (e) { toast(e.message); return; }
          }
          G.ui.netStatus = () => {};
          await G.hostStart(L);
          UI.enterGame();
          G.autosave();
        }, 'gold wide'));
    };
    G.ui.netStatus = render;
    render();
    show(screen('Host a game', leave, body));
    // Open a channel for the methods that use a room code
    (async () => {
      if (opts.online) {
        // Someone else may already hold this code on the public server: take another and try again
        for (let tries = 0; tries < 4 && !online; tries++) {
          try {
            const room = await N.onlineJoin(code, 'host', c => { L.addConn(c); });
            L.closers.push(() => room.close()); L.mode = 'online'; L.code = code; online = true;
          } catch (e) {
            if (e.message === 'ID-TAKEN') { code = N.roomCode(5); continue; }
            statusLines.append(h('div.msg', {}, e.message + ' Room codes need the internet. A direct WiFi link still works without it.'));
            break;
          }
        }
      }
      if (opts.hub) {
        try { const hubNet = await N.hubJoin(code, 'host', c => { L.addConn(c); }); L.closers.push(() => hubNet.close()); L.mode = L.mode || 'hub'; }
        catch (e) { statusLines.append(h('div.msg.err', {}, e.message)); }
      }
      if (opts.room) {
        try { const rm = await N.roomJoin(opts.room, code, 'host', c => { L.addConn(c); }); L.closers.push(() => rm.close()); L.mode = L.mode || 'room'; }
        catch (e) { statusLines.append(h('div.msg.err', {}, 'The shared link channel is not available: ' + (e.message || e.code))); }
      }
      if (!L.mode) L.mode = 'direct';
      render();
    })();


  }

  // The link, QR code and buttons that send an online room to other people
  function roomShare(code) {
    const url = N.roomLink(code);
    const linkEl = h('div.code', {}, url);
    const qr = N.qrDataUrl(url, 300);
    return h('div.stack', {},
      h('p.small', { style: 'text-align:center' }, 'Or send this link. It opens the game in this room.'),
      linkEl,
      h('div.row', {},
        btn('Copy link', () => copyText(url, linkEl), 'grow'),
        navigator.share ? btn('Share', () => { navigator.share({ title: 'Tessarch', text: 'Join my Tessarch game. Room ' + code, url }).catch(() => {}); }, 'grow') : null),
      qr ? h('img.qr', { src: qr, alt: 'QR code for the room link' }) : null);
  }
  // From the game menu: the room is still open, so players can join late or come back
  function showRoom(net) {
    const s = sheet([
      h('div.top', {}, h('h3', { style: 'flex:1' }, 'Room ' + net.code), iconBtn('close', () => s.remove(), 'Close')),
      h('p.small', {}, 'Someone who dropped out gets their tribe back when they rejoin with the same name. A new player takes over a computer tribe only if you left a seat open.'),
      roomShare(net.code)]);
  }

  // Shows the invite QR and collects the reply from one phone
  async function inviteDirect(L, done) {
    const conn = new N.RtcConn();
    const wait = h('p.small', {}, 'Preparing an invite…');
    const area = h('div.stack', {});
    const s = sheet([h('div.top', {}, h('h3', { style: 'flex:1' }, 'Invite a phone'), iconBtn('close', () => { conn.close(); s.remove(); }, 'Close')), wait, area]);
    let offer;
    try { offer = await conn.makeOffer(); }
    catch (e) { wait.textContent = 'This browser could not create a WiFi link: ' + e.message; return; }
    const httpLink = /^https?:$/.test(location.protocol) && !(globalThis.claude && globalThis.claude.use);
    const payload = httpLink ? location.href.split('#')[0] + '#join=' + offer : offer;
    const qr = N.qrDataUrl(payload, 340);
    wait.textContent = 'Step 1. On the other phone, ' + (httpLink ? 'scan this with the camera.' : 'open Tessarch, tap Multiplayer, then Join, and scan or paste this.');
    const codeEl = h('div.code', {}, offer);
    const reply = h('textarea', { id: 'reply-code', placeholder: 'Paste their reply code', 'aria-label': 'Reply code' });
    const msg = h('div', {});
    const accept = async txt => {
      try {
        conn.onopen = () => {
          L.addConn(conn);
          msg.replaceChildren(h('div.msg.ok', {}, 'Connected.'));
          setTimeout(() => { s.remove(); done && done(); }, 500);
        };
        await conn.acceptAnswer(txt);
        msg.replaceChildren(h('div.msg', {}, 'Connecting…'));
        setTimeout(() => { if (!conn.open) msg.replaceChildren(h('div.msg.err', {}, 'No link yet. Check that both phones are on the same WiFi and that it is not a guest network.')); }, 9000);
      } catch (e) { msg.replaceChildren(h('div.msg.err', {}, e.message || 'That reply code could not be read.')); }
    };
    area.append(
      qr ? h('img.qr', { src: qr, alt: 'Invite QR code' }) : h('div.msg', {}, 'This invite is too long for a QR code. Copy it instead.'),
      codeEl,
      btn('Copy invite', () => copyText(payload, codeEl), 'wide'),
      h('h3', {}, 'Step 2. Get their reply'),
      N.scanSupported() ? btn('Scan their reply QR', () => scanSheet(accept), 'gold wide') : h('p.small', {}, 'This browser cannot scan here, so paste their reply code.'),
      reply,
      btn('Connect', () => accept(reply.value), 'gold wide'),
      msg);
  }

  function scanSheet(onCode) {
    const v = h('video.scan', { playsInline: true, muted: true });
    const s = sheet([h('div.top', {}, h('h3', { style: 'flex:1' }, 'Scan the QR code'), iconBtn('close', () => { if (stop) stop(); s.remove(); }, 'Close')), v]);
    s.style.zIndex = 37;
    let stop = null;
    N.scan(v, code => { s.remove(); onCode(code); }).then(f => { stop = f; }).catch(e => { s.remove(); toast('The camera is not available: ' + e.message); });
  }

  function guestLobby(net) {
    const body = h('div.stack', {});
    const render = () => {
      const lob = net.lobby;
      if (!lob) { body.replaceChildren(h('p', {}, 'Connected. Waiting for the host…')); return; }
      const me = lob.seats[lob.you];
      body.replaceChildren(
        h('div.card', {}, h('h3', {}, 'You are in'), h('p.small', {}, 'The game starts when the host taps Start.'),
          me && !lob.fromSave ? btn('Change tribe: ' + T.db.tribes[me.tribe].name, () => UI.tribePicker(me.tribe, id => { net.host.send({ type: 'pick', tribe: id }); }), 'wide') : null),
        h('div.card', {}, h('h3', {}, 'Players'), h('div.stack', {}, lob.seats.map((s, i) => h('div.seat', {},
          T.db.tribes[s.tribe] ? tribeImg(s.tribe, 84) : null,
          h('div.who', {}, h('b', {}, s.name || (T.db.tribes[s.tribe] || {}).name || 'Modded tribe'), h('span.small', {}, i === lob.you ? 'You' : s.kind === 'host' ? 'Host' : s.kind === 'guest' ? 'Connected' : s.kind === 'open' ? 'Waiting' : 'Computer')))))));
    };
    G.ui.netStatus = render;
    // The host said no: the game is full, already going, or on another version
    G.ui.netFull = text => {
      G.ui.netStatus = () => {};
      net.host.onclose = null; net.close(); G.net = null;
      body.replaceChildren(h('div.msg.err', {}, text), btn('Back', showMulti, 'wide'));
    };
    render();
    show(screen('Waiting for the host', () => { net.close(); G.net = null; showMulti(); }, body));
  }

  // presetCode: a direct WiFi invite from a #join= link. presetRoom: a room code from a #room= link.
  function showJoin(opts, presetCode, presetRoom) {
    netState.tribe = netState.tribe && T.db.tribes[netState.tribe] ? netState.tribe : T.db.tribeIds[0];
    const nameEl = h('input', { type: 'text', id: 'join-name', maxLength: 20, placeholder: 'Your name', value: netState.name || '', on: { input: e => { netState.name = e.target.value; } } });
    const msg = h('div', {});
    const out = h('div.stack', {});
    const go = conn => {
      const net = G.guestConnect(conn, netState.name || 'Guest', netState.tribe);
      guestLobby(net);
    };
    const codeEl = h('input', { type: 'text', id: 'room-code', maxLength: 8, placeholder: 'Room code', value: presetRoom || '', autocapitalize: 'characters', 'aria-label': 'Room code', style: 'text-transform:uppercase;letter-spacing:.14em' });
    const invite = h('textarea', { id: 'invite-code', placeholder: 'Paste the invite here', 'aria-label': 'Invite', value: presetCode || '' });
    const acceptInvite = async text => {
      if (!text.trim()) { msg.replaceChildren(h('div.msg.err', {}, 'Paste the invite first.')); return; }
      const conn = new N.RtcConn();
      conn.onopen = () => go(conn);
      try {
        const answer = await conn.acceptOffer(text.trim());
        const qr = N.qrDataUrl(answer, 340);
        const c = h('div.code', {}, answer);
        out.replaceChildren(h('div.card', {},
          h('h3', {}, 'Show this reply to the host'),
          qr ? h('img.qr', { src: qr, alt: 'Reply QR code' }) : null,
          c, btn('Copy reply', () => copyText(answer, c), 'wide'),
          h('p.small', {}, 'This screen moves on when the phones connect.')));
      } catch (e) { msg.replaceChildren(h('div.msg.err', {}, e.message || 'That invite could not be read. Check that all of it was copied.')); }
    };
    const body = h('div.stack', {},
      msg,
      h('div.card', {},
        h('label.field', {}, 'Name', nameEl),
        btn('Tribe: ' + T.db.tribes[netState.tribe].name, e => UI.tribePicker(netState.tribe, id => { netState.tribe = id; showJoin(opts, presetCode, N.cleanCode(codeEl.value)); }), 'wide')),
      (opts.hub || opts.room || opts.online) ? h('div.card', {}, h('h3', {}, presetRoom ? 'Join room ' + presetRoom : 'Join with a room code'),
        presetRoom ? h('p.small', {}, 'Enter your name above if you like, then tap Join room.') : null,
        codeEl, btn('Join room', async e => {
        const code = N.cleanCode(codeEl.value);
        if (!code) { msg.replaceChildren(h('div.msg.err', {}, 'Enter the room code.')); return; }
        const button = e.currentTarget;
        try {
          if (opts.hub) {
            await N.hubJoin(code, 'guest', c => go(c));
          } else if (opts.online) {
            button.disabled = true;
            msg.replaceChildren(h('div.msg', {}, `Looking for room ${code}…`));
            await N.onlineJoin(code, 'guest', c => go(c));
          } else {
            let linked = false;
            await N.roomJoin(opts.room, code, 'guest', c => { linked = true; go(c); });
            setTimeout(() => { if (!linked) msg.replaceChildren(h('div.msg.err', {}, 'No host answered with that code.')); }, 7000);
          }
        } catch (e) { button.disabled = false; msg.replaceChildren(h('div.msg.err', {}, e.message)); }
      }, 'gold wide')) : null,
      opts.rtc ? h('div.card', {}, h('h3', {}, 'Join with an invite'),
        N.scanSupported() ? btn('Scan invite QR', () => scanSheet(c => acceptInvite(c)), 'wide') : null,
        invite, btn('Use invite', () => acceptInvite(invite.value), 'gold wide')) : null,
      out);
    show(screen('Join a game', showMulti, body));
    if (presetCode) acceptInvite(presetCode);
  }


  Object.assign(UI, { inviteDirect, showHost, showJoin, showMulti, showRoom });
})();
