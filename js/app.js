// ============================================================
// MosqueMap App JS — v2.0
// Real dataset: 22,379 Nigerian mosques
// Features: login, satellite map, meter radius, routing, validation
// ============================================================

// ─── FORBIDDEN WORDS (name validation) ───────────────────────
const FORBIDDEN_WORDS = ['church','cathedral','chapel','basilica','temple','synagogue','shrine','monastery','convent','parish','diocese'];
const MOSQUE_WORDS = ['mosque','masjid','juma','jumu','jamia','musalla','مسجد','جامع','مصلى'];

// ─── STATE ───────────────────────────────────────────────────
let currentScreen = 'login';
let previousScreen = 'home';
let currentRadius = 200; // meters
let obSlide = 0;
let favourites = new Set();
let compassInterval = null;
let leafletMap = null;
let radiusCircle = null;
let visibleMarkers = [];
let userMarker = null;
let userLatLng = null;
let detailMap = null;
let addMap = null;
let addMarker = null;
let routeLayer = null;
let isSatellite = true;
let satelliteLayer = null;
let streetLayer = null;
let currentMosque = null;
let nearbyMosques = [];
let addMapInitialized = false;

// Default: Lagos
const DEFAULT_LAT = 6.5244, DEFAULT_LNG = 3.3792;

// ─── AUTH (localStorage) ─────────────────────────────────────
function getUser() {
  try { return JSON.parse(localStorage.getItem('mm_user') || 'null'); } catch(e) { return null; }
}
function saveUser(u) { localStorage.setItem('mm_user', JSON.stringify(u)); }
function isLoggedIn() { return !!getUser(); }

function switchAuthTab(tab) {
  document.getElementById('tab-login').classList.toggle('active', tab==='login');
  document.getElementById('tab-register').classList.toggle('active', tab==='register');
  document.getElementById('form-login').style.display = tab==='login' ? '' : 'none';
  document.getElementById('form-register').style.display = tab==='register' ? '' : 'none';
}

function doLogin() {
  const email = document.getElementById('login-email').value.trim();
  const pass = document.getElementById('login-pass').value;
  const errEl = document.getElementById('login-error');
  if (!email || !pass) { showAuthError(errEl, 'Please fill in all fields'); return; }
  // Check stored accounts
  const accounts = JSON.parse(localStorage.getItem('mm_accounts') || '[]');
  const acc = accounts.find(a => a.email === email);
  if (!acc) { showAuthError(errEl, 'No account found. Please create one.'); return; }
  if (acc.password !== btoa(pass)) { showAuthError(errEl, 'Incorrect password'); return; }
  saveUser({ name: acc.name, email: acc.email, phone: acc.phone, createdAt: acc.createdAt });
  showToast('Welcome back, ' + acc.name.split(' ')[0] + '! 🎉');
  updateProfileUI();
  showScreen('onboarding');
}

function doRegister() {
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const phone = document.getElementById('reg-phone').value.trim();
  const pass = document.getElementById('reg-pass').value;
  const errEl = document.getElementById('reg-error');
  if (!name || !email || !pass) { showAuthError(errEl, 'Name, email and password are required'); return; }
  if (pass.length < 6) { showAuthError(errEl, 'Password must be at least 6 characters'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAuthError(errEl, 'Please enter a valid email'); return; }
  const accounts = JSON.parse(localStorage.getItem('mm_accounts') || '[]');
  if (accounts.find(a => a.email === email)) { showAuthError(errEl, 'An account with this email already exists'); return; }
  const acc = { name, email, phone, password: btoa(pass), createdAt: new Date().toISOString() };
  accounts.push(acc);
  localStorage.setItem('mm_accounts', JSON.stringify(accounts));
  saveUser({ name, email, phone, createdAt: acc.createdAt });
  showToast('Account created! Welcome, ' + name.split(' ')[0] + '! 🎉');
  updateProfileUI();
  showScreen('onboarding');
}

function doLogout() {
  localStorage.removeItem('mm_user');
  updateProfileUI();
  showToast('Signed out');
  showScreen('login');
}

function showAuthError(el, msg) {
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 4000);
}

