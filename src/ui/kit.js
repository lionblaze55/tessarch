// Interface building blocks shared by every screen: DOM helper, buttons, sheets, toasts, files.
(function () {
  const T = globalThis.T, A = T.Art, F = T.Feel;
  const $ = s => document.querySelector(s);
  const app = () => $('#app');

  // ---------- DOM helper. Text always goes through textContent, so modded names cannot inject markup. ----------
  function h(tag, attrs, ...kids) {
    const parts = tag.split('.');
    const el = document.createElement(parts[0] || 'div');
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'on') { for (const [ev, f] of Object.entries(v)) el.addEventListener(ev, f); }
      else if (k === 'click') el.addEventListener('click', v);
      else if (k === 'class') el.className += ' ' + v;
      else if (k === 'html') el.innerHTML = v; // Only ever used with constants in this file
      else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat(3)) { if (c === null || c === undefined || c === false) continue; el.append(c.nodeType ? c : String(c)); }
    return el;
  }
  const btn = (label, click, cls, attrs) => h('button.btn' + (cls ? '.' + cls.split(' ').join('.') : ''), { type: 'button', click, ...attrs }, label);
  const ICON = {
    menu: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 5h18v3H3zM3 11h18v3H3zM3 17h18v3H3z"/></svg>',
    tech: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l4 4-2 2v3h4l2-2 2 4-4 3h-3v2l2 2-5 4-5-4 2-2v-2H7l-4-3 2-4 2 2h4V8L9 6z"/></svg>',
    score: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 21V11h5v10zM10 21V3h4v18zM16 21v-7h5v7z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l10 10-10 10L2 12zm0 5l-5 5 5 5 5-5z"/></svg>',
    replay: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 4V0L5 6l7 6V8a5 5 0 1 1-5 5H3a9 9 0 1 0 9-9z"/></svg>',
    fit: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l10 6v8l-10 6-10-6V8zm0 3.6L6 9l6 3.5L18 9zM5 11v3.7l6 3.5v-3.6z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 2l7 7 7-7 3 3-7 7 7 7-3 3-7-7-7 7-3-3 7-7-7-7z"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 3l3 3-4 4h12v4H10l4 4-3 3-9-9z"/></svg>',
  };
  const iconBtn = (name, click, label) => h('button.iconbtn', { type: 'button', click, html: ICON[name], 'aria-label': label, title: label });
  // The currency: one cut gold stone. `price` puts it in front of an amount.
  const tess = () => h('span.tess', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 20 20"><path d="M10 0.500L19.500 10 10 19.500 0.500 10z" fill="#7a4d00"/><path d="M2.200 10L10 2.200V10z" fill="#ffe28a"/><path d="M10 2.200L17.800 10H10z" fill="#ffc83d"/><path d="M17.800 10L10 17.800V10z" fill="#e09a1c"/><path d="M10 17.800L2.200 10H10z" fill="#f5b52e"/></svg>' });
  const price = n => [tess(), ' ' + n];
  const SEASON = {
    spring: '<svg viewBox="0 0 24 24"><g fill="#f6a9c8"><circle cx="12" cy="6.500" r="4.200"/><circle cx="17.500" cy="10.500" r="4.200"/><circle cx="15.400" cy="17" r="4.200"/><circle cx="8.600" cy="17" r="4.200"/><circle cx="6.500" cy="10.500" r="4.200"/></g><circle cx="12" cy="12.300" r="3" fill="#ffc83d"/></svg>',
    summer: '<svg viewBox="0 0 24 24"><g stroke="#ffc83d" stroke-width="2.600" stroke-linecap="round"><path d="M12 1.800v2.600M12 19.600v2.600M1.800 12h2.600M19.600 12h2.600M4.800 4.800l1.800 1.800M17.400 17.400l1.800 1.800M19.200 4.800l-1.800 1.800M6.600 17.400l-1.800 1.800"/></g><circle cx="12" cy="12" r="5" fill="#ffc83d"/></svg>',
    autumn: '<svg viewBox="0 0 24 24"><path d="M20.500 3C10 3 4 8 4 14.500c0 1.800.5 3.200 1.300 4.300C8 14 11.500 10.800 16 9c-4 2.800-7 6-9 11.200l1.300.5C16 22.500 21.500 15 20.500 3z" fill="#f08a3c"/></svg>',
    winter: '<svg viewBox="0 0 24 24"><g stroke="#d8f1ff" stroke-width="2.200" stroke-linecap="round" fill="none"><path d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M9 3.500l3 3 3-3M9 20.500l3-3 3 3M2.900 10.500l4-1-1-4M21.100 13.500l-4 1 1 4M21.100 10.500l-4-1 1-4M2.900 13.500l4 1-1 4"/></g></svg>',
    other: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#7fe08a"/></svg>',
  };
  const seasonIcon = id => h('span.season-icon', { 'aria-hidden': 'true', html: SEASON[id] || SEASON.other });

  // ---------- Toasts and dialogs ----------
  function toast(text) {
    const box = $('#toasts'); if (!box) return;
    const t = h('div.toast', {}, text);
    box.append(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.remove(), 3400);
  }
  function closeSheets() { document.querySelectorAll('.sheet').forEach(e => e.remove()); }
  function sheet(content, opts) {
    opts = opts || {};
    const inner = h('div.inner' + (opts.full ? '.full' : ''), {}, content);
    const s = h('div.sheet' + (opts.center ? '.center' : ''), { on: { pointerdown: e => { if (e.target === s && !opts.modal) s.remove(); } } }, inner);
    app().append(s);
    F.sfx('open');
    return s;
  }
  function confirmBox(title, body, yes, onYes, danger) {
    const s = sheet([h('h3', {}, title), h('p', {}, body), h('div.row', {},
      btn('Cancel', () => s.remove(), 'ghost grow'),
      btn(yes, () => { s.remove(); onYes(); }, (danger ? 'danger' : 'gold') + ' grow'))], { center: true });
  }

  // ---------- Files ----------
  // In the Android app, the page reaches native save and clipboard through a reserved prompt
  const IN_APP = location.href.startsWith('file:///android_asset/');
  async function saveFile(filename, text) {
    if (IN_APP) { window.prompt('tessarch-save:' + filename, text); return true; }
    if (globalThis.claude && globalThis.claude.use) {
      try {
        const d = await globalThis.claude.use('downloads');
        if (d) { await d.save({ filename, data: text }); toast('Saved ' + filename); return true; }
      } catch (e) {
        if (e && e.code === 'declined') return false;
      }
    }
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = h('a', { href: url, download: filename });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 8000);
      toast('Saved ' + filename);
      return true;
    } catch (e) { toast('This browser blocked the download. Use the copy option.'); return false; }
  }
  function copyText(text, el) {
    if (IN_APP) { window.prompt('tessarch-copy', text); toast('Copied.'); return; }
    const fallback = () => {
      if (el) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      toast('Copying is blocked here. The text is selected for you.');
    };
    try {
      navigator.clipboard.writeText(text).then(() => toast('Copied.'), fallback);
    } catch (e) { fallback(); }
  }
  function pickFile(accept, cb) {
    const inp = h('input', { type: 'file', accept, id: 'filepick' });
    inp.style.display = 'none';
    inp.addEventListener('change', async () => {
      const f = inp.files[0];
      inp.remove();
      if (f) cb(await f.arrayBuffer(), f.name);
    });
    document.body.append(inp);
    inp.click();
  }
  const tribeImg = (id, px) => h('img', { src: A.portrait(id, px || 96), alt: '', width: px || 96, height: px || 96 });

  // ---------- Screens ----------
  let screenEl = null;
  function show(el) {
    closeSheets();
    if (screenEl) screenEl.remove();
    screenEl = el;
    if (el) app().append(el);
  }
  const screen = (title, onBack, ...kids) => h('div.screen', {}, h('div.wrap', {},
    h('div.top', {}, iconBtn('back', onBack, 'Back'), h('h2', {}, title)), kids));


  T.UIkit = { $, app, h, btn, iconBtn, sheet, toast, confirmBox, saveFile, copyText, pickFile, tribeImg, show, screen, closeSheets, ICON, tess, price, seasonIcon };
  T.UI = {};
})();
