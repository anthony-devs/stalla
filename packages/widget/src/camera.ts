export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CamState {
  cx: number;
  cy: number;
  s: number;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** One camera shared by the SVG sections and the Canvas seats so they never drift apart. */
export class Camera {
  cx = 0;
  cy = 0;
  s = 1;
  w = 1;
  h = 1;
  minS = 0.1;
  maxS = 12;
  private anim = 0;

  constructor(private onChange: () => void) {}

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  toScreen(x: number, y: number): [number, number] {
    return [(x - this.cx) * this.s + this.w / 2, (y - this.cy) * this.s + this.h / 2];
  }

  toWorld(sx: number, sy: number): [number, number] {
    return [(sx - this.w / 2) / this.s + this.cx, (sy - this.h / 2) / this.s + this.cy];
  }

  fitState(b: Bounds, pad = 24, bias = { x: 0, y: 0 }): CamState {
    const bw = b.maxX - b.minX;
    const bh = b.maxY - b.minY;
    const s = Math.min((this.w - pad * 2) / bw, (this.h - pad * 2) / bh);
    return { cx: (b.minX + b.maxX) / 2 - bias.x / s, cy: (b.minY + b.maxY) / 2 - bias.y / s, s };
  }

  set(st: CamState) {
    cancelAnimationFrame(this.anim);
    this.cx = st.cx;
    this.cy = st.cy;
    this.s = Math.min(this.maxS, Math.max(this.minS, st.s));
    this.onChange();
  }

  animateTo(st: CamState, ms = 650, instant = false) {
    cancelAnimationFrame(this.anim);
    if (instant) return this.set(st);
    const from = { cx: this.cx, cy: this.cy, s: this.s };
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const k = ease(t);
      // Interpolate scale in log space so zooming feels even.
      this.s = Math.exp(Math.log(from.s) + (Math.log(st.s) - Math.log(from.s)) * k);
      this.cx = from.cx + (st.cx - from.cx) * k;
      this.cy = from.cy + (st.cy - from.cy) * k;
      this.onChange();
      if (t < 1) this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  stop() {
    cancelAnimationFrame(this.anim);
  }

  zoomAt(sx: number, sy: number, factor: number) {
    this.stop();
    const [wx, wy] = this.toWorld(sx, sy);
    this.s = Math.min(this.maxS, Math.max(this.minS, this.s * factor));
    this.cx = wx - (sx - this.w / 2) / this.s;
    this.cy = wy - (sy - this.h / 2) / this.s;
    this.onChange();
  }

  panBy(dx: number, dy: number) {
    this.stop();
    this.cx -= dx / this.s;
    this.cy -= dy / this.s;
    this.onChange();
  }
}