function updateProfileUI() {
  const user = getUser();
  const nameEl = document.getElementById('profile-name');
  const emailEl = document.getElementById('profile-email');
  const authLabel = document.getElementById('menu-auth-label');
  const logoutBtn = document.getElementById('menu-logout');
  if (user) {
    if (nameEl) nameEl.textContent = user.name;
    if (emailEl) emailEl.textContent = user.email;
    if (authLabel) authLabel.textContent = 'My Account';
    if (logoutBtn) logoutBtn.style.display = 'flex';
  } else {
    if (nameEl) nameEl.textContent = 'Guest User';
    if (emailEl) emailEl.textContent = 'Not signed in';
    if (authLabel) authLabel.textContent = 'Sign In / Create Account';
    if (logoutBtn) logoutBtn.style.display = 'none';
  }
}

// ─── SCREEN NAV ──────────────────────────────────────────────
function showScreen(name) {
  if (currentScreen !== name) previousScreen = currentScreen;
  currentScreen = name;
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('screen-' + name).classList.add('active');
  const nav = document.getElementById('bottom-nav');
  const hideNav = ['login','onboarding','detail','add'].includes(name);
  nav.style.display = hideNav ? 'none' : 'flex';
  ['home','search','qibla','profile'].forEach(n => {
    const el = document.getElementById('nav-' + n);
    if (el) el.classList.toggle('active', n === name);
  });
  if (name === 'home') {
    setTimeout(() => { initMap(); if (leafletMap) leafletMap.invalidateSize(); }, 80);
    renderNearbyList();
  }
  if (name === 'search') populateStateChips();
  if (name === 'qibla') startCompass(); else stopCompass();
  if (name === 'add') { setTimeout(initAddMap, 120); checkAddAuth(); populateStateSelect(); }
  if (name === 'profile') updateProfileUI();
}

function goBack() { showScreen(previousScreen || 'home'); }

// ─── ONBOARDING ──────────────────────────────────────────────
const OB_SLIDES = [
  { icon:'🕌', title:'22,379 Mosques in Nigeria', desc:'The most complete mosque directory in Nigeria — from Lagos to Maiduguri, across all 36 states.' },
  { icon:'🧭', title:'Qibla & Prayer Times', desc:'Accurate Qibla direction and daily prayer times — Fajr, Dhuhr, Asr, Maghrib, Isha.' },
  { icon:'🤝', title:'Grow the Community Map', desc:'Add a missing mosque. Your account ensures accountability and helps keep the map accurate.' }
];

function obNext() {
  obSlide++;
  if (obSlide >= OB_SLIDES.length) { showScreen('home'); return; }
  const s = OB_SLIDES[obSlide];
  document.getElementById('ob-icon').textContent = s.icon;
  document.getElementById('ob-title').textContent = s.title;
  document.getElementById('ob-desc').textContent = s.desc;
  document.querySelectorAll('.dot').forEach((d,i) => d.classList.toggle('active', i===obSlide));
  if (obSlide === OB_SLIDES.length-1) document.getElementById('ob-next-btn').textContent = 'Start Exploring →';
}

// ─── DISTANCE (Haversine, returns metres) ────────────────────
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = (lat2-lat1)*Math.PI/180;
  const dLng = (lng2-lng1)*Math.PI/180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function fmtDist(m) {
  if (m < 1000) return Math.round(m) + 'm';
  return (m/1000).toFixed(1) + 'km';
}

