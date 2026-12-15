const AUTH_HASH = location.hash, AUTH_QS = location.search;
const _hp = new URLSearchParams(AUTH_HASH.replace(/^#/, ''));
const URL_ERROR = _hp.get('error_description') || new URLSearchParams(AUTH_QS).get('error_description') || '';
const URL_CONFIRMED = ['signup', 'email_change', 'invite'].includes(_hp.get('type'));
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (q) => document.querySelector(q);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

// ---------- Kontinente nach Laendercode ----------
const CONT = {};
const addCont = (name, codes) => codes.split(' ').forEach((c) => (CONT[c] = name));
addCont('Europe', 'AL AD AT BY BE BA BG HR CY CZ DK EE FO FI FR DE GI GR HU IS IE IM IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH TR UA GB VA GG JE AX SJ');
addCont('Asia', 'AF AM AZ BH BD BT BN KH CN GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TM AE UZ VN YE');
addCont('Africa', 'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW');
addCont('North America', 'AI AG AW BS BB BZ BM VG CA KY CR CU CW DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF PM VC SX TT TC US VI');
addCont('South America', 'AR BO BR CL CO EC FK GF GY PY PE SR UY VE');
addCont('Oceania', 'AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV VU WF');
addCont('Antarctica', 'AQ');
const ALL_CONTS = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania', 'Antarctica'];
const VIS = { private: 'Only me', friends: 'Friends', public: 'Public' };
const svg = (p) => `<svg class="vis-ic" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const VIS_ICON = {
  private: svg('<path d="M3 3l18 18"/><path d="M10.6 6.1A10.9 10.9 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3.2 3.9"/><path d="M6.4 7.6C3.9 9.3 2.5 12 2.5 12S6 18 12 18c1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  public: svg('<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
  friends: svg('<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16 13.2c.5-.2 1-.2 1.5-.2 2.2 0 4 1.8 4 4"/>'),
};

// ---------- Zustand ----------
const S = { user: null, profile: null, visits: [], photos: {}, screen: 'boot', tab: 'explore', mode: 'login',
  draft: null, editId: null, sugs: [], detail: null, country: null, stat: null, cont: null, cfrom: 'places', avatarUrl: '', loadError: '', notice: URL_ERROR };
const newDraft = () => ({ place: null, from: '', to: '', who: 'Solo', stars: 0, tags: [], note: '', vis: 'private', files: [], existing: [], removed: [] });
async function editVisit(id) {
  const v = S.visits.find((x) => x.id === id); if (!v) return;
  if (!S.photos[id]) await loadPhotos(id);
  S.editId = id;
  S.draft = {
    place: { name: v.city, country: v.country, country_code: v.country_code, lat: v.lat, lon: v.lon, label: v.city + ', ' + v.country },
    from: v.visited_from || '', to: v.visited_to || '', who: v.companions || 'Solo',
    stars: v.rating || 0, tags: [...(v.highlights || [])], note: v.note || '', vis: v.visibility,
    files: [], existing: [...(S.photos[id] || [])], removed: [],
  };
  go('add');
}
function clearFiles(d) { (d && d.files || []).forEach((x) => URL.revokeObjectURL(x.url)); }
function cancelAdd() {
  const wasEdit = S.editId;
  clearFiles(S.draft); S.draft = null; S.editId = null;
  wasEdit ? go('detail') : go('main', 'explore');
}

// ---------- Berechnungen aus den Besuchen ----------
const countries = () => [...new Set(S.visits.map((v) => v.country_code))];
const cityKeys = () => [...new Set(S.visits.map((v) => v.city + '|' + v.country_code))];
const conts = () => [...new Set(S.visits.map((v) => v.continent).filter((c) => ALL_CONTS.includes(c)))];
const countryName = (code) => (S.visits.find((v) => v.country_code === code) || {}).country || code;
const fd = (d) => (d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const range = (v) => {
  const a = v.visited_from || v.visited_to, b = v.visited_to || v.visited_from;
  return a ? fd(a) + (b && b !== a ? ' – ' + fd(b) : '') : 'No date';
};
const starsTxt = (n) => [1, 2, 3, 4, 5].map((i) => `<i${i <= (n || 0) ? ' class="on"' : ''}>★</i>`).join('');
const initial = () => ((S.profile && (S.profile.display_name || S.profile.username)) || '?')[0].toUpperCase();
const pills = (v) => (v.highlights || []).map((t) => `<span class="tag on" style="cursor:default">${esc(t)}</span>`).join('');

function toast(m) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = m; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}
function setMsg(t, ok) { const m = $('#msg'); if (m) { m.textContent = t; m.className = 'msg' + (ok ? ' ok' : ''); } }
function go(screen, tab) {
  S.screen = screen; if (tab) S.tab = tab;
  if (screen === 'add' && !S.draft) S.draft = newDraft();
  render();
  if (screen === 'detail' && S.detail) loadPhotos(S.detail);
}

// ---------- Daten laden ----------
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('Timed out')), ms))]);
async function loadAll() {
  if (!S.user) { const { data: { session } } = await sb.auth.getSession(); S.user = session && session.user; }
  if (!S.user) return;
  const [p, v] = await Promise.all([
    sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle(),
    sb.from('visits').select('*').eq('user_id', S.user.id)
      .order('visited_from', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false }),
  ]);
  S.loadError = (p.error && p.error.message) || (v.error && v.error.message) || '';
  S.profile = p.data;
  if (!S.profile && !p.error) S.profile = await ensureProfile();
  if (!S.profile && !S.loadError) S.loadError = 'Profile not found.';
  S.visits = v.data || [];
  S.visits.forEach((x) => {x.continent = (typeof LEGACY !== 'undefined' && LEGACY[x.continent]) || x.continent;
  });
  await loadAvatar();
}
// Falls das Profil fehlt (z. B. Trigger nicht gelaufen), legen wir es hier an.
async function ensureProfile() {
  const m = S.user.user_metadata || {}, fallback = 'user_' + S.user.id.slice(0, 8);
  for (const username of [String(m.username || fallback).toLowerCase(), fallback]) {
    const { data, error } = await sb.from('profiles')
      .insert({ id: S.user.id, username, display_name: m.display_name || username }).select().maybeSingle();
    if (data) return data;
    if (error) S.loadError = error.message;
  }
  return null;
}
async function loadAvatar() {
  const path = S.profile && S.profile.avatar_path;
  if (!path) {
    S.avatarUrl = '';
    S.avatarErr = '';
    return;
  }

  for (let i = 0; i < 2; i++) {
    const { data, error } = await sb.storage.from('photos').createSignedUrl(path, 21600);
    if (data && data.signedUrl) {
      S.avatarUrl = data.signedUrl;
      S.avatarErr = '';
      return;
    }

    const d = await sb.storage.from('photos').download(path);
    if (d.data) {
      S.avatarUrl = URL.createObjectURL(d.data);
      S.avatarErr = '';
      return;
    }

    S.avatarErr = (error && error.message) || (d.error && d.error.message) || 'unknown error';
    if (i === 0) await new Promise((r) => setTimeout(r, 700));
  }

  S.avatarUrl = '';
}
async function retryLoad() { await loadAll(); render(); }
// Diagnose: zeigt, was fuer das Profilbild wirklich gespeichert ist
async function diagAvatar() {
  const L = [];
  try {
    const p = await sb.from('profiles').select('avatar_path').eq('id', S.user.id).maybeSingle();
    L.push('1) Profile in database: ' + (p.error ? 'ERROR ' + p.error.message : !p.data ? 'NO ROW FOUND' : 'avatar_path = ' + (p.data.avatar_path || 'EMPTY')));
    const l = await sb.storage.from('photos').list(S.user.id + '/avatar');
    L.push('2) Files in storage: ' + (l.error ? 'ERROR ' + l.error.message : ((l.data || []).map((f) => f.name).join(', ') || 'none')));
    if (p.data && p.data.avatar_path) {
      const u = await sb.storage.from('photos').createSignedUrl(p.data.avatar_path, 60);
      L.push('3) Link to photo: ' + (u.error ? 'ERROR ' + u.error.message : 'ok'));
    } else L.push('3) Link to photo: skipped (no path saved)');
    L.push('In app: path = ' + ((S.profile && S.profile.avatar_path) || 'EMPTY'));
  } catch (e) { L.push('Check failed: ' + (e.message || e)); }
  alert(L.join('\n\n'));
}
function resizeSquare(file, size) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const m = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, size, size);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image conversion failed'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => reject(new Error('Could not read this image'));
    img.src = url;
  });
}
async function uploadAvatar(file) {
  if (!file) return;
  if (!S.profile) return toast('Profile not loaded yet. Open Profile and tap Retry.');
  toast('Uploading…');
  try {
    const blob = await resizeSquare(file, 256);
    const path = S.user.id + '/avatar/' + Date.now() + '.jpg';
    const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    const old = S.profile.avatar_path;
    const { data, error } = await sb.from('profiles').update({ avatar_path: path }).eq('id', S.user.id).select();
    if (error) throw error;
    if (!data || !data.length) throw new Error('Could not save to your profile (no row updated)');
    if (old) sb.storage.from('photos').remove([old]);
    S.profile.avatar_path = path; await loadAvatar();
    if (!S.avatarUrl) throw new Error('Saved, but the photo could not be displayed');
    render(); toast('Photo updated');
  } catch (e) { toast('Error: ' + (e.message || e)); }
}

// ---------- Fotos pro Besuch ----------
function resizeMax(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image conversion failed'))), 'image/jpeg', 0.8);
    };
    img.onerror = () => reject(new Error('Could not read this image'));
    img.src = url;
  });
}
async function loadPhotos(visitId) {
  const { data, error } = await sb.from('photos').select('id,path').eq('visit_id', visitId).order('created_at');
  if (error) return toast('Error: ' + error.message);
  const rows = data || [];
  let urls = [];
  if (rows.length) {
    const r = await sb.storage.from('photos').createSignedUrls(rows.map((x) => x.path), 21600);
    urls = r.data || [];
  }
  S.photos[visitId] = rows.map((x, i) => ({ ...x, url: (urls[i] && urls[i].signedUrl) || '' }));
  if (S.screen === 'detail' && S.detail === visitId) render();
}
async function uploadPhotos(id, files) {
  for (const f of files) {
    const blob = await resizeMax(f, 1600);
    const path = S.user.id + '/' + id + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.jpg';
    const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    const { error } = await sb.from('photos').insert({ visit_id: id, path });
    if (error) { await sb.storage.from('photos').remove([path]); throw error; }
  }
}
// Foto vergroessern (nur ansehen)
function openPhoto(id, i) {
  const list = S.photos[id] || []; if (!list.length) return;
  let k = i;
  const el = document.createElement('div'); el.className = 'lb';
  const draw = () => {
    el.innerHTML = `<img src="${esc(list[k].url)}" alt=""><button class="x" aria-label="Close">✕</button>`
      + (list.length > 1 ? '<button class="pv" aria-label="Previous">‹</button><button class="nx" aria-label="Next">›</button>' : '');
  };
  const step = (d) => { k = (k + d + list.length) % list.length; draw(); };
  const close = () => { el.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft' && list.length > 1) step(-1); else if (e.key === 'ArrowRight' && list.length > 1) step(1); };
  el.onclick = (e) => {
    const c = e.target.className;
    if (c === 'pv') step(-1); else if (c === 'nx') step(1); else if (e.target === el || c === 'x') close();
  };
  let x0 = null;
  el.ontouchstart = (e) => { x0 = e.touches[0].clientX; };
  el.ontouchend = (e) => {
    if (x0 === null || list.length < 2) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1);
  };
  document.addEventListener('keydown', key);
  draw(); document.body.appendChild(el);
}

// ---------- Anmeldung ----------
const errText = (e) => {
  const m = e.message || '';
  if (/Invalid login/i.test(m)) return 'Email or password is incorrect.';
  if (/not confirmed/i.test(m)) return 'Please confirm your email first.';
  if (/already registered/i.test(m)) return 'This email is already registered.';
  if (/Database error/i.test(m)) return 'That username is probably already taken.';
  if (/least \d+ char/i.test(m)) return 'Password is too short (at least 8 characters).';
  return m;
};
async function doLogin() {
  const email = $('#em').value.trim(), password = $('#pw').value;
  if (!email || !password) return setMsg('Please enter your email and password.');
  $('#go').disabled = true; setMsg('');
  let signedIn = false;
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    signedIn = true; S.user = data.user;
    await withTimeout(loadAll(), 8000);
    go('main', 'explore');
  } catch (e) {
    if (signedIn) return location.reload();   // Sitzung steht: Seite sauber neu aufbauen
    setMsg(errText(e));
  } finally { const b = $('#go'); if (b) b.disabled = false; }
}
async function doRegister() {
  const username = $('#un').value.trim().toLowerCase(), name = $('#dn').value.trim();
  const email = $('#em').value.trim(), password = $('#pw').value;
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return setMsg('Username: 3 to 20 characters, only a-z, 0-9 and _.');
  if (!email) return setMsg('Please enter your email.');
  if (password.length < 8) return setMsg('Password needs at least 8 characters.');
  $('#go').disabled = true;
  const { data, error } = await sb.auth.signUp({ email, password, options: {
    data: { username, display_name: name || username },
    emailRedirectTo: location.origin + location.pathname } });
  $('#go').disabled = false;
  if (error) return setMsg(errText(error));
  if (data.session) { S.user = data.user; await loadAll(); go('main', 'explore'); }
  else setMsg('Almost done! We sent you a confirmation email. Click the link, then log in.', true);
}
async function forgot() {
  const email = $('#em').value.trim();
  if (!email) return setMsg('Enter your email above and we will send you a link.');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  setMsg(error ? errText(error) : 'If that email exists, a link is on its way.', !error);
}
async function setNewPw() {
  const pw = $('#pw').value;
  if (pw.length < 8) return setMsg('At least 8 characters.');
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) return setMsg(errText(error));
  toast('Password changed'); S.user = (await sb.auth.getUser()).data.user; await loadAll(); go('main', 'explore');
}
async function logout() { await sb.auth.signOut(); S.user = null; S.profile = null; S.visits = []; S.photos = {}; S.mv = null; S.mode = 'login'; go('login'); }
async function deleteAccount() {
  if (!confirm('Permanently delete your account and all entries?')) return;
  if (!confirm('This cannot be undone. Really delete?')) return;
  const { error } = await sb.rpc('delete_my_account');
  if (error) return toast('Error: ' + error.message);
  await sb.auth.signOut(); S.user = null; S.visits = []; S.photos = {}; go('login'); toast('Account deleted');
}

// ---------- Navigations-Icons ----------
const NAV_MAP = ['.XXX..X.XXX.', '.XXXX.XXXXXX', '..XXX.XXXXX.', '...X..XXX.X.', '...XX.XX..XX', '....X.....X.'];
const NAV_DOTS = NAV_MAP.map((r, y) => [...r].map((c, x) =>
  c === 'X' ? `<circle class="d" cx="${1 + 2 * x}" cy="${7 + 2 * y}" r=".85"/>` : '').join('')).join('');
const NAV_G = {
  explore: NAV_DOTS,
  places: '<path d="M12 21.5s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11z"/><circle cx="12" cy="10.5" r="2.5"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
};
const navIcon = (id) => `<svg class="nav-ic" viewBox="0 0 24 24" aria-hidden="true"><g class="sh" transform="translate(1.6 1.6)">${NAV_G[id]}</g>${NAV_G[id]}</svg>`;

// ---------- Bildschirme ----------
function authScreen() {
  const reg = S.mode === 'register';
  return `<main><div class="hero"><img src="assets/logo_font_white.png" alt="nisoya99"><h1>Travels</h1>
    <p class="s">by nisoya99<br>Wherever the soul takes you.</p></div>
    <div class="seg"><button class="${reg ? '' : 'on'}" onclick="S.mode='login';S.notice='';render()">Log in</button>
    <button class="${reg ? 'on' : ''}" onclick="S.mode='register';S.notice='';render()">Sign up</button></div>
    ${reg ? `<label>Username</label><input id="un" autocapitalize="none" autocomplete="username" placeholder="e.g. your_username">
    <label>Display name</label><input id="dn" autocomplete="name" placeholder="e.g. Your Name">` : ''}
    <label>Email</label><input id="em" type="email" autocomplete="email" placeholder="you@example.com">
    <label>Password</label><input id="pw" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" placeholder="at least 8 characters">
    <p class="msg" id="msg">${esc(S.notice)}</p>
    <button class="btn" id="go" onclick="${reg ? 'doRegister()' : 'doLogin()'}">${reg ? 'Create account' : 'Log in'}</button>
    ${reg ? '<p class="s" style="margin-top:12px">Your entries are private by default.</p>'
          : '<button class="btn g" onclick="forgot()">Forgot password</button>'}</main>`;
}
function confirmedScreen() {
  const n = S.profile ? (S.profile.display_name || S.profile.username) : '';
  return `<main><div class="hero"><img src="assets/logo_font_white.png" alt="nisoya99"><h1>Email confirmed ✓</h1>
    <p class="s">Welcome${n ? ', ' + esc(n) : ''}! Your account is ready and you are logged in.</p></div>
    <button class="btn" onclick="go('main','explore')">Continue to Travels</button></main>`;
}
function recoverScreen() {
  return `<main><div class="hero"><h1>New password</h1></div><label>New password</label>
    <input id="pw" type="password" autocomplete="new-password" placeholder="at least 8 characters"><p class="msg" id="msg"></p>
    <button class="btn" onclick="setNewPw()">Save</button></main>`;
}
const avatarHTML = () => `<div class="av" onclick="go('main','profile')">${S.avatarUrl ? `<img src="${esc(S.avatarUrl)}" alt="">` : esc(initial())}</div>`;
const head = () => `<header><div class="logo">Travels<small>by <a class="ghost" href="https://nisoya99.com/" target="_blank" rel="noopener">nisoya99</a></small></div>${avatarHTML()}</header>`;
const navbar = () => {
  const t = (id, l) => `<button class="${S.tab === id && S.screen === 'main' ? 'on' : ''}" onclick="go('main','${id}')"><span class="ic">${navIcon(id)}</span>${l}</button>`;
  return `<nav>${t('explore', 'Explore')}${t('places', 'Places')}<button class="add" onclick="go('add')"><i>+</i>Add</button>${t('profile', 'Profile')}</nav>`;
};
const statsHTML = () => `<div class="stats">
  <div class="stat" onclick="openStat('countries')"><b>${countries().length}</b><span>Countries</span></div>
  <div class="stat" onclick="openStat('cities')"><b>${cityKeys().length}</b><span>Cities</span></div>
  <div class="stat" onclick="openStat('conts')"><b>${conts().length}/7</b><span>Continents</span></div></div>`;
const visitRow = (v, withNote) => `<div class="card" onclick="S.detail='${v.id}';go('detail')"><div class="row"><b>${esc(v.city)}</b><span class="stars">${starsTxt(v.rating)}</span></div>
  <p class="s">${esc(v.country)} · ${esc(range(v))}${v.companions ? ' · ' + esc(v.companions) : ''}</p>${withNote && v.note ? `<p class="s" style="font-style:italic;margin-top:8px">«${esc(v.note)}»</p>` : ''}</div>`;
const emptyHTML = '<div class="empty">No travels yet.<br>Tap + below and add your first city.</div>';

function explore() {
  return `<main><h1>Explore</h1><p class="s" style="margin-bottom:14px">Your travel summary</p>${statsHTML()}
    <h2>Map</h2>
    <div id="map"><canvas></canvas><div id="mk"></div>
      <div class="mz"><button aria-label="Zoom in" onclick="mapZoom(0.5)">+</button><button aria-label="Zoom out" onclick="mapZoom(2)">−</button></div></div>
    <div class="row" style="cursor:default;margin:22px 0 10px"><h2 style="margin:0">Recent visits</h2>${S.visits.length > 3 ? `<span class="s" style="cursor:pointer" onclick="go('main','places')">See all ›</span>` : ''}</div>
    ${S.visits.length ? S.visits.slice(0, 3).map((v) => visitRow(v)).join('') : emptyHTML}</main>`;
}
function places() {
  const by = {}; S.visits.forEach((v) => (by[v.country_code] ??= []).push(v));
  return `<main><h1>Places</h1><p class="s" style="margin-bottom:14px">All the countries and cities your soul has taken you</p>
    ${Object.keys(by).length ? Object.entries(by).map(([code, vs]) => `<div class="card">
      <div class="row" style="margin-bottom:8px;font-family:var(--hd);font-stretch:125%;font-size:17px" onclick="S.country='${code}';S.cfrom='places';go('country')">
        <span>${esc(vs[0].country)} <span class="s">· ${vs.length} ${vs.length > 1 ? 'visits' : 'visit'}</span></span><span>›</span></div>
      ${vs.map((v) => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)" onclick="S.detail='${v.id}';go('detail')">
        <span>${esc(v.city)}</span><span class="s">${esc(range(v))}</span></div>`).join('')}</div>`).join('') : emptyHTML}</main>`;
}
function backFromCountry() {
  if (S.cfrom === 'continent') go('cont'); else if (S.cfrom === 'stat') go('stat'); else go('main', 'places');
}
function countryScreen() {
  const vs = S.visits.filter((v) => v.country_code === S.country);
  if (!vs.length) return `<main><button class="tag" onclick="backFromCountry()">← Back</button><p class="s">No travels.</p></main>`;
  return `<main><button class="tag" onclick="backFromCountry()">← Back</button><h1>${esc(vs[0].country)}</h1>
    <p class="s" style="margin-bottom:14px">${esc(vs[0].continent)} · ${vs.length} ${vs.length > 1 ? 'visits' : 'visit'}</p>
    ${vs.map((v) => visitRow(v, true)).join('')}</main>`;
}
function contScreen() {
  const c = S.cont, vs = S.visits.filter((v) => v.continent === c);
  const cs = [...new Map(vs.map((v) => [v.country_code, v.country])).entries()];
  return `<main><button class="tag" onclick="go('stat')">← Continents</button><h1>${esc(c)}</h1>
    <p class="s" style="margin-bottom:14px">${cs.length} ${cs.length > 1 ? 'countries' : 'country'} · ${vs.length} ${vs.length > 1 ? 'visits' : 'visit'}</p>
    ${cs.map(([code, name]) => { const n = vs.filter((v) => v.country_code === code).length;
      return `<div class="card row" onclick="S.country='${code}';S.cfrom='continent';go('country')"><span>${esc(name)}</span><span class="s">${n} ${n > 1 ? 'visits' : 'visit'} ›</span></div>`; }).join('') || emptyHTML}</main>`;
}
function detailScreen() {
  const v = S.visits.find((x) => x.id === S.detail);
  if (!v) return `<main><button class="tag" onclick="go('main','places')">← Back</button></main>`;
  const ph = S.photos[v.id] || [], hl = (v.highlights || []).length;
  return `<main><button class="tag" onclick="go('main','places')">← Back</button>
    <div class="row" style="cursor:default;margin-bottom:6px"><h1 style="flex:1;min-width:0;margin:0;overflow-wrap:anywhere">${esc(v.city)}</h1>
      ${v.rating ? `<span class="stars-lg" role="img" aria-label="${v.rating} of 5 stars">${starsTxt(v.rating)}</span>` : ''}
      <span class="vis" role="img" aria-label="Visible to: ${esc(VIS[v.visibility])}" onclick="toast('Visible to: ${esc(VIS[v.visibility])}')">${VIS_ICON[v.visibility] || ''}</span></div>
    <p class="s">${esc(v.country)} · ${esc(range(v))}${v.companions ? ' · ' + esc(v.companions) : ''}</p>
    ${hl ? `<div style="margin-top:10px">${pills(v)}</div>` : ''}
    ${v.note || ph.length ? `<div class="card" style="margin-top:14px">
      ${v.note ? `<p class="s" style="font-style:italic;font-size:15px;color:var(--tx)">«${esc(v.note)}»</p>` : ''}
      ${ph.length ? `<div class="gallery" style="margin-top:${v.note ? '14px' : '0'}">${ph.map((p, i) => `<div class="ph" style="cursor:zoom-in" onclick="openPhoto('${v.id}',${i})"><img src="${esc(p.url)}" alt=""></div>`).join('')}</div>` : ''}</div>` : ''}
    <button class="btn" onclick="editVisit('${v.id}')">Edit visit</button>
    <button class="btn danger" onclick="delVisit('${v.id}')">Delete visit</button></main>`;
}
async function delVisit(id) {
  if (!confirm('Delete this visit?')) return;
  const { data: rows } = await sb.from('photos').select('path').eq('visit_id', id);
  const { error } = await sb.from('visits').delete().eq('id', id);
  if (error) return toast('Error: ' + error.message);
  if (rows && rows.length) sb.storage.from('photos').remove(rows.map((r) => r.path));
  delete S.photos[id];
  S.visits = S.visits.filter((v) => v.id !== id); go('main', 'places'); toast('Deleted');
}
function openStat(k) { S.stat = k; go('stat'); }
function statScreen() {
  const k = S.stat; let t, sub, list;
  if (k === 'countries') {
    t = 'Countries'; sub = countries().length + ' visited';
    list = countries().map((c) => { const n = S.visits.filter((v) => v.country_code === c).length;
      return `<div class="card row" onclick="S.country='${c}';S.cfrom='stat';go('country')"><span>${esc(countryName(c))}</span><span class="s">${n} ${n > 1 ? 'visits' : 'visit'} ›</span></div>`; }).join('');
  } else if (k === 'cities') {
    t = 'Cities'; sub = cityKeys().length + ' visited';
    list = [...new Map(S.visits.map((v) => [v.city + v.country_code, v])).values()].map((v) =>
      `<div class="card row" onclick="S.detail='${v.id}';go('detail')"><span>${esc(v.city)}</span><span class="s">${esc(v.country)} ›</span></div>`).join('');
  } else {
    t = 'Continents'; sub = conts().length + ' of 7 visited';
    list = ALL_CONTS.map((c) => { const cs = [...new Set(S.visits.filter((v) => v.continent === c).map((v) => v.country))];
      return `<div class="card" style="${cs.length ? '' : 'opacity:.45'}" ${cs.length ? `onclick="S.cont='${c}';go('cont')"` : ''}><div class="row" style="${cs.length ? '' : 'cursor:default'}"><b>${c}</b>
        <span class="s">${cs.length ? cs.length + (cs.length > 1 ? ' countries' : ' country') + ' ›' : 'not yet'}</span></div>
        ${cs.length ? `<p class="s" style="margin-top:6px">${cs.map(esc).join(' · ')}</p>` : ''}</div>`; }).join('');
  }
  return `<main><button class="tag" onclick="go('main',S.tab)">← Back</button><h1>${t}</h1><p class="s" style="margin-bottom:14px">${sub}</p>${list || emptyHTML}</main>`;
}

// ---------- Besuch erfassen ----------
async function searchCity(q) {
  const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(q));
  const j = await r.json();
  return (j.results || []).filter((x) => x.country_code);
}
let tmr;
function onCity(q) {
  S.draft.place = null; clearTimeout(tmr);
  const sg = $('#sg');
  if (q.trim().length < 2) { sg.innerHTML = ''; return; }
  tmr = setTimeout(async () => {
    try {
      S.sugs = await searchCity(q.trim());
      sg.innerHTML = S.sugs.length
        ? S.sugs.map((x, i) => `<div class="opt" onclick="pickCity(${i})">${esc(x.name)} <span class="s">· ${esc(x.admin1 ? x.admin1 + ', ' : '')}${esc(x.country)}</span></div>`).join('')
        : '<p class="s pad">Nothing found.</p>';
    } catch (e) { sg.innerHTML = '<p class="s pad">Search is not available right now.</p>'; }
  }, 300);
}
function pickCity(i) {
  const x = S.sugs[i];
  S.draft.place = { name: x.name, country: x.country || x.country_code, country_code: x.country_code, lat: x.latitude, lon: x.longitude, label: x.name + ', ' + (x.country || '') };
  $('#cq').value = S.draft.place.label; $('#sg').innerHTML = '';
}
const whoHTML = () => ['Solo', 'Partner', 'Friends', 'Family', 'Education', 'Business'].map((w) => `<button class="tag ${S.draft.who === w ? 'on' : ''}" onclick="S.draft.who='${w}';$('#who').innerHTML=whoHTML()">${w}</button>`).join('');
const starsIn = () => [1, 2, 3, 4, 5].map((i) => `<span onclick="S.draft.stars=${i};$('#stars').innerHTML=starsIn()">${i <= S.draft.stars ? '★' : '☆'}</span>`).join('');
const visHTML = () => Object.entries(VIS).map(([k, l]) => `<button class="tag ${S.draft.vis === k ? 'on' : ''}" onclick="S.draft.vis='${k}';$('#vis').innerHTML=visHTML()">${l}</button>`).join('');
const tagsHTML = () => S.draft.tags.map((t, i) => `<button class="tag on" onclick="rmTag(${i})">${esc(t)} ✕</button>`).join('');
function addTag(t) {
  t = t.replace(/,/g, '').trim(); const a = S.draft.tags;
  if (!t || a.length >= 5 || a.some((x) => x.toLowerCase() === t.toLowerCase())) return;
  a.push(t.slice(0, 25)); $('#hp').innerHTML = tagsHTML();
}
function rmTag(i) { S.draft.tags.splice(i, 1); $('#hp').innerHTML = tagsHTML(); }
const keptPhotos = () => S.draft.existing.filter((p) => !S.draft.removed.includes(p.id));
const pendingHTML = () => keptPhotos().map((p) => `<div class="ph"><img src="${esc(p.url)}" alt="">
  <button onclick="rmExisting('${p.id}')" aria-label="Remove photo">✕</button></div>`).join('')
  + S.draft.files.map((f, i) => `<div class="ph"><img src="${f.url}" alt="">
  <button onclick="rmPending(${i})" aria-label="Remove photo">✕</button></div>`).join('')
  + `<label class="ph add">+<input type="file" accept="image/*" multiple hidden onchange="pickPhotos([...this.files]);this.value=''"></label>`;
