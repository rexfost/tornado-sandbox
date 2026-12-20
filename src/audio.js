export class WindAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
  }

  start() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;

    const length = Math.floor(ctx.sampleRate * 4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 6;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    this.band = ctx.createBiquadFilter();
    this.band.type = "bandpass";
    this.band.frequency.value = 320;
    this.band.Q.value = 0.7;

    this.low = ctx.createBiquadFilter();
    this.low.type = "lowpass";
    this.low.frequency.value = 900;

    this.gain = ctx.createGain();
    this.gain.gain.value = 0;

    src.connect(this.band).connect(this.low).connect(this.gain).connect(ctx.destination);
    src.start();

    // Slow movement so the wind never sits still.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.23;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 140;
    lfo.connect(lfoDepth).connect(this.band.frequency);
    lfo.start();
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) {
      this.start();
      if (this.ctx.state === "suspended") this.ctx.resume();
    } else if (this.gain) {
      this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    }
  }

  update(tornado, camera, paused) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const p = tornado.tuning;
    const dx = camera.position.x - tornado.x;
    const dy = camera.position.y - 10;
    const dz = camera.position.z - tornado.z;
    const dist = Math.hypot(dx, dy, dz);
    const proximity = Math.min(1, 45 / Math.max(dist, 12));
    const energy = Math.min(1, (p.wind / 85) * (0.55 + 0.45 * p.strength));

    this.gain.gain.setTargetAtTime(paused ? 0.02 : 0.04 + 0.5 * energy * proximity, now, 0.25);
    this.band.frequency.setTargetAtTime(180 + p.wind * 7, now, 0.4);
    this.low.frequency.setTargetAtTime(500 + p.wind * 18, now, 0.4);
  }
}