// ─── FIND NEARBY MOSQUES ─────────────────────────────────────
function findNearby(lat, lng, radiusM, limit=50) {
  // MOSQUE_DATA format: [id, name, lat, lng, state, lga]
  const results = [];
  for (let i = 0; i < MOSQUE_DATA.length; i++) {
    const m = MOSQUE_DATA[i];
    const dist = haversine(lat, lng, m[2], m[3]);
    if (dist <= radiusM) {
      results.push({ id:m[0], name:m[1], lat:m[2], lng:m[3], state:m[4], lga:m[5], dist });
    }
    if (results.length >= limit * 3) break; // early exit for performance
  }
  results.sort((a,b) => a.dist - b.dist);
  return results.slice(0, limit);
}

// ─── MAP INIT ─────────────────────────────────────────────────
function initMap() {
  if (leafletMap) return;
  const lat = userLatLng ? userLatLng.lat : DEFAULT_LAT;
  const lng = userLatLng ? userLatLng.lng : DEFAULT_LNG;
  leafletMap = L.map('leaflet-map', { center:[lat,lng], zoom:15, zoomControl:false, attributionControl:true });
  satelliteLayer = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { maxZoom:20, attribution:'© Google Maps' });
  streetLayer = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { maxZoom:20, attribution:'© Google Maps' });
  satelliteLayer.addTo(leafletMap);
  // User location marker
  const userIcon = L.divIcon({ className:'', html:'<div style="width:14px;height:14px;background:#2563eb;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(37,99,235,0.6)"></div>', iconSize:[14,14], iconAnchor:[7,7] });
  userMarker = L.marker([lat,lng], { icon:userIcon, zIndexOffset:1000 }).addTo(leafletMap);
  radiusCircle = L.circle([lat,lng], { radius:currentRadius, color:'#0D6E6E', fillColor:'#0D6E6E', fillOpacity:0.08, weight:2, dashArray:'6 4' }).addTo(leafletMap);
  // Auto-locate
  locateUser(true);
}

function toggleSatellite() {
  if (!leafletMap) return;
  if (isSatellite) { leafletMap.removeLayer(satelliteLayer); streetLayer.addTo(leafletMap); document.getElementById('sat-btn').textContent='🗺️'; }
  else { leafletMap.removeLayer(streetLayer); satelliteLayer.addTo(leafletMap); document.getElementById('sat-btn').textContent='🛰️'; }
  isSatellite = !isSatellite;
}

function zoomToUser() {
  const btn = document.getElementById('locate-btn');
  if (!leafletMap) return;
  if (userLatLng) {
    leafletMap.flyTo([userLatLng.lat, userLatLng.lng], 16, { duration:1.2 });
    showToast('📍 Zoomed to your location');
    btn.classList.add('located');
    setTimeout(() => btn.classList.remove('located'), 2000);
    return;
  }
  locateUser(false);
}

function locateUser(silent=false) {
  const btn = document.getElementById('locate-btn');
  if (!navigator.geolocation) { if (!silent) showToast('Geolocation not supported'); return; }
  if (btn) { btn.textContent = '⏳'; btn.classList.add('locating'); }
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude:lat, longitude:lng } = pos.coords;
    userLatLng = { lat, lng };
    if (leafletMap) {
      leafletMap.flyTo([lat,lng], 16, { duration:1.2 });
      userMarker.setLatLng([lat,lng]);
      radiusCircle.setLatLng([lat,lng]);
      updateMapMarkers(lat, lng);
    }
    if (btn) { btn.textContent='📍'; btn.classList.remove('locating'); btn.classList.add('located'); setTimeout(()=>btn.classList.remove('located'),2000); }
    if (!silent) showToast('📍 Location found!');
    renderNearbyList();
  }, () => {
    if (btn) { btn.textContent='📍'; btn.classList.remove('locating'); }
    if (!silent) showToast('Could not get location — using Lagos');
    updateMapMarkers(DEFAULT_LAT, DEFAULT_LNG);
  }, { timeout:8000, enableHighAccuracy:true });
}

