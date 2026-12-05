// Live view: Google Street View is the "Now" layer; an A-Frame scene with
// low-poly figures is the "Then" layer, kept in sync with the Street View
// camera (heading, pitch, zoom, position) so you can walk around the figures.
//
// World axes: +x = east, -z = north, y = up. Origin = scene's starting pano.
const Live = (() => {
  const EYE = 2.2;           // Street View camera height (m), roughly
  const D2R = Math.PI / 180;
  let pano = null, origin = null, scene = null, mapsReady = false;
  let camEl, worldEl, tickTimer = null, fallbackLook = null;
  let sources = [];          // {id, group, label, pos:{x,z}}
  let activeGroup = null, bubbleTimer = null, captionTimer = null;
  const dialogueCache = {};
  let thenAmount = 0.85;
  let settings = { captions: true };

  const posFrom = (bearing, dist) => ({ x: dist * Math.sin(bearing * D2R), z: -dist * Math.cos(bearing * D2R) });

  function metersFromOrigin(lat, lng) {
    const north = (lat - origin.lat) * 111320;
    const east = (lng - origin.lng) * 111320 * Math.cos(origin.lat * D2R);
    return { x: east, z: -north };
  }

  // ---------- figures (placeholder low-poly, swap for .glb later) ----------
  function part(parent, geo, mat, pos, rot) {
    const e = document.createElement('a-entity');
    e.setAttribute('geometry', geo);
    e.setAttribute('material', `flatShading: true; roughness: 0.9; ${mat}`);
    e.setAttribute('position', pos);
    if (rot) e.setAttribute('rotation', rot);
    parent.appendChild(e);
    return e;
  }

  function buildFigure(f, military) {
    const root = document.createElement('a-entity');
    const skin = 'color: #b58a64';
    const cloth = `color: ${f.color}`;
    const dark = 'color: #2f2a22';
    const body = document.createElement('a-entity');
    root.appendChild(body);

    if (f.kind === 'prone') {
      part(body, 'primitive: box; width: 0.45; height: 0.28; depth: 1.0', cloth, '0 0.16 0');
      part(body, 'primitive: box; width: 0.4; height: 0.22; depth: 0.8', 'color: #4a4632', '0 0.12 0.85');
      part(body, 'primitive: sphere; radius: 0.12; segmentsWidth: 6; segmentsHeight: 5', skin, '0 0.32 -0.55');
      part(body, 'primitive: sphere; radius: 0.16; segmentsWidth: 7; segmentsHeight: 4; thetaLength: 90', 'color: #4b4a30', '0 0.36 -0.55');
      part(body, 'primitive: box; width: 0.05; height: 0.05; depth: 1.1', dark, '0.12 0.24 -0.9');
      part(root, 'primitive: circle; radius: 0.7', 'color: #000; opacity: 0.35; transparent: true; shader: flat', '0 0.01 0.2', '-90 0 0');
      body.setAttribute('animation', `property: position; to: 0 0.015 0; dir: alternate; loop: true; dur: ${2400 + Math.random() * 1200}; easing: easeInOutSine`);
      return root;
    }

    const crouch = f.kind === 'crouching';
    const legH = crouch ? 0.45 : 0.85, torsoY = legH + 0.32;
    part(body, `primitive: cylinder; radius: 0.13; height: ${legH}; segmentsRadial: 6`, military ? 'color: #4a4632' : dark, `0.09 ${legH / 2} 0`);
    part(body, `primitive: cylinder; radius: 0.13; height: ${legH}; segmentsRadial: 6`, military ? 'color: #4a4632' : dark, `-0.09 ${legH / 2} 0`);
    part(body, 'primitive: box; width: 0.46; height: 0.64; depth: 0.26', cloth, `0 ${torsoY} 0`, crouch ? '20 0 0' : null);
    part(body, 'primitive: cylinder; radius: 0.06; height: 0.6; segmentsRadial: 5', cloth, `0.29 ${torsoY - 0.02} 0`, crouch ? '-40 0 0' : '0 0 6');
    part(body, 'primitive: cylinder; radius: 0.06; height: 0.6; segmentsRadial: 5', cloth, `-0.29 ${torsoY - 0.02} 0`, crouch ? '-40 0 0' : '0 0 -6');
    part(body, 'primitive: sphere; radius: 0.13; segmentsWidth: 7; segmentsHeight: 5', skin, `0 ${torsoY + 0.47} ${crouch ? -0.1 : 0}`);
    if (military) part(body, 'primitive: sphere; radius: 0.17; segmentsWidth: 8; segmentsHeight: 4; thetaLength: 90', 'color: #4b4a30', `0 ${torsoY + 0.5} ${crouch ? -0.1 : 0}`);
    if (military && crouch) part(body, 'primitive: box; width: 0.05; height: 0.05; depth: 1.1', dark, `0.2 ${torsoY} -0.35`, '-10 0 0');
    part(root, 'primitive: circle; radius: 0.4', 'color: #000; opacity: 0.35; transparent: true; shader: flat', '0 0.01 0', '-90 0 0');

    if (f.kind === 'speaker') {
      root.setAttribute('position', '0 1.2 0');
      part(root, 'primitive: box; width: 8; height: 1.2; depth: 4', 'color: #d8d0bc', '0 -0.6 0.5');
      part(root, 'primitive: cylinder; radius: 0.02; height: 1.3; segmentsRadial: 5', dark, '0 0.65 -0.45');
      part(root, 'primitive: box; width: 0.08; height: 0.12; depth: 0.08', dark, '0 1.32 -0.45');
      [-3.5, 3.5].forEach(x => {
        part(root, 'primitive: cylinder; radius: 0.03; height: 5; segmentsRadial: 5', 'color: #ccc', `${x} 2.5 1.5`);
        part(root, 'primitive: plane; width: 1.6; height: 1', 'color: #c8102e; side: double', `${x + 0.8} 4.4 1.5`);
      });
      body.setAttribute('animation', 'property: rotation; to: 0 12 0; dir: alternate; loop: true; dur: 1800; easing: easeInOutSine');
    } else {
      body.setAttribute('animation', `property: position; to: 0 0.02 0; dir: alternate; loop: true; dur: ${1800 + Math.random() * 1600}; easing: easeInOutSine`);
    }
    return root;
  }

  function buildWorld() {
    worldEl.innerHTML = '';
    const dome = document.createElement('a-sky');
    dome.id = 'tw-then-dome';
    dome.setAttribute('radius', '450');
    dome.setAttribute('material', `src: /assets/${scene.id}/dome.png; shader: flat; transparent: true; opacity: ${thenAmount * 0.85}; fog: false; side: back`);
    worldEl.appendChild(dome);
    const military = scene.ambience === 'battlefield';
    const speaker = scene.figures.find(f => f.kind === 'speaker');
    const sp = speaker ? posFrom(speaker.bearing_deg, speaker.distance_m) : null;

    scene.figures.forEach(f => {
      const p = posFrom(f.bearing_deg, f.distance_m);
      const el = buildFigure(f, military);
      const y = f.kind === 'speaker' ? 1.2 : 0;
      el.setAttribute('position', `${p.x} ${y} ${p.z}`);
      let yaw = -f.rot_y;                                   // compass -> three yaw
      if (sp && f.kind !== 'speaker') yaw = Math.atan2(-(sp.x - p.x), -(sp.z - p.z)) / D2R; // crowd faces stage
      if (f.kind === 'speaker') yaw = Math.atan2(p.x, p.z) / D2R;                          // speaker faces crowd
      el.setAttribute('rotation', `0 ${yaw} 0`);
      el.dataset.fig = f.id;
      worldEl.appendChild(el);
    });
    sources = scene.audio_sources.map(s => ({ ...s, pos: posFrom(s.bearing_deg, s.distance_m) }));
    setTimeout(() => setThen(thenAmount), 50);
  }

  // ---------- camera sync ----------
  function applyCamera(heading, pitch, zoom, latLng) {
    const o = camEl.object3D;
    o.rotation.order = 'YXZ';
    o.rotation.set(pitch * D2R, -heading * D2R, 0);
    if (latLng) {
      const m = metersFromOrigin(latLng.lat, latLng.lng);
      o.position.set(m.x, EYE, m.z);
    }
    if (Sound.setListener) Sound.setListener(o.position.x, o.position.y, o.position.z, heading);
    const hfov = 180 / Math.pow(2, zoom ?? 1);
    const aspect = window.innerWidth / window.innerHeight;
    const vfov = 2 * Math.atan(Math.tan((hfov * D2R) / 2) / aspect) / D2R;
    camEl.setAttribute('camera', 'fov', Math.min(Math.max(vfov, 20), 110));
  }

  function syncFromPano() {
    const pov = pano.getPov();
    const ll = pano.getPosition();
    applyCamera(pov.heading, pov.pitch, pano.getZoom(), ll ? { lat: ll.lat(), lng: ll.lng() } : null);
    hideHint();
  }

  function currentHeading() {
    if (pano) return pano.getPov().heading;
    return fallbackLook ? fallbackLook.heading : scene.location.heading_deg;
  }

  // ---------- Street View ----------
  function loadMaps(key) {
    if (mapsReady) return Promise.resolve(true);
    if (!key) return Promise.resolve(false);
    return new Promise(resolve => {
      window.__twMaps = () => { mapsReady = true; resolve(true); };
      // Google calls this when the key is invalid, the API isn't enabled,
      // billing is off, or this site's address isn't an allowed referrer.
      window.gm_authFailure = () => {
        UI.toast(`Google Maps rejected the key for ${location.host}. Add https://${location.host}/* to the key's allowed websites. Using the simple backdrop.`, 9000);
        console.error('Maps auth failure for', location.origin);
        if (scene && pano) {
          google.maps.event.clearInstanceListeners(pano);
          pano = null;
          document.getElementById('pano').innerHTML = '';
          openFallback();
          setThen(thenAmount);
        }
      };
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__twMaps`;
      s.async = true;
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
      setTimeout(() => resolve(mapsReady), 10000);
    });
  }

  function openStreetView() {
    const L = scene.location;
    const search = { lat: L.pano_lat ?? L.lat, lng: L.pano_lng ?? L.lng };
    return new Promise(resolve => {
      const svc = new google.maps.StreetViewService();
      svc.getPanorama({ location: search, radius: 300, source: google.maps.StreetViewSource.GOOGLE, preference: google.maps.StreetViewPreference.NEAREST }, (data, status) => {
        if (status !== 'OK') return resolve(false);
        const ll = data.location.latLng;
        origin = { lat: ll.lat(), lng: ll.lng() };
        // re-centre figures on the pano we actually got
        pano = new google.maps.StreetViewPanorama(document.getElementById('pano'), {
          pano: data.location.pano,
          pov: { heading: L.heading_deg, pitch: 0 },
          zoom: 1,
          addressControl: false, fullscreenControl: false, motionTrackingControl: false,
          zoomControl: false, panControl: false, enableCloseButton: false, showRoadLabels: false,
          clickToGo: false, linksControl: true, motionTracking: false,
        });
        pano.addListener('pov_changed', syncFromPano);
        pano.addListener('position_changed', syncFromPano);
        pano.addListener('zoom_changed', () => pano.setZoom(1)); // zoom dropped for now
        syncFromPano();
        bindDrag();
        resolve(true);
      });
    });
  }

  // No Maps key: painted backdrop + drag/gyro look, no walking.
  function buildBackdrop() {
    removeBackdrop();
    const military = scene.ambience === 'battlefield';
    const c = document.createElement('canvas');
    c.id = 'tw-skygrad'; c.width = 4; c.height = 512; c.style.display = 'none';
    const g = c.getContext('2d').createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, military ? '#7d8a86' : '#8fa9c0');
    g.addColorStop(0.47, military ? '#cfc8ae' : '#ebe2c9');
    g.addColorStop(0.5, military ? '#b9b394' : '#ddd3b8');
    g.addColorStop(1, '#3a372c');
    c.getContext('2d').fillStyle = g; c.getContext('2d').fillRect(0, 0, 4, 512);
    document.body.appendChild(c);
    const bd = document.createElement('a-entity');
    bd.id = 'tw-backdrop';
    bd.innerHTML = `<a-sky radius="500" material="src: #tw-skygrad; shader: flat; fog: false"></a-sky>
      <a-circle radius="400" rotation="-90 0 0" position="0 0 0" material="color: ${military ? '#5c5a3c' : '#7c8a55'}; roughness: 1"></a-circle>`;
    document.getElementById('ascene').appendChild(bd);
    document.getElementById('ascene').setAttribute('fog', `type: exponential; color: ${military ? '#c9c3a6' : '#e6ddc4'}; density: 0.018`);
  }
  function removeBackdrop() {
    document.getElementById('tw-backdrop')?.remove();
    document.getElementById('tw-skygrad')?.remove();
    document.getElementById('ascene').removeAttribute('fog');
  }

  function openFallback() {
    buildBackdrop();
    document.getElementById('pano-fallback').classList.remove('hidden');
    origin = { lat: scene.location.lat, lng: scene.location.lng };
    fallbackLook = { heading: scene.location.heading_deg, pitch: 0 };
    bindDrag();
    applyCamera(fallbackLook.heading, 0, 1, null);
    camEl.object3D.position.set(0, EYE, 0);
  }

  // Mouse = finger, for BOTH Street View and the plain backdrop.
  // We handle all pointer input over the scene ourselves: Street View on
  // Maps JS 3.67 turns its picture on drag but never reports the new view,
  // so the 3D figures can't follow it. Instead we drive it with setPov(),
  // which does report. A click (no drag) walks toward where you clicked.
  let dragBound = false;
  function currentLook() {
    if (pano) { const v = pano.getPov(); return { heading: v.heading, pitch: v.pitch }; }
    return fallbackLook;
  }
  function setLook(h, p) {
    h = (h + 360) % 360; p = Math.max(-88, Math.min(35, p));
    if (pano) pano.setPov({ heading: h, pitch: p });  // fires pov_changed -> syncFromPano
    else if (fallbackLook) { fallbackLook.heading = h; fallbackLook.pitch = p; applyCamera(h, p, 1, null); }
  }

  function stepFrom(lat, lng, bearing, meters) {
    const R = 6371000, b = bearing * D2R, p1 = lat * D2R, l1 = lng * D2R, d = meters / R;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return { lat: p2 / D2R, lng: l2 / D2R };
  }

  // Walk only on Google's own street-level imagery, within the scene area.
  // Public photospheres include drone and rooftop shots, which made you
  // "fly" and the figures float (they assume a camera at standing height).
  const WALK_LIMIT_M = 80;
  let walking = false;
  async function walkToward(clientX) {
    if (!pano || walking) return;
    const v = pano.getPov();
    const hfov = 180 / Math.pow(2, pano.getZoom() ?? 1);
    const heading = (v.heading + (clientX / window.innerWidth - 0.5) * hfov + 360) % 360;
    const here = pano.getPosition(), cur = pano.getPano();
    const svc = new google.maps.StreetViewService();
    const angle = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    walking = true;
    try {
      // 1. follow Google's own link closest to where you clicked
      const links = (pano.getLinks() || []).filter(l => angle(l.heading, heading) < 50)
        .sort((x, y) => angle(x.heading, heading) - angle(y.heading, heading));
      let target = links.length ? links[0].pano : null;
      // 2. otherwise search nearby Google imagery in that direction
      if (!target) {
        for (const dist of [12, 25]) {
          const t = stepFrom(here.lat(), here.lng(), heading, dist);
          const found = await new Promise(res => svc.getPanorama(
            { location: t, radius: 12, source: google.maps.StreetViewSource.GOOGLE, preference: google.maps.StreetViewPreference.NEAREST },
            (d, st) => res(st === 'OK' ? d : null)));
          if (found && found.location.pano !== cur) { target = found.location.pano; break; }
        }
      }
      if (!target) return UI.toast('No street imagery that way. Try another direction.');
      // 3. stay near the scene so the figures remain around you
      const info = await new Promise(res => svc.getPanorama({ pano: target }, (d, st) => res(st === 'OK' ? d : null)));
      if (info) {
        const m = metersFromOrigin(info.location.latLng.lat(), info.location.latLng.lng());
        if (Math.hypot(m.x, m.z) > WALK_LIMIT_M) return UI.toast('That’s the edge of this moment. Turn back toward the crowd.');
      }
      pano.setPano(target);
      pano.setPov({ heading: v.heading, pitch: v.pitch });
    } finally { walking = false; }
  }

  function bindDrag() {
    if (dragBound) return;
    dragBound = true;
    const screen = document.getElementById('screen-live');
    const isUI = t => t.closest('button, input, a, label, .timeline, .progress-row, .modal-sheet, .modal-center');
    let pending = false, dragging = false, sx = 0, sy = 0, lx = 0, ly = 0, vx = 0, vy = 0, lt = 0, raf = null;
    const degPerPx = () => Math.max(90 / window.innerWidth, 0.16);
    const look = (dx, dy) => { const c = currentLook(); if (c) setLook(c.heading - dx * degPerPx(), c.pitch + dy * degPerPx()); };
    const block = e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };

    screen.addEventListener('pointerdown', e => {
      if (isUI(e.target) || !(pano || fallbackLook)) return;
      block(e);                                  // Street View never sees raw input
      pending = true; dragging = false;
      sx = lx = e.clientX; sy = ly = e.clientY; vx = vy = 0; lt = performance.now();
      cancelAnimationFrame(raf);
      screen.setPointerCapture(e.pointerId);
    }, true);
    screen.addEventListener('pointermove', e => {
      if (!pending) return;
      block(e);
      if (!dragging && Math.hypot(e.clientX - sx, e.clientY - sy) > 5) { dragging = true; screen.classList.add('dragging'); hideHint(); }
      if (!dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly, now = performance.now(), dt = Math.max(now - lt, 1);
      const cap = v => Math.max(-1.2, Math.min(1.2, v)); vx = cap(dx / dt); vy = cap(dy / dt); lx = e.clientX; ly = e.clientY; lt = now;
      look(dx, dy);
    }, true);
    const up = e => {
      if (!pending) return;
      block(e);
      pending = false;
      screen.classList.remove('dragging');
      if (!dragging) { walkToward(e.clientX); return; }   // a click walks
      dragging = false;
      if (performance.now() - lt > 80) vx = vy = 0;      // held still: no coast
      const coast = () => {
        vx *= 0.86; vy *= 0.86;
        if (Math.abs(vx) + Math.abs(vy) < 0.01) return;
        look(vx * 16, vy * 16);
        raf = requestAnimationFrame(coast);
      };
      raf = requestAnimationFrame(coast);
    };
    screen.addEventListener('pointerup', up, true);
    screen.addEventListener('pointercancel', up, true);
    ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'wheel', 'touchstart', 'touchmove', 'touchend'].forEach(t =>
      screen.addEventListener(t, e => { if (!isUI(e.target) && (pano || fallbackLook)) e.stopPropagation(); }, { capture: true, passive: t.startsWith('touch') || t === 'wheel' }));
  }

  // ---------- overhearing + captions ----------
  async function getDialogue(group) {
    if (!dialogueCache[group]) {
      dialogueCache[group] = await API.get(`/api/scenes/${scene.id}/dialogue?group=${encodeURIComponent(group)}`,
        { lines: [{ speaker: '', text: '(Muffled voices you can’t quite make out.)' }], label: 'imagined' });
    }
    return dialogueCache[group];
  }

  function showBubble(group) {
    clearInterval(bubbleTimer);
    const box = document.getElementById('overheard');
    const txt = document.getElementById('overheard-text');
    const srcObj = sources.find(s => s.group === group);
    const groupPos = srcObj ? srcObj.pos : { x: 0, z: -4 };
    getDialogue(group).then(d => {
      if (activeGroup !== group) return;
      let i = 0;
      const next = () => {
        if (!playing) return;
        const idx = i % d.lines.length;
        const line = d.lines[idx];
        txt.textContent = line.speaker ? `${line.speaker}: “${line.text}”` : line.text;
        box.classList.toggle('hidden', !settings.captions);
        Sound.playAt(`/assets/${scene.id}/voices/${group}_${idx}.wav`, groupPos, line.text, line.speaker);
        i++;
      };
      next();
      bubbleTimer = setInterval(next, 4200);
    });
  }

  function tick() {
    if (!playing) return;
    if (!scene || thenAmount < 0.15) { if (activeGroup) leaveGroup(); return; }
    const cp = camEl.object3D.position;
    const h = currentHeading();
    let best = null, bestD = 1e9;
    sources.forEach(s => {
      if (!s.group) return;
      const dx = s.pos.x - cp.x, dz = s.pos.z - cp.z;
      const dist = Math.hypot(dx, dz);
      const b = (Math.atan2(dx, -dz) / D2R + 360) % 360;
      const diff = Math.abs(((b - h + 540) % 360) - 180);
      if (diff < 30 && dist < 16 && dist < bestD) { best = s; bestD = dist; }
    });
    if (best && best.group !== activeGroup) { activeGroup = best.group; showBubble(best.group); }
    else if (!best && activeGroup) leaveGroup();
  }

  function leaveGroup() {
    activeGroup = null;
    clearInterval(bubbleTimer);
    document.getElementById('overheard').classList.add('hidden');
    if (Sound.stopVoices) Sound.stopVoices();
  }

  // ---------- scene timeline (play / pause / seek) ----------
  let track = [], elapsed = 0, duration = 30, playing = true, lastClock = 0, clockTimer = null, onProgress = () => {};

  function startCaptions() {
    clearInterval(clockTimer);
    track = Object.values(scene.captions)[0] || [];
    duration = Math.max(30, (track.length ? track[track.length - 1].t : 0) + 10);
    const badge = document.getElementById('caption-badge');
    badge.className = `badge badge-${scene.caption_label}`;
    badge.textContent = scene.caption_label === 'recorded' ? (scene.audio_note ? 'Recorded words · AI voice' : 'Recorded · transcript') : scene.caption_label;
    badge.title = scene.audio_note || '';
    elapsed = 0; playing = true; lastClock = performance.now();
    clockTimer = setInterval(clock, 200);
    setPlaying(true);
    if (Sound.playNarration) {
      const trackKey = Object.keys(scene.captions || {})[0];
      if (trackKey === 'speech') Sound.playNarration(`/assets/${scene.id}/voices/speech.wav`);
      else if (scene.caption_label === 'reconstructed') Sound.playNarration(`/assets/${scene.id}/voices/narration.wav`);
    }
    clock();
  }

  function clock() {
    const now = performance.now();
    if (playing) elapsed += (now - lastClock) / 1000;
    lastClock = now;
    if (elapsed >= duration) { elapsed = duration; if (playing) setPlaying(false); }
    renderCaption();
    onProgress(elapsed, duration, playing);
  }

  function renderCaption() {
    const box = document.getElementById('captions');
    const cur = [...track].reverse().find(c => c.t <= elapsed - 1.5);
    if (!cur || !settings.captions || elapsed >= duration) return box.classList.add('hidden');
    box.classList.remove('hidden');
    document.getElementById('caption-text').textContent = cur.text;
  }

  function setPlaying(on) {
    playing = on;
    lastClock = performance.now();
    const ctx = Sound.context();
    if (ctx) on ? ctx.resume() : ctx.suspend();
    if (window.speechSynthesis) on ? speechSynthesis.resume() : speechSynthesis.pause();
    if (worldEl) on ? worldEl.play() : worldEl.pause();
    onProgress(elapsed, duration, playing);
  }

  function hideHint() { const h = document.getElementById('look-hint'); if (h) h.style.opacity = 0; }

  // ---------- then <-> now ----------
  // Then <-> Today.
  // Street View mode: the 3D layer stays fully opaque inside WebGL and we fade
  // the whole canvas with CSS opacity, and hide it at Today. Phones often
  // render a transparent WebGL layer over Street View as black, so we never
  // rely on in-canvas transparency there. No CSS filters on Street View
  // either (they can also blank WebGL on mobile); a tint overlay instead.
  function setThen(v) {
    thenAmount = v;
    const asc = document.getElementById('ascene');
    const domeEl = document.getElementById('tw-then-dome');
    const domeMesh = domeEl && domeEl.getObject3D('mesh');
    document.getElementById('grain').style.opacity = 0.35 * v;
    document.getElementById('vignette').style.opacity = v;
    document.getElementById('tint').style.opacity = pano ? 0.55 * v : 0;
    document.getElementById('pano').style.filter = 'none';

    if (pano) {
      asc.style.filter = 'none';
      asc.style.opacity = v <= 0.03 ? 0 : Math.min(0.9, v * 1.1);
      asc.style.visibility = v <= 0.03 ? 'hidden' : 'visible';
      worldEl.object3D.traverse(o => {
        if (!o.material) return;
        if (o.userData.baseOpacity === undefined) o.userData.baseOpacity = o.material.opacity;
        const solid = o === domeMesh || o.userData.baseOpacity >= 1;
        o.material.transparent = !solid;
        o.material.opacity = o === domeMesh ? 1 : o.userData.baseOpacity;
        o.material.needsUpdate = true;
      });
      worldEl.object3D.visible = true;
      return;
    }

    // Plain-backdrop mode (no Street View): fade figures inside the scene.
    const filter = `sepia(${v}) saturate(${1 - 0.45 * v}) contrast(${1 + 0.15 * v}) brightness(${1 - 0.12 * v})`;
    document.getElementById('pano-fallback').style.filter = filter;
    asc.style.filter = filter;
    asc.style.opacity = 1;
    asc.style.visibility = 'visible';
    if (domeEl) domeEl.setAttribute('material', 'opacity', v <= 0.03 ? 0 : Math.min(0.85, v * 0.85));
    worldEl.object3D.traverse(o => {
      if (!o.material || o === domeMesh) return;
      if (o.userData.baseOpacity === undefined) o.userData.baseOpacity = o.material.opacity;
      o.material.transparent = true;
      o.material.opacity = o.userData.baseOpacity * Math.min(1, v * 1.25);
    });
    worldEl.object3D.visible = v > 0.03;
  }


  return {
    async open(sceneData, mapsKey) {
      scene = sceneData;
      camEl = document.getElementById('cam');
      worldEl = document.getElementById('world');
      activeGroup = null;
      document.getElementById('pano-fallback').classList.add('hidden');
      document.getElementById('look-hint').style.opacity = 1;
      removeBackdrop();
      document.getElementById('ascene').style.filter = 'none';
      if (pano) { google.maps.event.clearInstanceListeners(pano); pano = null; document.getElementById('pano').innerHTML = ''; }
      fallbackLook = null;

      const ok = (await loadMaps(mapsKey)) && (await openStreetView());
      if (!ok) {
        openFallback();
        if (mapsKey) UI.toast('Street View unavailable here. Showing a simple backdrop.');
      }
      buildWorld();
      startCaptions();
      clearInterval(tickTimer);
      tickTimer = setInterval(tick, 250);
      return ok;
    },
    close() {
      clearInterval(tickTimer); clearInterval(clockTimer); leaveGroup();
      if (Sound.stopNarration) Sound.stopNarration();
      document.getElementById('captions').classList.add('hidden');
    },
    setThen,
    setCaptions(on) {
      settings.captions = on;
      document.getElementById('captions').classList.toggle('hidden', !on);
      if (!on) document.getElementById('overheard').classList.add('hidden');
      else if (activeGroup) document.getElementById('overheard').classList.remove('hidden');
    },
    play() { if (elapsed >= duration) { elapsed = 0; } setPlaying(true); },
    pause() { setPlaying(false); },
    seek(f) { elapsed = Math.max(0, Math.min(1, f)) * duration; renderCaption(); onProgress(elapsed, duration, playing); },
    onProgress(fn) { onProgress = fn; },
    get playing() { return playing; },
    replay() {
      // back to the start: original view, position, captions and sound
      leaveGroup();
      Object.keys(dialogueCache).forEach(k => delete dialogueCache[k]);
      if (pano) {
        pano.setPov({ heading: scene.location.heading_deg, pitch: 0 });
        pano.setPosition(origin);
      } else if (fallbackLook) {
        fallbackLook.heading = scene.location.heading_deg; fallbackLook.pitch = 0;
        applyCamera(fallbackLook.heading, 0, 1, null);
      }
      document.getElementById('look-hint').style.opacity = 1;
      startCaptions();
    },
    loadMaps,
    get scene() { return scene; },
  };
})();