function pickPhotos(files) {
  const a = S.draft.files;
  files.filter((f) => f.type.startsWith('image/')).slice(0, Math.max(0, 12 - a.length - keptPhotos().length))
    .forEach((f) => a.push({ file: f, url: URL.createObjectURL(f) }));
  $('#pp').innerHTML = pendingHTML();
}
function rmPending(i) {
  URL.revokeObjectURL(S.draft.files[i].url); S.draft.files.splice(i, 1);
  $('#pp').innerHTML = pendingHTML();
}
function rmExisting(id) { S.draft.removed.push(id); $('#pp').innerHTML = pendingHTML(); }
function addScreen() {
  const d = S.draft;
  return `<div class="bar"><button onclick="cancelAdd()" aria-label="Close">✕</button><b>${S.editId ? 'Edit visit' : 'New visit'}</b><span></span></div><main>
    <label>City</label><input id="cq" autocomplete="off" placeholder="Type a city, e.g. Lis…" value="${esc(d.place ? d.place.label : '')}" oninput="onCity(this.value)"><div id="sg"></div>
    <div class="two"><div><label>From</label><input type="date" value="${d.from}" onchange="S.draft.from=this.value"></div>
    <div><label>To</label><input type="date" value="${d.to}" onchange="S.draft.to=this.value"></div></div>
    <label>Visible to</label><div id="vis" style="margin-top:6px">${visHTML()}</div>
    <label style="margin-top:8px">With whom?</label><div id="who" style="margin-top:6px">${whoHTML()}</div>
    <label style="margin-top:10px">How was it?</label><div class="stars-in" id="stars">${starsIn()}</div>
    <label>Highlights (up to 5)</label><div id="hp" style="margin-top:6px">${tagsHTML()}</div>
    <input maxlength="26" placeholder="Type your own highlight, then Enter" onkeydown="if(event.key==='Enter'){event.preventDefault();addTag(this.value);this.value=''}" oninput="if(this.value.endsWith(',')){addTag(this.value);this.value=''}">
    <div style="margin:-6px 0 12px">${['Food', 'Nature', 'Architecture', 'Nightlife', 'Affordable'].map((t) => `<button class="tag" onclick="addTag('${t}')">+ ${t}</button>`).join('')}</div>
    <label>Reflection</label><textarea rows="4" placeholder="What will you remember?" oninput="S.draft.note=this.value">${esc(d.note)}</textarea>
    <label>Photos</label>
    <div class="gallery" id="pp" style="margin:6px 0 14px">${pendingHTML()}</div>
    <button class="btn" id="save" onclick="saveVisit()">${S.editId ? 'Save changes' : 'Save visit'}</button></main>`;
}
async function saveVisit() {
  const d = S.draft;
  if (!d.place) return toast('Please pick a city from the list');
  if (d.from && d.to && d.to < d.from) return toast('The end date is before the start date');
  const btn = $('#save'); btn.disabled = true;
  const p = d.place, from = d.from || d.to || null, to = d.to || d.from || null;
  const row = {
    city: p.name, country: p.country, country_code: p.country_code, continent: CONT[p.country_code] || 'Unknown',
    lat: p.lat, lon: p.lon, visited_from: from, visited_to: to,
    rating: d.stars || null, companions: d.who, highlights: d.tags, note: d.note || null, visibility: d.vis,
  };
  const q = S.editId
    ? sb.from('visits').update(row).eq('id', S.editId)
    : sb.from('visits').insert(row);
  const { data, error } = await q.select().single();
  if (error) { btn.disabled = false; return toast('Error: ' + error.message); }
  let photoError = '';
  try {
    if (d.removed.length) {
      const gone = d.existing.filter((x) => d.removed.includes(x.id));
      const r = await sb.from('photos').delete().in('id', d.removed);
      if (r.error) throw r.error;
      sb.storage.from('photos').remove(gone.map((x) => x.path));
    }
    if (d.files.length) {
      btn.textContent = 'Uploading photos…';
      await uploadPhotos(data.id, d.files.map((x) => x.file));
    }
  } catch (e) { photoError = e.message || String(e); }
  clearFiles(d);
  delete S.photos[data.id];
  const msg = photoError ? 'Saved, but photos failed: ' + photoError : (S.editId ? 'Changes saved' : 'Saved');
  if (S.editId) {
    const i = S.visits.findIndex((x) => x.id === S.editId);
    if (i > -1) S.visits[i] = data;
    S.detail = S.editId; S.editId = null; S.draft = null;
    go('detail');
  } else {
    S.visits.unshift(data); S.draft = null; go('main', 'explore');
  }
  toast(msg);
}

