// Screen flow: Loading -> Permissions -> Locating -> Live <-> Trails.
// Demo mode simulates walking to each scene; real GPS is used if you are
// actually inside a scene's geofence.
const UI = {
  toast(msg, ms = 3200) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(UI._t); UI._t = setTimeout(() => t.classList.add('hidden'), ms);
  },
  open(id) { document.getElementById('backdrop').classList.remove('hidden'); document.getElementById(id).classList.remove('hidden'); },
  closeAll() { document.querySelectorAll('.modal-sheet,.modal-center').forEach(e => e.classList.add('hidden')); document.getElementById('backdrop').classList.add('hidden'); },
};

const App = (() => {
  const $ = id => document.getElementById(id);
  const state = { config: { maps_api_key: '', ai_live: false }, scenes: [], trail: null, visited: new Set(), current: null, realPos: null, map: null };

  function show(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === `screen-${name}`));
  }

  // ---------------- Locating (simulated walk) ----------------
  let walkTimer = null;
  function offset(lat, lng, bearing, meters) {
    const R = 6371000, b = bearing * Math.PI / 180, p1 = lat * Math.PI / 180, l1 = lng * Math.PI / 180, d = meters / R;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return { lat: p2 * 180 / Math.PI, lng: l2 * 180 / Math.PI };
  }

  async function initMap(scene) {
    const el = $('map');
    if (await Live.loadMaps(state.config.maps_api_key)) {
      const c = { lat: scene.location.lat, lng: scene.location.lng };
      state.map = new google.maps.Map(el, {
        center: c, zoom: 16, disableDefaultUI: true, gestureHandling: 'greedy', backgroundColor: '#0b0b0c',
        styles: [{ elementType: 'geometry', stylers: [{ color: '#1d1d1f' }] }, { elementType: 'labels.text.fill', stylers: [{ color: '#8a8a8f' }] },
          { elementType: 'labels.text.stroke', stylers: [{ color: '#111' }] }, { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2c2c30' }] },
          { featureType: 'water', stylers: [{ color: '#0e1a24' }] }, { featureType: 'poi', stylers: [{ visibility: 'off' }] }],
      });
      new google.maps.Circle({ map: state.map, center: c, radius: scene.location.radius_m, fillColor: '#f2c14e', fillOpacity: 0.15, strokeColor: '#f2c14e', strokeWeight: 1 });
      state.userDot = new google.maps.Circle({ map: state.map, center: c, radius: 12, fillColor: '#4a90e2', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 });
      return;
    }
    el.innerHTML = `<div class="absolute inset-0" style="background:radial-gradient(circle at 50% 42%,#2a2618 0,#111 60%);
      background-size:auto;"></div><div class="absolute inset-0 opacity-20" style="background-image:linear-gradient(#444 1px,transparent 1px),linear-gradient(90deg,#444 1px,transparent 1px);background-size:40px 40px"></div>
      <div class="absolute" style="left:50%;top:42%;width:120px;height:120px;margin:-60px;border-radius:50%;background:rgba(242,193,78,.15);border:1px solid #f2c14e"></div>
      <div id="fake-dot" class="absolute" style="width:18px;height:18px;margin:-9px;border-radius:50%;background:#4a90e2;border:3px solid #fff;transition:all .9s linear"></div>`;
    state.userDot = null;
  }

  async function locate(scene) {
    show('locating');
    clearInterval(walkTimer);
    $('btn-golive').disabled = true;
    $('loc-era').textContent = scene.era;
    $('loc-title').textContent = scene.title;
    $('loc-status').textContent = 'Finding you…';
    await initMap(scene);

    // Real position inside the geofence? Use it.
    if (state.realPos) {
      const real = await API.get(`/api/locate?lat=${state.realPos.lat}&lng=${state.realPos.lng}`);
      if (real && real.in_range && real.scene_id === scene.id) return arrived(scene, real);
    }

    // Otherwise simulate walking in from 320 m away.
    const start = offset(scene.location.lat, scene.location.lng, (scene.location.heading_deg + 160) % 360, 320);
    let step = 0; const steps = 12;
    $('loc-status').textContent = 'Demo: simulating your walk';
    const advance = async () => {
      const f = step / steps;
      const pos = { lat: start.lat + (scene.location.lat - start.lat) * f, lng: start.lng + (scene.location.lng - start.lng) * f };
      if (state.userDot) { state.userDot.setCenter(pos); state.map.panTo(pos); }
      const fd = document.getElementById('fake-dot');
      if (fd) { fd.style.left = `${50 + (1 - f) * 28}%`; fd.style.top = `${42 + (1 - f) * 30}%`; }
      const r = await API.get(`/api/locate?lat=${pos.lat}&lng=${pos.lng}`);
      if (!r) return;
      $('loc-distance').textContent = r.distance_m >= 1000 ? `${(r.distance_m / 1000).toFixed(1)} km` : `${Math.round(r.distance_m)} m`;
      $('loc-arrow').style.transform = `rotate(${r.bearing_deg}deg)`;
      if (r.in_range && r.scene_id === scene.id) { clearInterval(walkTimer); arrived(scene, r); }
      else $('loc-hint').textContent = 'Move closer to step into this moment';
      step = Math.min(step + 1, steps);
    };
    advance();
    walkTimer = setInterval(advance, 900);
  }

  function arrived(scene) {
    const fd = document.getElementById('fake-dot');
    if (fd) { fd.style.left = '50%'; fd.style.top = '42%'; }
    if (state.userDot) state.userDot.setCenter({ lat: scene.location.lat, lng: scene.location.lng });
    $('loc-status').textContent = 'You’re here';
    $('loc-distance').textContent = 'Here';
    $('loc-arrow').style.transform = 'none';
    $('loc-arrow').textContent = '✓';
    $('loc-hint').textContent = `${scene.summary}`;
    $('btn-golive').disabled = false;
    $('btn-golive').onclick = () => {
      if (scene.content_note) {
        $('note-text').textContent = scene.content_note;
        UI.open('modal-note');
        $('note-go').onclick = () => { UI.closeAll(); goLive(scene); };
        $('note-back').onclick = () => { UI.closeAll(); openTrails(); };
      } else goLive(scene);
    };
  }

  // ---------------- Live ----------------
  async function goLive(scene) {
    $('loc-arrow').textContent = '↑';
    state.current = scene;
    $('fade').style.transition = 'none'; $('fade').style.opacity = 1;
    show('live');
    $('live-title').textContent = scene.title;
    $('live-era').textContent = scene.era;
    buildTimeline(scene);
    const labels = [...new Set([scene.caption_label, ...scene.audio_sources.map(a => a.label)])];
    $('badges').innerHTML = labels.map(l => `<span class="badge badge-${l}">${l}</span>`).join('')
      + (scene.audio_note ? `<span class="badge badge-ai" title="${scene.audio_note}">AI voice</span>` : '');
    Sound.ensure();
    await Live.open(scene, state.config.maps_api_key);
    Live.setThen(1);
    Sound.start(scene.ambience);
    requestAnimationFrame(() => { $('fade').style.transition = 'opacity 1.4s ease'; $('fade').style.opacity = 0; });
    state.visited.add(scene.id);
  }

  function leaveLive(thenFn) {
    Live.close(); Sound.stop();
    if (Capture.recording) Capture.stopVideo();
    thenFn();
  }

  // ---------------- Timeline (scene moment -> today) ----------------
  let timelineMarks = [];
  function buildTimeline(scene) {
    timelineMarks = scene.timeline?.length ? scene.timeline : [{ year: scene.era.match(/\d{4}/)?.[0] || 'Then', label: '' }, { year: 'Today', label: 'Now' }];
    const n = timelineMarks.length - 1;
    $('tl-marks').innerHTML = timelineMarks.map((m, i) =>
      `<div class="tl-mark" style="left: calc(11px + (100% - 22px) * ${i / n})"><div class="yr">${m.year}</div><div class="dot"></div><div class="lb">${m.label}</div></div>`).join('');
    $('then-now').value = 0;
    markNearest();
  }
  function markNearest() {
    const n = timelineMarks.length - 1;
    const i = Math.round(($('then-now').value / 100) * n);
    document.querySelectorAll('.tl-mark').forEach((el, j) => el.classList.toggle('on', j === i));
  }

  // ---------------- Trails ----------------
  function openTrails() {
    show('trails');
    const list = $('trail-list');
    list.innerHTML = '';
    API.get('/api/trails', []).then(trails => {
      trails.forEach(t => {
        const nextId = t.scene_ids.find(id => !state.visited.has(id));
        const card = document.createElement('div');
        card.className = 'trail-card';
        card.innerHTML = `<div class="p-4"><h3 class="text-lg font-semibold">${t.title}</h3><p class="text-sm text-white/60 mt-1">${t.description}</p></div>`;
        t.scene_ids.forEach((id, i) => {
          const s = state.scenes.find(x => x.id === id);
          if (!s) return;
          const done = state.visited.has(id), current = id === nextId;
          const b = document.createElement('button');
          b.className = `stop ${done ? 'done' : ''} ${current ? 'current' : ''}`;
          b.innerHTML = `<span class="stop-num">${done ? '✓' : i + 1}</span><span class="flex-1"><span class="block text-[15px] font-medium">${s.title}</span>
            <span class="block text-xs text-white/50">${s.era} · ${done ? 'Visited, tap to revisit' : current ? 'Next stop' : 'Upcoming'}</span></span><span class="text-white/40">›</span>`;
          b.onclick = () => locate(s);
          card.appendChild(b);
        });
        list.appendChild(card);
      });
    });
  }

  // ---------------- Feedback ----------------
  let rating = 0;
  function askFeedback(after) {
    rating = 0;
    $('stars').innerHTML = [1, 2, 3, 4, 5].map(n => `<button data-n="${n}" class="opacity-40">★</button>`).join('');
    $('stars').querySelectorAll('button').forEach(b => b.onclick = () => {
      rating = +b.dataset.n;
      $('stars').querySelectorAll('button').forEach(x => x.classList.toggle('opacity-40', +x.dataset.n > rating));
    });
    $('fb-text').value = '';
    UI.open('modal-feedback');
    $('fb-skip').onclick = () => { UI.closeAll(); after(); };
    $('fb-send').onclick = async () => {
      if (!rating) return UI.toast('Tap a star first');
      await API.post('/api/feedback', { scene_id: state.current?.id, rating, comment: $('fb-text').value });
      UI.closeAll(); UI.toast('Thanks, that helps'); after();
    };
  }

  // ---------------- wiring ----------------
  function wire() {
    $('btn-start').onclick = () => {
      Sound.ensure(); // unlock audio on this tap
      const go = () => locate(state.scenes.find(s => s.id === state.trail.scene_ids[0]));
      if (!navigator.geolocation) return go();
      navigator.geolocation.getCurrentPosition(
        p => { state.realPos = { lat: p.coords.latitude, lng: p.coords.longitude }; go(); },
        () => { UI.toast('Location off, using demo walk'); go(); },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    };
    $('then-now').oninput = e => { Live.setThen(1 - e.target.value / 100); markNearest(); };
    $('then-now').onchange = e => {             // settle on the nearest key date
      const n = timelineMarks.length - 1;
      if (n < 1) return;
      const target = Math.round((e.target.value / 100) * n) / n * 100;
      const from = +e.target.value, t0 = performance.now();
      const step = now => {
        const k = Math.min(1, (now - t0) / 250), v = from + (target - from) * k;
        e.target.value = v; Live.setThen(1 - v / 100); markNearest();
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    $('btn-trails').onclick = () => leaveLive(openTrails);
    $('btn-trails-close').onclick = () => state.current ? goLive(state.current) : locate(state.scenes[0]);
    $('btn-exit').onclick = () => leaveLive(() => askFeedback(openTrails));
    $('btn-ask').onclick = () => { $('ask-answer').textContent = ''; $('ask-sources').textContent = ''; UI.open('sheet-ask'); setTimeout(() => $('ask-input').focus(), 200); };
    $('btn-settings').onclick = () => UI.open('sheet-settings');
    $('btn-replay').onclick = () => {
      Live.replay();
      Sound.start(state.current.ambience);
      UI.toast('Replaying from the start');
    };
    $('backdrop').onclick = UI.closeAll;
    $('ask-form').onsubmit = async e => {
      e.preventDefault();
      const q = $('ask-input').value.trim();
      if (!q) return;
      $('ask-answer').textContent = 'Listening to the past…';
      const r = await API.post('/api/ask', { scene_id: state.current.id, question: q });
      if (!r) { $('ask-answer').textContent = 'The past is quiet right now. Try again in a moment.'; return; }
      $('ask-answer').textContent = r.answer;
      $('ask-sources').textContent = r.sources?.length ? `Sources: ${r.sources.join(' · ')}` : '';
    };
    $('set-voices').onchange = e => Sound.setVoices(e.target.checked);
    $('set-captions').onchange = e => Live.setCaptions(e.target.checked);
    $('set-ambience').oninput = e => Sound.setVolume(e.target.value / 100);

    // Transport: play | record | pause, with a seekable progress bar
    const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    Live.onProgress((t, d, playing) => {
      if (!seeking) $('progress').value = Math.round((t / d) * 1000);
      $('t-elapsed').textContent = fmt(t); $('t-total').textContent = fmt(d);
      $('btn-play').classList.toggle('active', playing);
      $('btn-pause').classList.toggle('active', !playing);
    });
    let seeking = false;
    $('progress').oninput = e => { seeking = true; Live.seek(e.target.value / 1000); };
    $('progress').onchange = () => { seeking = false; };
    $('btn-play').onclick = () => Live.play();
    $('btn-pause').onclick = () => Live.pause();
    const sh = $('btn-shutter');
    sh.onclick = async () => {
      if (Capture.recording) { Capture.stopVideo(); sh.classList.remove('recording'); }
      else if (await Capture.startVideo()) sh.classList.add('recording');
    };

    // "Phone in pocket": pause when hidden, resume the scene on return.
    document.addEventListener('visibilitychange', () => {
      if (!$('screen-live').classList.contains('active')) return;
      if (document.hidden) { Sound.stop(); Live.close(); }
      else if (state.current) goLive(state.current);
    });
  }

  async function boot() {
    wire();
    const [config, scenes, trails] = await Promise.all([
      API.get('/api/config', state.config), API.get('/api/scenes', []), API.get('/api/trails', []),
    ]);
    state.config = config; state.scenes = scenes; state.trail = trails[0];
    if (!scenes.length || !state.trail) { UI.toast('Couldn’t load scenes. Check your connection.'); return; }
    setTimeout(() => show('permissions'), 900);
  }

  return { boot, state };
})();

App.boot();
