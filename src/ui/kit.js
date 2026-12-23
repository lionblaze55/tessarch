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
    fit: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l10 6v8l-10 6-10-6V8zm0 3.6L6 9l6 3.5L18 9zM5 11v3.7l6 3.5v-3.6z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 2l7 7 7-7 3 3-7 7 7 7-3 3-7-7-7 7-3-3 7-7-7-7z"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 3l3 3-4 4h12v4H10l4 4-3 3-9-9z"/></svg>',
  };
  const iconBtn = (name, click, label) => h('button.iconbtn', { type: 'button', click, html: ICON[name], 'aria-label': label, title: label });
  const STAR = '★';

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


  T.UIkit = { $, app, h, btn, iconBtn, sheet, toast, confirmBox, saveFile, copyText, pickFile, tribeImg, show, screen, closeSheets, ICON, STAR };
  T.UI = {};
})();
