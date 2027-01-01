/** 곁에 두는 소리. 파일 없이 그 자리에서 만든다. */
export type Amb = 'rain' | 'wave' | 'fire' | 'hum';
export const AMB: { k: Amb; t: string }[] = [
  { k: 'rain', t: '빗소리' },
  { k: 'wave', t: '파도' },
  { k: 'fire', t: '모닥불' },
  { k: 'hum', t: '낮은 소음' },
];
let ctx: AudioContext | null = null;
let stop: (() => void) | null = null;

function buf(c: AudioContext, kind: 'white' | 'brown' | 'crackle', sec = 6): AudioBuffer {
  const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate);
  const d = b.getChannelData(0);
  let l = 0;
  let pop = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w;
    else if (kind === 'brown') {
      l = (l + 0.02 * w) / 1.02;
      d[i] = l * 3.4;
    } else {
      if (Math.random() < 0.00016) pop = 0.3 + Math.random() * 0.7;
      d[i] = w * pop;
      pop *= 0.994;
    }
  }
  // 이음매가 들리지 않게 끝을 처음에 겹친다
  const n = c.sampleRate * 0.2;
  for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + d[d.length - n + i] * (1 - i / n);
  return b;
}
export function play(k: Amb | null): void {
  stop?.();
  stop = null;
  if (!k) return;
  ctx ??= new AudioContext();
  const c = ctx;
  void c.resume();
  const out = c.createGain();
  out.gain.setValueAtTime(0, c.currentTime);
  out.gain.linearRampToValueAtTime(0.5, c.currentTime + 1.6);
  out.connect(c.destination);
  const nodes: AudioScheduledSourceNode[] = [];
  const loop = (b: AudioBuffer, type: BiquadFilterType, f: number, g: number) => {
    const s = c.createBufferSource();
    s.buffer = b;
    s.loop = true;
    const q = c.createBiquadFilter();
    q.type = type;
    q.frequency.value = f;
    const a = c.createGain();
    a.gain.value = g;
    s.connect(q).connect(a).connect(out);
    s.start(0, Math.random() * 4);
    nodes.push(s);
    return a;
  };
  if (k === 'rain') {
    loop(buf(c, 'white'), 'bandpass', 5200, 0.1);
    loop(buf(c, 'white'), 'lowpass', 900, 0.1);
    loop(buf(c, 'crackle'), 'highpass', 2500, 0.16);
  } else if (k === 'wave') {
    const a = loop(buf(c, 'brown'), 'lowpass', 700, 0.5);
    const h = loop(buf(c, 'white'), 'bandpass', 1800, 0.03);
    for (const [g, d] of [[a, 0.34], [h, 0.028]] as const) {
      const o = c.createOscillator();
      o.frequency.value = 0.09;
      const m = c.createGain();
      m.gain.value = d;
      o.connect(m).connect(g.gain);
      o.start();
      nodes.push(o);
    }
  } else if (k === 'fire') {
    loop(buf(c, 'brown'), 'lowpass', 420, 0.5);
    loop(buf(c, 'crackle', 9), 'highpass', 1200, 0.55);
  } else loop(buf(c, 'brown'), 'lowpass', 300, 0.9);
  stop = () => {
    out.gain.cancelScheduledValues(c.currentTime);
    out.gain.setTargetAtTime(0, c.currentTime, 0.25);
    setTimeout(() => {
      nodes.forEach((n) => n.stop());
      out.disconnect();
    }, 1500);
  };
}
/** 해가 넘어갈 때의 종소리 한 번 */
export function chime(): void {
  ctx ??= new AudioContext();
  const c = ctx;
  void c.resume();
  [523.25, 784, 1046.5].forEach((f, i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0, c.currentTime + i * 0.16);
    g.gain.linearRampToValueAtTime(0.09 / (i + 1), c.currentTime + i * 0.16 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + i * 0.16 + 2.4);
    o.connect(g).connect(c.destination);
    o.start(c.currentTime + i * 0.16);
    o.stop(c.currentTime + i * 0.16 + 2.6);
  });
}
