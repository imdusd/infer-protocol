// /deposits' atmosphere (Deposits.tsx): a field of gold dust drifting up a dark ground, and the music loop.
// Both are light on purpose (the page runs inside an X post and on phones): one small canvas at most at 2× and 30
// frames a second, paused while the tab is hidden and drawn once, still, under prefers-reduced-motion; and a 32 s
// loop (scripts/deposits-loop.py, ~320 KB) fetched only when the visitor turns the sound on.
import loopUrl from "./deposits-loop.mp3";

type Mote = { x: number; y: number; r: number; v: number; a: number; p: number };

/** Draws the field into `canvas` until the returned function is called. */
export function startField(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => undefined;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0;
  let h = 0;
  let motes: Mote[] = [];
  const seed = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round(Math.min(90, (w * h) / 5000));
    motes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.4 + Math.random() * 1.3,
      v: 4 + Math.random() * 10,
      a: 0.15 + Math.random() * 0.5,
      p: Math.random() * Math.PI * 2,
    }));
  };
  const draw = (time: number, dt: number) => {
    ctx.clearRect(0, 0, w, h);
    for (const m of motes) {
      m.y -= m.v * dt;
      m.x += Math.sin(time / 4000 + m.p) * 3 * dt;
      if (m.y < -4) {
        m.y = h + 4;
        m.x = Math.random() * w;
      }
      const twinkle = 0.65 + 0.35 * Math.sin(time / 900 + m.p * 3);
      ctx.globalAlpha = m.a * twinkle;
      ctx.fillStyle = m.r > 1.2 ? "#f6d58a" : "#e3b04b";
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  seed();
  const ro = new ResizeObserver(() => {
    seed();
    if (still) draw(0, 0);
  });
  ro.observe(canvas);
  if (still) {
    draw(0, 0);
    return () => ro.disconnect();
  }
  let raf = 0;
  let last = 0;
  const frame = (time: number) => {
    raf = requestAnimationFrame(frame);
    if (time - last < 33) return; // ~30 frames a second is plenty for dust
    const dt = last ? Math.min(0.1, (time - last) / 1000) : 0;
    last = time;
    draw(time, dt);
  };
  const visibility = () => {
    cancelAnimationFrame(raf);
    last = 0;
    if (document.visibilityState === "visible") raf = requestAnimationFrame(frame);
  };
  document.addEventListener("visibilitychange", visibility);
  visibility();
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener("visibilitychange", visibility);
    ro.disconnect();
  };
}

/**
 * The music: one AudioContext and one looping buffer (gapless, unlike <audio loop>), made on the first play, which
 * must come from a tap (browsers and X's frame refuse sound before one). Nothing is remembered across visits.
 */
export function createLoop() {
  let ac: AudioContext | undefined;
  let gain: GainNode | undefined;
  let buffer: Promise<AudioBuffer> | undefined;
  let source: AudioBufferSourceNode | undefined;
  let on = false;
  const fade = (to: number, s: number) => {
    if (!ac || !gain) return;
    const now = ac.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(to, now + s);
  };
  const visibility = () => {
    if (!ac) return;
    if (document.visibilityState === "hidden") void ac.suspend();
    else if (on) void ac.resume();
  };
  return {
    /** Starts (or resumes) the loop. Throws if the browser cannot play it. */
    async play() {
      on = true;
      if (!ac) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) throw Error("no Web Audio");
        ac = new Ctx();
        gain = ac.createGain();
        gain.gain.value = 0;
        gain.connect(ac.destination);
        document.addEventListener("visibilitychange", visibility);
      }
      await ac.resume();
      if (!buffer) {
        const ctx = ac;
        buffer = fetch(loopUrl)
          .then((r) => {
            if (!r.ok) throw Error(`music answered ${r.status}`);
            return r.arrayBuffer();
          })
          .then((bytes) => ctx.decodeAudioData(bytes));
        buffer.catch(() => (buffer = undefined));
      }
      const b = await buffer;
      if (!on) return;
      if (!source) {
        source = ac.createBufferSource();
        source.buffer = b;
        source.loop = true;
        source.connect(gain!);
        source.start();
      }
      fade(0.8, 1.5);
    },
    pause() {
      on = false;
      fade(0, 0.4);
      const ctx = ac;
      setTimeout(() => !on && ctx && void ctx.suspend(), 450);
    },
    close() {
      on = false;
      document.removeEventListener("visibilitychange", visibility);
      void ac?.close();
      ac = undefined;
      source = undefined;
      buffer = undefined;
    },
  };
}