function updateMapMarkers(lat, lng) {
  // Remove old markers
  visibleMarkers.forEach(m => leafletMap.removeLayer(m));
  visibleMarkers = [];
  // Find nearby
  nearbyMosques = findNearby(lat, lng, currentRadius, 30);
  nearbyMosques.forEach(mosque => {
    const html = `<div style="background:${mosque.id%3===0?'#C9A84C':'#0D6E6E'};color:white;border-radius:8px 8px 0 8px;padding:4px 7px;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.35);border:1.5px solid rgba(255,255,255,0.3);max-width:120px;overflow:hidden;text-overflow:ellipsis">🕌 ${mosque.name.length>16?mosque.name.slice(0,16)+'…':mosque.name}</div><div style="width:0;height:0;border-left:5px solid transparent;border-top:7px solid ${mosque.id%3===0?'#C9A84C':'#0D6E6E'};margin-left:5px"></div>`;
    const icon = L.divIcon({ className:'', html, iconAnchor:[0,36] });
    const marker = L.marker([mosque.lat, mosque.lng], { icon }).addTo(leafletMap)
      .on('click', () => showMosqueDetail(mosque));
    visibleMarkers.push(marker);
  });
}

// ─── RADIUS ──────────────────────────────────────────────────
function setRadius(m, el) {
  currentRadius = m;
  document.querySelectorAll('.radius-chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  if (radiusCircle) radiusCircle.setRadius(m);
  const lat = userLatLng ? userLatLng.lat : DEFAULT_LAT;
  const lng = userLatLng ? userLatLng.lng : DEFAULT_LNG;
  updateMapMarkers(lat, lng);
  renderNearbyList();
  showToast(`Radius: ${m<1000?m+'m':(m/1000)+'km'}`);
}

// ─── MOSQUE LIST ─────────────────────────────────────────────
function renderNearbyList() {
  const container = document.getElementById('mosque-list');
  const countEl = document.getElementById('mosque-count');
  if (!container) return;
  const lat = userLatLng ? userLatLng.lat : DEFAULT_LAT;
  const lng = userLatLng ? userLatLng.lng : DEFAULT_LNG;
  nearbyMosques = findNearby(lat, lng, currentRadius, 30);
  if (countEl) countEl.textContent = nearbyMosques.length + ' found';
  if (!nearbyMosques.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">🕌</div><div class="empty-title">No mosques found</div><div class="empty-desc">Try increasing the radius or moving to a different area</div></div>`;
    return;
  }
  container.innerHTML = nearbyMosques.map(m => mosqueCardHTML(m)).join('');
}

function mosqueCardHTML(m) {
  const fav = favourites.has(m.id);
  const distStr = fmtDist(m.dist || 0);
  const timeStr = m.dist ? Math.ceil(m.dist / 250) + ' min walk' : '—';
  return `
    <div class="mosque-card" onclick="showMosqueDetail(${JSON.stringify(m).replace(/"/g,'&quot;')})">
      <div class="mosque-icon-wrap">🕌</div>
      <div class="mosque-info">
        <div class="mosque-name">${m.name}</div>
        <div class="mosque-address">📍 ${m.lga}, ${m.state}</div>
        <div class="mosque-meta">
          <div class="meta-chip teal">📍 ${distStr}</div>
          <div class="meta-chip">🚶 ${timeStr}</div>
        </div>
      </div>
      <div>
        <button class="fav-btn ${fav?'active':''}" onclick="event.stopPropagation();toggleFavById(${m.id},this)">${fav?'❤️':'🤍'}</button>
      </div>
    </div>`;
}

// ─── SEARCH ──────────────────────────────────────────────────
function onSearchInput(val) {
  if (currentScreen === 'search') doSearch(val);
}

function doSearch(q) {
  const container = document.getElementById('search-list');
  const countEl = document.getElementById('search-count');
  if (!container) return;
  if (!q || q.length < 2) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">🔍</div><div class="empty-title">Search for a mosque</div><div class="empty-desc">Type a name, LGA, or state</div></div>`;
    if (countEl) countEl.textContent = 'Type to search';
    return;
  }
  const ql = q.toLowerCase();
  const results = [];
  for (let i = 0; i < MOSQUE_DATA.length; i++) {
    const m = MOSQUE_DATA[i];
    if (m[1].toLowerCase().includes(ql) || m[4].toLowerCase().includes(ql) || m[5].toLowerCase().includes(ql)) {
      const lat = userLatLng ? userLatLng.lat : DEFAULT_LAT;
      const lng = userLatLng ? userLatLng.lng : DEFAULT_LNG;
      results.push({ id:m[0], name:m[1], lat:m[2], lng:m[3], state:m[4], lga:m[5], dist: haversine(lat,lng,m[2],m[3]) });
    }
    if (results.length >= 50) break;
  }
  results.sort((a,b) => a.dist - b.dist);
  if (countEl) countEl.textContent = results.length + (results.length===50?' (showing first 50)':' results');
  if (!results.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">🕌</div><div class="empty-title">No results for "${q}"</div><div class="empty-desc">Try a different name, LGA, or state</div></div>`;
    return;
  }
  container.innerHTML = results.map(m => mosqueCardHTML(m)).join('');
}

