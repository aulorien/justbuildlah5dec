// Photo / video capture. On a real AR session this uses WebXR camera-access.
// In the Street View demo, Google's panorama canvas can't be read directly,
// so we capture the tab (Chrome desktop) and mix in the microphone.
const Capture = (() => {
  let recorder = null, chunks = [], streams = [];

  const canCaptureTab = () => !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

  async function save(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'TimeWalk' }); return; } catch (e) { /* cancelled */ }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function tabStream() {
    return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true, preferCurrentTab: true, selfBrowserSurface: 'include' });
  }

  function stamp() { return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19); }

  return {
    async photo() {
      if (!canCaptureTab()) return UI.toast('Use your phone’s screenshot button for now. In-app photos come with live AR.');
      try {
        const s = await tabStream();
        const v = document.createElement('video');
        v.srcObject = s; v.muted = true; await v.play();
        await new Promise(r => setTimeout(r, 250));
        const c = document.createElement('canvas');
        c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext('2d').drawImage(v, 0, 0);
        s.getTracks().forEach(t => t.stop());
        c.toBlob(b => save(b, `timewalk-${stamp()}.png`), 'image/png');
        UI.toast('Photo saved');
      } catch (e) { UI.toast('Photo cancelled'); }
    },
    async startVideo() {
      if (!canCaptureTab()) { UI.toast('Use your phone’s screen recorder for the demo. In-app video comes with live AR.'); return false; }
      try {
        const s = await tabStream();
        streams = [s];
        const tracks = [...s.getVideoTracks()];
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
          streams.push(mic);
          const ctx = Sound.ensure();
          const dest = ctx.createMediaStreamDestination();
          ctx.createMediaStreamSource(mic).connect(dest);
          Sound.master().connect(dest);          // scene ambience
          if (s.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(dest);
          tracks.push(...dest.stream.getAudioTracks());
        } catch (e) { UI.toast('Recording without your voice (mic not allowed)'); }
        const type = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
        recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: type });
        chunks = [];
        recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: recorder.mimeType });
          save(blob, `timewalk-${stamp()}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`);
          streams.forEach(st => st.getTracks().forEach(t => t.stop()));
        };
        s.getVideoTracks()[0].onended = () => this.stopVideo();
        recorder.start(1000);
        return true;
      } catch (e) { UI.toast('Recording cancelled'); return false; }
    },
    stopVideo() {
      if (recorder && recorder.state !== 'inactive') { recorder.stop(); UI.toast('Video saved'); }
      recorder = null;
    },
    get recording() { return !!recorder; },
  };
})();