// ---------- Profil ----------
async function saveProfile() {
  const username = $('#pu').value.trim().toLowerCase(), display_name = $('#pn').value.trim();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return toast('Username: 3 to 20 characters, a-z, 0-9, _');
  const { data, error } = await sb.from('profiles').update({ username, display_name }).eq('id', S.user.id).select();
  if (!error && (!data || !data.length)) return toast('Profile not found. Tap Retry.');
  if (error) return toast(/duplicate|unique/i.test(error.message) ? 'Username is taken' : 'Error: ' + error.message);
  await loadAll(); render(); toast('Profile saved');
}
function profile() {
  const p = S.profile || {};
  return `<main>${S.loadError ? `<div class="card"><b>Could not load your profile</b><p class="s" style="margin:6px 0">${esc(S.loadError)}</p><button class="btn g" onclick="retryLoad()">Retry</button></div>` : ''}
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:16px"><label class="av big" style="cursor:pointer">${S.avatarUrl ? `<img src="${esc(S.avatarUrl)}" alt="">` : esc(initial())}<input type="file" accept="image/*" hidden onchange="uploadAvatar(this.files[0])"></label>
    <div><h1 style="font-size:22px;margin:0">${esc(p.display_name || p.username || '')}</h1><p class="s">@${esc(p.username || '')}</p><p class="s">tap to change photo</p>${S.avatarErr ? `<p class="s" style="color:#e8a0a0">Photo could not be loaded: ${esc(S.avatarErr)} <span style="text-decoration:underline;cursor:pointer" onclick="retryLoad()">Retry</span></p>` : ''}</div></div>
    <h2 style="margin-top:6px">Summary</h2>${statsHTML()}
    <h2>Edit profile</h2><div class="card"><label>Display name</label><input id="pn" value="${esc(p.display_name || '')}">
    <label>Username</label><input id="pu" autocapitalize="none" value="${esc(p.username || '')}">
    <label>Email</label><input value="${esc(S.user ? S.user.email : '')}" disabled>
    <button class="btn" onclick="saveProfile()">Save profile</button></div>
    <button class="btn g" onclick="logout()">Log out</button>
    <button class="btn danger" onclick="deleteAccount()">Delete account</button></main>`;
}