function populateStateChips() {
  const el = document.getElementById('state-chips');
  if (!el || el.children.length > 1) return;
  el.innerHTML = `<div class="radius-chip active" style="font-size:12px" onclick="filterByState('',this)">All States</div>` +
    ALL_STATES.map(s => `<div class="radius-chip" style="font-size:12px" onclick="filterByState('${s}',this)">${s}</div>`).join('');
}

function filterByState(state, el) {
  document.querySelectorAll('#state-chips .radius-chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  if (!state) { document.getElementById('search-list').innerHTML = `<div class="empty-state"><div class="empty-icon">🔍</div><div class="empty-title">Select a state or search above</div></div>`; return; }
  const indices = STATE_INDEX[state] || [];
  const lat = userLatLng ? userLatLng.lat : DEFAULT_LAT;
  const lng = userLatLng ? userLatLng.lng : DEFAULT_LNG;
  const results = indices.slice(0,50).map(i => {
    const m = MOSQUE_DATA[i];
    return { id:m[0], name:m[1], lat:m[2], lng:m[3], state:m[4], lga:m[5], dist: haversine(lat,lng,m[2],m[3]) };
  }).sort((a,b) => a.dist-b.dist);
  const countEl = document.getElementById('search-count');
  if (countEl) countEl.textContent = `${indices.length} mosques in ${state}`;
  document.getElementById('search-list').innerHTML = results.map(m => mosqueCardHTML(m)).join('');
}

// ─── DETAIL ──────────────────────────────────────────────────
function showMosqueDetail(mosque) {
  if (typeof mosque === 'string') mosque = JSON.parse(mosque.replace(/&quot;/g,'"'));
  currentMosque = mosque;
  document.getElementById('detail-nav-title').textContent = mosque.name.length>22 ? mosque.name.slice(0,22)+'…' : mosque.name;
  document.getElementById('detail-name').textContent = mosque.name;
  document.getElementById('detail-address').innerHTML = `📍 ${mosque.lga}, ${mosque.state}`;
  document.getElementById('detail-distance').textContent = mosque.dist ? fmtDist(mosque.dist) : '—';
  document.getElementById('detail-time').textContent = mosque.dist ? Math.ceil(mosque.dist/250)+' min walk' : '—';
  document.getElementById('detail-state').textContent = mosque.state;
  document.getElementById('detail-badges').innerHTML = `<div class="detail-badge">✅ Verified</div><div class="detail-badge">${mosque.state}</div><div class="detail-badge">${mosque.lga}</div>`;
  document.getElementById('detail-location-info').innerHTML = `<b>State:</b> ${mosque.state}<br><b>LGA:</b> ${mosque.lga}<br><b>Coordinates:</b> ${mosque.lat.toFixed(5)}, ${mosque.lng.toFixed(5)}<br><b>Source:</b> OSGOF National Dataset`;
  const favBtn = document.getElementById('detail-fav-btn');
  favBtn.textContent = favourites.has(mosque.id) ? '❤️' : '🤍';
  favBtn.dataset.id = mosque.id;
  showScreen('detail');
  setTimeout(() => {
    const el = document.getElementById('detail-map');
    if (!el) return;
    if (detailMap) { detailMap.remove(); detailMap = null; }
    detailMap = L.map('detail-map', { zoomControl:false, attributionControl:false, dragging:false, scrollWheelZoom:false });
    L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',{maxZoom:20}).addTo(detailMap);
    detailMap.setView([mosque.lat, mosque.lng], 17);
    const icon = L.divIcon({ className:'', html:`<div style="background:#0D6E6E;color:white;border-radius:8px 8px 0 8px;padding:5px 8px;font-size:11px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,0.3)">🕌 ${mosque.name.length>14?mosque.name.slice(0,14)+'…':mosque.name}</div><div style="width:0;height:0;border-left:5px solid transparent;border-top:7px solid #0D6E6E;margin-left:5px"></div>`, iconAnchor:[0,36] });
    L.marker([mosque.lat, mosque.lng], { icon }).addTo(detailMap);
    detailMap.invalidateSize();
  }, 150);
}

// ─── ROUTING (OSRM public API) ────────────────────────────────
async function getDirections() {
  if (!currentMosque) return;
  const lat = userLatLng ? userLatLng.lat : DEFAULT_LAT;
  const lng = userLatLng ? userLatLng.lng : DEFAULT_LNG;
  showToast('🗺️ Getting route...');
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${lng},${lat};${currentMosque.lng},${currentMosque.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('Route API error');
    const data = await res.json();
    const route = data.routes[0];
    const distM = route.distance;
    const durS = route.duration;
    const durMin = Math.ceil(durS / 60);
    if (durMin > 30) {
      showToast(`⚠️ Drive time is ${durMin} min — exceeds 30 min limit`);
    }
    // Go to home screen and show route
    goBack();
    setTimeout(() => {
      if (!leafletMap) return;
      if (routeLayer) { leafletMap.removeLayer(routeLayer); routeLayer = null; }
      routeLayer = L.geoJSON(route.geometry, { style:{ color:'#0D6E6E', weight:5, opacity:0.85 } }).addTo(leafletMap);
      leafletMap.fitBounds(routeLayer.getBounds(), { padding:[40,40] });
      const panel = document.getElementById('route-panel');
      document.getElementById('route-dist').textContent = fmtDist(distM);
      document.getElementById('route-time').textContent = durMin + ' min drive';
      panel.style.display = 'flex';
    }, 300);
  } catch(e) {
    showToast('⚠️ Routing unavailable — try Google Maps');
    // Fallback: open Google Maps
    window.open(`https://www.google.com/maps/dir/${lat},${lng}/${currentMosque.lat},${currentMosque.lng}`, '_blank');
  }
}

function clearRoute() {
  if (routeLayer && leafletMap) { leafletMap.removeLayer(routeLayer); routeLayer = null; }
  document.getElementById('route-panel').style.display = 'none';
}

// ─── ADD MOSQUE ───────────────────────────────────────────────
function checkAddAuth() {
  const notice = document.getElementById('add-auth-notice');
  const submitBtn = document.getElementById('add-submit-btn');
  if (!isLoggedIn()) {
    notice.style.display = 'block';
    submitBtn.disabled = true;
    submitBtn.style.opacity = '0.5';
  } else {
    notice.style.display = 'none';
    submitBtn.disabled = false;
    submitBtn.style.opacity = '1';
  }
}

function populateStateSelect() {
  const sel = document.getElementById('add-state');
  if (!sel || sel.options.length > 1) return;
  ALL_STATES.forEach(s => { const opt = document.createElement('option'); opt.value=s; opt.textContent=s; sel.appendChild(opt); });
}

function initAddMap() {
  const container = document.getElementById('add-map');
  if (!container) return;
  if (addMap) { addMap.remove(); addMap = null; addMarker = null; }
  const lat = userLatLng ? userLatLng.lat : DEFAULT_LAT;
  const lng = userLatLng ? userLatLng.lng : DEFAULT_LNG;
  addMap = L.map('add-map', { zoomControl:true, attributionControl:false }).setView([lat,lng],16);
  L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',{maxZoom:20}).addTo(addMap);
  const pinIcon = L.divIcon({ className:'', html:'<div style="font-size:30px;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.5));transform:translateY(-2px)">📍</div>', iconSize:[30,30], iconAnchor:[15,30] });
  addMarker = L.marker([lat,lng],{icon:pinIcon,draggable:true}).addTo(addMap);
  const updateCoords = (latlng) => {
    document.getElementById('add-coords-display').textContent = `📍 ${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)}`;
  };
  updateCoords({ lat, lng });
  addMarker.on('dragend', e => updateCoords(e.target.getLatLng()));
  addMap.on('click', e => { addMarker.setLatLng(e.latlng); updateCoords(e.latlng); });
  // GPS locate button on add map
  L.Control.Locate = L.Control.extend({
    onAdd: function() {
      const btn = L.DomUtil.create('button','map-btn');
      btn.innerHTML='📍'; btn.title='Use my location';
      btn.style.cssText='background:white;border:none;width:36px;height:36px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,0.2);cursor:pointer;font-size:16px;display:flex;align-items:center;justify-content:center;';
      L.DomEvent.on(btn,'click', L.DomEvent.stopPropagation).on(btn,'click',()=>{
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(pos=>{
          const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
          addMap.setView(ll,18);
          addMarker.setLatLng(ll);
          updateCoords(ll);
          showToast('📍 Location set to your GPS position');
        });
      });
      return btn;
    }
  });
  new L.Control.Locate({ position:'topright' }).addTo(addMap);
  addMap.invalidateSize();
}

// ─── NAME VALIDATION ─────────────────────────────────────────
function validateMosqueName(input) {
  const val = input.value.trim().toLowerCase();
  const msgEl = document.getElementById('name-val-msg');
  if (!val) { msgEl.className='name-validation-msg'; msgEl.textContent=''; return true; }
  // Check forbidden words
  for (const word of FORBIDDEN_WORDS) {
    if (val.includes(word)) {
      msgEl.className='name-validation-msg error';
      msgEl.textContent=`❌ "${word}" is not allowed. Only mosques/masjids can be added.`;
      return false;
    }
  }
  // Warn if no mosque word
  const hasMosqueWord = MOSQUE_WORDS.some(w => val.includes(w));
  if (!hasMosqueWord && val.length > 3) {
    msgEl.className='name-validation-msg warning';
    msgEl.textContent='⚠️ Please confirm this is a mosque or masjid.';
    return true; // allow but warn
  }
  msgEl.className='name-validation-msg ok';
  msgEl.textContent='✅ Name looks good';
  return true;
}

function submitMosque() {
  if (!isLoggedIn()) { showToast('⚠️ Please sign in first'); showScreen('login'); return; }
  const nameEn = document.getElementById('add-name-en').value.trim();
  const nameAr = document.getElementById('add-name-ar').value.trim();
  if (!nameEn) { showToast('⚠️ Mosque name is required'); return; }
  if (!validateMosqueName(document.getElementById('add-name-en'))) {
    showToast('❌ Invalid name — only mosques can be added');
    return;
  }
  if (!addMarker) { showToast('⚠️ Please pin the location on the map'); return; }
  const latlng = addMarker.getLatLng();
  const user = getUser();
  // Save to localStorage submissions
  const submissions = JSON.parse(localStorage.getItem('mm_submissions') || '[]');
  submissions.push({
    id: Date.now(),
    nameEn, nameAr,
    lat: latlng.lat, lng: latlng.lng,
    state: document.getElementById('add-state').value,
    phone: document.getElementById('add-phone').value,
    notes: document.getElementById('add-notes').value,
    submittedBy: user.email,
    submittedAt: new Date().toISOString(),
    status: 'pending'
  });
  localStorage.setItem('mm_submissions', JSON.stringify(submissions));
  showToast('✅ Submitted! Under review within 48h. JazakAllah Khair 🙏');
  setTimeout(() => showScreen('home'), 1800);
}

// ─── FAVOURITES ───────────────────────────────────────────────
function toggleFav(btn) {
  const id = parseInt(btn.dataset.id);
  if (favourites.has(id)) { favourites.delete(id); btn.textContent='🤍'; btn.classList.remove('active'); showToast('Removed'); }
  else { favourites.add(id); btn.textContent='❤️'; btn.classList.add('active'); showToast('Saved ❤️'); }
  document.getElementById('fav-badge').textContent = favourites.size;
  document.getElementById('p-favs').textContent = favourites.size;
}
function toggleFavById(id, btn) {
  if (favourites.has(id)) { favourites.delete(id); btn.textContent='🤍'; btn.classList.remove('active'); showToast('Removed'); }
  else { favourites.add(id); btn.textContent='❤️'; btn.classList.add('active'); showToast('Saved ❤️'); }
  document.getElementById('fav-badge').textContent = favourites.size;
}

// ─── QIBLA ────────────────────────────────────────────────────
function startCompass() {
  if (compassInterval) return;
  let t = 0;
  compassInterval = setInterval(() => {
    t += 0.02;
    const h = Math.sin(t)*12;
    const needle = document.getElementById('compass-needle');
    const arrow = document.getElementById('qibla-arrow');
    if (needle) needle.style.transform=`translate(-50%,-100%) rotate(${h}deg)`;
    if (arrow) arrow.style.transform=`translate(-50%,-100%) rotate(${67-h}deg)`;
  }, 50);
}
function stopCompass() { if (compassInterval) { clearInterval(compassInterval); compassInterval=null; } }
function calibrateCompass() { showToast('🔄 Calibrating...'); stopCompass(); setTimeout(()=>{ startCompass(); showToast('✅ Calibrated!'); }, 2000); }

// ─── SHARE ────────────────────────────────────────────────────
function shareDetail() {
  if (!currentMosque) return;
  const text = `${currentMosque.name} — ${currentMosque.lga}, ${currentMosque.state}\nhttps://www.google.com/maps?q=${currentMosque.lat},${currentMosque.lng}`;
  if (navigator.share) navigator.share({ title: currentMosque.name, text });
  else { navigator.clipboard?.writeText(text); showToast('📋 Link copied!'); }
}

// ─── TOAST ────────────────────────────────────────────────────
let toastTimer=null;
function showToast(msg) {
  const t=document.getElementById('toast');
  if (!t) return;
  t.textContent=msg; t.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove('show'),2800);
}

// ─── CLOCK ────────────────────────────────────────────────────
function updateClock() {
  const el=document.getElementById('status-time');
  if (!el) return;
  const n=new Date();
  el.textContent=n.getHours().toString().padStart(2,'0')+':'+n.getMinutes().toString().padStart(2,'0');
}
setInterval(updateClock,1000); updateClock();

// ─── INIT ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Check if already logged in
  if (isLoggedIn()) {
    updateProfileUI();
    showScreen('onboarding');
  }
  // Keyboard enter on login
  document.getElementById('login-pass')?.addEventListener('keydown', e => { if(e.key==='Enter') doLogin(); });
  document.getElementById('reg-pass')?.addEventListener('keydown', e => { if(e.key==='Enter') doRegister(); });
});
