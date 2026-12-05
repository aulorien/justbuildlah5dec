// Procedural ambience (no audio files needed) + browser voices for overheard
// lines. Final recorded/generated audio can replace these per scene later.
const Sound = (() => {
  let ctx = null, master = null, nodes = [], timers = [];
  let volume = 0.6, voices = true;

  function ensure() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noiseBuffer(seconds = 4) {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { // brown noise
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    return b;
  }

  function loopNoise(freq, q, gain) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(master);
    src.start();
    nodes.push(src);
    return { src, f, g };
  }

  function crowd() {
    const murmur = loopNoise(450, 0.8, 0.9);
    const lfo = ctx.createOscillator(); const lg = ctx.createGain();
    lfo.frequency.value = 0.15; lg.gain.value = 0.35;
    lfo.connect(lg).connect(murmur.g.gain); lfo.start(); nodes.push(lfo);
    loopNoise(1400, 2, 0.15);
    // occasional cheers swelling
    timers.push(setInterval(() => {
      const t = ctx.currentTime;
      murmur.g.gain.cancelScheduledValues(t);
      murmur.g.gain.setTargetAtTime(1.8, t, 0.6);
      murmur.g.gain.setTargetAtTime(0.9, t + 2.5, 1.2);
    }, 14000));
  }

  function thump(dist = 1) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.2);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9 / dist, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(g).connect(master); o.start(t); o.stop(t + 2);
  }

  function battlefield() {
    loopNoise(300, 0.4, 0.5);   // wind
    loopNoise(4200, 6, 0.06);   // insects
    timers.push(setInterval(() => thump(1 + Math.random() * 2), 6000 + Math.random() * 5000));
    setTimeout(() => thump(1.5), 1500);
  }

  return {
    start(kind) {
      ensure(); this.stop();
      kind === 'battlefield' ? battlefield() : crowd();
    },
    stop() {
      nodes.forEach(n => { try { n.stop(); } catch (e) {} });
      timers.forEach(clearInterval);
      nodes = []; timers = [];
      if (window.speechSynthesis) speechSynthesis.cancel();
    },
    setVolume(v) { volume = v; if (master) master.gain.value = v; },
    setVoices(on) { voices = on; if (!on && window.speechSynthesis) speechSynthesis.cancel(); },
    say(text, speaker = '') {
      if (!voices || !window.speechSynthesis) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-SG'; u.rate = 0.95; u.volume = 0.8;
      u.pitch = /wife|student|she/i.test(speaker) ? 1.25 : 0.9;
      speechSynthesis.speak(u);
    },
    context: () => ctx,
    master: () => master,
    ensure,
  };
})();