// ---------- Weltkarte (Punkte, Zahlen, Zoom) ----------
const MW = 360, MH = 144, MINW = 0.4;   // MINW: staerkster Zoom (Grad Breite)          // Welt in Grad: x = Laenge + 180, y = 84 - Breite
const MAP = { el: null, cv: null, ctx: null, mkEl: null, W: 1, H: 1, dpr: 1, v: null, grid: null, cities: [], cl: [], cw: 0, raf: 0, anim: 0, ptrs: new Map(), moved: false, sx: 0, sy: 0 };
function landGrid() {
  if (MAP.grid) return MAP.grid;
  const g = new Uint8Array(LAND.w * LAND.h); let i = 0, on = 0;
  for (const n of LAND.rle.split(',')) { const k = parseInt(n, 36); if (on) g.fill(1, i, i + k); i += k; on ^= 1; }
  return (MAP.grid = g);
}
function mapSize() {
  const el = MAP.el;
  MAP.W = el.clientWidth || 1; MAP.H = el.clientHeight || 1; MAP.dpr = window.devicePixelRatio || 1;
  MAP.cv.width = Math.round(MAP.W * MAP.dpr); MAP.cv.height = Math.round(MAP.H * MAP.dpr);
}
function clampView(v) {
  v.w = Math.min(MW, Math.max(MINW, v.w));
  const h = v.w * MAP.H / MAP.W;
  v.x = Math.max(0, Math.min(MW - v.w, v.x)); v.y = Math.max(0, Math.min(MH - h, v.y));
}
function mapCities() {
  const m = new Map();
  S.visits.forEach((v) => {
    if (v.lat == null || v.lon == null) return;
    const k = v.city + '|' + v.country_code;
    if (!m.has(k)) m.set(k, { id: v.id, city: v.city, X: v.lon + 180, Y: Math.min(MH - 1, 84 - v.lat) });
  });
  MAP.cities = [...m.values()];
}
// Nahe Staedte werden zu einer Zahl zusammengefasst (Anzahl verschiedener Staedte)
function mapCluster() {
  const v = MAP.v, k = MAP.W / v.w, thr = v.w < 12 ? 20 : 34, cs = [];
  MAP.cities.forEach((c) => {
    const x = c.X * k, y = c.Y * k;
    let t = cs.find((q) => Math.hypot(q.x / q.m.length - x, q.y / q.m.length - y) < thr);
    if (!t) { t = { x: 0, y: 0, m: [] }; cs.push(t); }
    t.x += x; t.y += y; t.m.push(c);
  });
  MAP.cl = cs.map((q) => ({ X: q.x / q.m.length / k, Y: q.y / q.m.length / k, m: q.m }));
  MAP.cw = v.w;
  MAP.mkEl.innerHTML = MAP.cl.map((c, i) => c.m.length > 1
    ? `<button class="mk c" data-i="${i}" aria-label="${c.m.length} cities">${c.m.length}</button>`
    : `<button class="mk s" data-i="${i}"><i></i><span>${esc(c.m[0].city)}</span></button>`).join('');
}
function mapPlace() {
  const v = MAP.v, k = MAP.W / v.w;
  MAP.mkEl.childNodes.forEach((b) => {
    const c = MAP.cl[+b.dataset.i]; if (!c) return;
    b.style.transform = `translate(${((c.X - v.x) * k).toFixed(1)}px,${((c.Y - v.y) * k).toFixed(1)}px)`;
  });
}
function mapDots() {
  const { ctx, W, H, dpr, v } = MAP, g = landGrid(), k = W / v.w;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  let st = 1; while (st * 0.5 * k < 4.6 && st < 16) st *= 2;      // Zellen pro Punkt
  const sp = st * 0.5 * k, r = Math.max(1, Math.min(2.6, sp * 0.3));
  if (sp >= 7) {   // staerker als das Datenraster: Punkte im festen Pixelabstand abtasten
    const dd = 7 / k;
    ctx.fillStyle = '#4a4a4a'; ctx.beginPath();
    for (let y = Math.floor(v.y / dd) * dd; y < v.y + H / k; y += dd) for (let x = Math.floor(v.x / dd) * dd; x < v.x + v.w; x += dd) {
      const cx = Math.floor(x * 2), cy = Math.floor(y * 2);
      if (cx < 0 || cy < 0 || cx >= LAND.w || cy >= LAND.h || !g[cy * LAND.w + cx]) continue;
      const px = (x - v.x) * k, py = (y - v.y) * k; ctx.moveTo(px + 2, py); ctx.arc(px, py, 2, 0, 6.2832);
    }
    ctx.fill(); return;
  }
  const c0 = Math.max(0, Math.floor(v.x * 2 / st)), c1 = Math.min(Math.ceil(LAND.w / st) - 1, Math.floor((v.x + v.w) * 2 / st));
  const r0 = Math.max(0, Math.floor(v.y * 2 / st)), r1 = Math.min(Math.ceil(LAND.h / st) - 1, Math.floor((v.y + H / k) * 2 / st));
  ctx.fillStyle = '#4a4a4a'; ctx.beginPath();
  for (let br = r0; br <= r1; br++) for (let bc = c0; bc <= c1; bc++) {
    let n = 0, t = 0;
    for (let y = br * st; y < Math.min(LAND.h, br * st + st); y++) for (let x = bc * st; x < Math.min(LAND.w, bc * st + st); x++) { t++; n += g[y * LAND.w + x]; }
    if (!t || n / t < 0.3) continue;
    const px = ((bc * st + st / 2) * 0.5 - v.x) * k, py = ((br * st + st / 2) * 0.5 - v.y) * k;
    ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, 6.2832);
  }
  ctx.fill();
}
function mapDraw(force) {
  if (!MAP.el || !document.body.contains(MAP.el)) return;
  clampView(MAP.v);
  if (force || Math.abs(MAP.v.w - MAP.cw) > MAP.cw * 0.002) mapCluster();
  mapDots(); mapPlace();
}
const mapQueue = () => { if (!MAP.raf) MAP.raf = requestAnimationFrame(() => { MAP.raf = 0; mapDraw(); }); };
function mapZoomAt(f, px, py) {
  const v = MAP.v, k = MAP.W / v.w, ux = v.x + px / k, uy = v.y + py / k;
  const nw = Math.min(MW, Math.max(MINW, v.w * f)), nk = MAP.W / nw;
  v.w = nw; v.x = ux - px / nk; v.y = uy - py / nk;
}
function mapAnim(to) {
  cancelAnimationFrame(MAP.anim);
  const v = MAP.v, a = { x: v.x, y: v.y, w: v.w }, t0 = performance.now();
  (function f(t) {
    const k = Math.min(1, (t - t0) / 350), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    v.x = a.x + (to.x - a.x) * e; v.y = a.y + (to.y - a.y) * e; v.w = a.w + (to.w - a.w) * e;
    mapDraw(); if (k < 1) MAP.anim = requestAnimationFrame(f);
  })(t0);
}
function mapZoom(f) {
  const v = MAP.v, hh = MAP.H / MAP.W, nw = Math.min(MW, Math.max(MINW, v.w * f));
  mapAnim({ x: v.x + v.w / 2 - nw / 2, y: v.y + v.w * hh / 2 - nw * hh / 2, w: nw });
}
// Zoomt so, dass alle Staedte des Kreises gleichzeitig im Fenster zu sehen sind
function mapFocus(c) {
  const v = MAP.v, hh = MAP.H / MAP.W, xs = c.m.map((q) => q.X), ys = c.m.map((q) => q.Y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (Math.hypot(x1 - x0, y1 - y0) < 0.02) return mapPick(c);            // alle am selben Ort: Liste
  let nw = Math.max(1, (x1 - x0) * 1.6, (y1 - y0) * 1.6 / hh);
  if (nw >= v.w * 0.95) {   // schon alles im Bild, aber noch zusammengefasst: tiefer zoomen oder Liste
    let dmin = Infinity;
    for (let a = 0; a < c.m.length; a++) for (let b = a + 1; b < c.m.length; b++)
      dmin = Math.min(dmin, Math.hypot(c.m[a].X - c.m[b].X, c.m[a].Y - c.m[b].Y));
    nw = Math.max(MINW, dmin * MAP.W / 30);
    if (dmin < 0.02 || nw >= v.w * 0.7) return mapPick(c);
  }
  mapAnim({ x: (x0 + x1) / 2 - nw / 2, y: (y0 + y1) / 2 - nw * hh / 2, w: nw });
}
function mapPick(c) {
  const old = MAP.el.querySelector('.mpick'); if (old) old.remove();
  const d = document.createElement('div'); d.className = 'mpick';
  d.innerHTML = c.m.map((q, i) => `<button data-i="${i}">${esc(q.city)}</button>`).join('') + '<button class="x" data-i="x" aria-label="Close">✕</button>';
  d.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.i === 'x') return d.remove();
    S.detail = c.m[+b.dataset.i].id; go('detail');
  };
  MAP.el.appendChild(d);
}
function initMap() {
  const el = $('#map'); if (!el) return;
  Object.assign(MAP, { el, cv: el.querySelector('canvas'), mkEl: $('#mk'), cw: 0 });
  MAP.ctx = MAP.cv.getContext('2d'); MAP.ptrs.clear(); cancelAnimationFrame(MAP.anim);
  MAP.v = S.mv = S.mv || { x: 0, y: 0, w: MW };
  mapSize(); mapCities();
  el.onpointerdown = (e) => {
    if (e.target.closest('.mz, .mpick')) return;
    cancelAnimationFrame(MAP.anim);
    MAP.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (MAP.ptrs.size === 1) { MAP.moved = false; MAP.sx = e.clientX; MAP.sy = e.clientY; } else MAP.moved = true;
  };
  el.onpointermove = (e) => {
    const p = MAP.ptrs.get(e.pointerId); if (!p) return;
    const v = MAP.v, k = MAP.W / v.w, r = el.getBoundingClientRect();
    if (MAP.ptrs.size === 1) {
      if (!MAP.moved && Math.hypot(e.clientX - MAP.sx, e.clientY - MAP.sy) > 6) { MAP.moved = true; try { el.setPointerCapture(e.pointerId); } catch (_) {} }
      if (MAP.moved) { v.x -= (e.clientX - p.x) / k; v.y -= (e.clientY - p.y) / k; }
    } else if (MAP.ptrs.size === 2) {
      const o = [...MAP.ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      v.x -= ((e.clientX + o.x) / 2 - (p.x + o.x) / 2) / k; v.y -= ((e.clientY + o.y) / 2 - (p.y + o.y) / 2) / k;
      if (d0 > 0 && d1 > 0) mapZoomAt(d0 / d1, (e.clientX + o.x) / 2 - r.left, (e.clientY + o.y) / 2 - r.top);
    }
    p.x = e.clientX; p.y = e.clientY; mapQueue();
  };
  el.onpointerup = el.onpointercancel = (e) => { MAP.ptrs.delete(e.pointerId); };
  el.addEventListener('wheel', (e) => {
    e.preventDefault(); const r = el.getBoundingClientRect();
    mapZoomAt(e.deltaY > 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top); mapQueue();
  }, { passive: false });
  MAP.mkEl.onclick = (e) => {
    const b = e.target.closest('.mk'); if (!b || MAP.moved) return;
    const c = MAP.cl[+b.dataset.i]; if (!c) return;
    if (c.m.length === 1) { S.detail = c.m[0].id; go('detail'); } else mapFocus(c);
  };
  mapDraw(true);
}
window.addEventListener('resize', () => { if (MAP.el && document.body.contains(MAP.el)) { mapSize(); mapDraw(true); } });

// ---------- Anzeige ----------
function render() {
  const s = S.screen; let h = '';
  if (s === 'login') h = authScreen();
  else if (s === 'recover') h = recoverScreen();
  else if (s === 'confirmed') h = confirmedScreen();
  else if (s === 'add') h = addScreen();
  else {
    const body = s === 'detail' ? detailScreen() : s === 'country' ? countryScreen() : s === 'stat' ? statScreen() : s === 'cont' ? contScreen()
      : S.tab === 'explore' ? explore() : S.tab === 'places' ? places() : profile();
    h = head() + body + navbar();
  }
  $('#app').innerHTML = h;
  if ($('#map')) initMap();
}
function hideSplash() {
  const sp = $('#splash'); if (!sp) return;
  sp.classList.add('out'); setTimeout(() => sp.remove(), 500);
}
sb.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') { S.screen = 'recover'; render(); hideSplash(); }
  if (event === 'SIGNED_OUT' && S.screen !== 'login') { S.user = null; S.screen = 'login'; render(); }
});

document.addEventListener('visibilitychange', () => {
  if (!S.user) return;
  if (document.visibilityState === 'visible') sb.auth.startAutoRefresh();
  else sb.auth.stopAutoRefresh();
});

async function boot() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const t0 = Date.now();
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session) { S.user = session.user; await loadAll(); }
    if (AUTH_HASH || AUTH_QS) history.replaceState(null, '', location.pathname);
  } catch (e) { console.error(e); }
  setTimeout(() => {
    if (S.screen === 'boot') S.screen = S.user ? (URL_CONFIRMED ? 'confirmed' : 'main') : 'login';
    render(); hideSplash();
  }, Math.max(0, 1700 - (Date.now() - t0)));
}
boot();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
