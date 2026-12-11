import {
  frontLabel,
  LocalHoldService,
  bestTogether,
  findTogether,
  generateArena,
  initialSoldSeats,
  openCount,
  simulateCrowd,
  type Hold,
  type Seat,
  type SeatBackend,
  type SeatChange,
  type Section,
  type Tier,
  type Venue,
} from "@stalla/core";
import { Camera } from "./camera";
import { FONT_HREF, styles } from "./styles";
import { RemoteHoldService, formatEventDate } from "./remote";
import { renderSeatView, type ViewLayers } from "./view";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Camera scale (px per world unit) at which individual seats appear. */
const SEAT_ZOOM = 1.9;
const SEAT_HALF = 2.3;

type Mode = "light" | "dark";
interface Palette {
  tier: Record<Tier, string>;
  heat: string[];
  seat: { open: string; courtside: string; sold: string; held: string; mine: string; dim: string; hover: string };
  court: { fill: string; stroke: string; lines: string };
}
const PALETTES: Record<Mode, Palette> = {
  dark: {
    tier: { courtside: "#8f8a83", lower: "#6c6a6a", upper: "#535358" },
    heat: ["#4d5262", "#6f6ca8", "#a5a0ff", "#c9a27a"],
    seat: { open: "#3b3d46", courtside: "#4d473f", sold: "#5b5e69", held: "#8c7458", mine: "#a5a0ff", dim: "#26272c", hover: "#f4f4f6" },
    court: { fill: "#25262b", stroke: "rgba(255,255,255,0.14)", lines: "rgba(255,255,255,0.1)" },
  },
  light: {
    tier: { courtside: "#b3aca2", lower: "#c9c7c6", upper: "#dddcdf" },
    heat: ["#d6d8e0", "#b4b0ee", "#7b74f0", "#c9a27a"],
    seat: { open: "#dcdde3", courtside: "#e6dccf", sold: "#a3a6b0", held: "#c9a27a", mine: "#7b74f0", dim: "#f0f0f3", hover: "#1c1d22" },
    court: { fill: "#ececef", stroke: "rgba(0,0,0,0.12)", lines: "rgba(0,0,0,0.08)" },
  },
};

const ICON = {
  plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  seat: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 11V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5"/><path d="M4 11h16v5H4z"/><path d="M6 16v4M18 16v4"/></svg>',
  card: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/></svg>',
  qr: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/></svg>',
  down: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
};
const CHEV = '<span class="chev">›››</span>';

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function heatColor(t: number, heat: string[]): string {
  const x = Math.max(0, Math.min(0.9999, t)) * (heat.length - 1);
  const i = Math.floor(x);
  const a = hexToRgb(heat[i]!);
  const b = hexToRgb(heat[i + 1]!);
  const f = x - i;
  return `rgb(${a.map((v, k) => Math.round(v + (b[k]! - v) * f)).join(",")})`;
}

function pointInPoly(x: number, y: number, pts: { x: number; y: number }[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export interface StallaEventInfo {
  name: string;
  date: string;
}

/**
 * <stalla-map> — drop-in seat picker.
 * With no `venue`/`service` set it runs a self-contained demo arena with a simulated crowd.
 */
export class StallaMap extends HTMLElement {
  venue!: Venue;
  service!: SeatBackend;
  sessionId = `fan_${Math.random().toString(36).slice(2, 8)}`;
  eventInfo: StallaEventInfo = { name: "Kestrel Hawks vs Ashford Owls", date: "Sat 14 Feb · 7:30 PM" };

  private root!: ShadowRoot;
  private cam = new Camera(() => this.onCamera());
  private stage!: HTMLDivElement;
  private world!: SVGGElement;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private panelBody!: HTMLDivElement;
  private footer!: HTMLDivElement;
  private tip!: HTMLDivElement;
  private toastEl!: HTMLDivElement;
  private backBtn!: HTMLButtonElement;
  private doneEl!: HTMLDivElement;
  private viewWrap!: HTMLDivElement;
  private viewLayers!: ViewLayers;
  private viewCap!: HTMLDivElement;

  private dpr = 1;
  private mode: Mode = "dark";
  private pal: Palette = PALETTES.dark;
  private courtRect!: SVGRectElement;
  private courtLines!: SVGPathElement;
  private mq = matchMedia("(prefers-color-scheme: light)");
  private onMq = () => this.applyTheme();
  private reduceMotion = false;
  private secEls = new Map<string, { path: SVGPathElement; label: SVGTextElement }>();
  private sectionById = new Map<string, Section>();
  private seatById = new Map<string, Seat>();
  private bestValue = new Set<string>();
  private priceRange = { min: 0, max: 1 };
  private runCache = new Map<string, Set<string>>();

  private focused: Section | undefined;
  private selected = new Set<string>();
  private hoverSeat: Seat | undefined;
  private viewSeatId = "";
  private heat = false;
  private budget = Infinity;
  private group = 2;
  private hold: Hold | undefined;

  private dirty = false;
  private seatsShown = false;
  private stopCrowd: (() => void) | undefined;
  private unsub: (() => void) | undefined;
  private timerIv: ReturnType<typeof setInterval> | undefined;
  private toastT: ReturnType<typeof setTimeout> | undefined;
  private panelT: ReturnType<typeof setTimeout> | undefined;
  private viewT: ReturnType<typeof setTimeout> | undefined;
  private ro: ResizeObserver | undefined;

  private started = false;
  private remote: RemoteHoldService | undefined;
  private busy = false;

  /**
   * Live mode: <stalla-map api="…" key="pk_…" event="…" checkout="demo|external">.
   * With none of those it runs the offline demo with a simulated crowd.
   */
  async connectedCallback() {
    if (this.started) return;
    this.started = true;
    this.root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    this.loadFont();
    if (!this.venue) {
      const api = this.getAttribute("api");
      const key = this.getAttribute("key");
      const eventId = this.getAttribute("event");
      if (api && key && eventId) {
        this.root.innerHTML = `<style>${styles}</style><div class="loading"><span></span>Loading seats…</div>`;
        this.applyMode();
        try {
          const checkout = this.getAttribute("checkout") === "demo" ? "demo" : "external";
          const r = await RemoteHoldService.load({
            api,
            key,
            eventId,
            checkout,
            onWaiting: () => {
              const l = this.root?.querySelector(".loading");
              if (l) l.innerHTML = "<span></span>Waking up the demo. This can take up to a minute…";
            },
          });
          this.venue = r.venue;
          this.service = this.remote = r.service;
          this.eventInfo = { name: r.event.name, date: formatEventDate(r.event.startsAt) };
        } catch (e) {
          this.root.innerHTML = `<style>${styles}</style><div class="loading">${esc((e as Error).message)}</div>`;
          return;
        }
      } else {
        this.venue = generateArena();
        const local = new LocalHoldService(this.venue, { sold: initialSoldSeats(this.venue) });
        this.service = local;
        this.stopCrowd = simulateCrowd(local, this.venue);
      }
    }
    this.init();
  }

  private loadFont() {
    // Fonts can't be declared inside a shadow root, so load Onest once on the page.
    if (!document.querySelector(`link[href="${FONT_HREF}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = FONT_HREF;
      document.head.appendChild(link);
    }
  }

  private applyMode() {
    const t = this.getAttribute("theme");
    this.mode = t === "light" || t === "dark" ? t : this.mq.matches ? "light" : "dark";
    this.dataset.mode = this.mode;
  }

  private init() {
    this.reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.index();
    this.build();
    this.applyTheme();
    this.mq.addEventListener("change", this.onMq);
    this.unsub = this.service.subscribe((c) => this.onSeatChanges(c));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.stage);
    this.resize();
    this.cam.set(this.overview());
    this.renderPanel();
  }

  disconnectedCallback() {
    this.stopCrowd?.();
    this.remote?.close();
    this.started = false;
    this.unsub?.();
    this.ro?.disconnect();
    clearInterval(this.timerIv);
    this.mq.removeEventListener("change", this.onMq);
  }

  static get observedAttributes() {
    return ["theme"];
  }

  attributeChangedCallback() {
    if (this.panelBody) this.applyTheme();
  }

  /** theme="light" | "dark" | "auto" (default: follow the system). */
  private applyTheme() {
    this.applyMode();
    this.pal = PALETTES[this.mode];
    const c = this.pal.court;
    this.courtRect.setAttribute("fill", c.fill);
    this.courtRect.setAttribute("stroke", c.stroke);
    this.courtLines.setAttribute("stroke", c.lines);
    this.root.querySelectorAll<HTMLElement>(".legend i").forEach((i) => {
      i.style.background = this.pal.seat[i.dataset.k as keyof Palette["seat"]];
    });
    this.styleSections();
    this.markDirty();
    if (this.panelBody) this.renderPanel();
  }

  // ---------- setup ----------

  private index() {
    const prices = this.venue.sections.map((s) => s.price);
    this.priceRange = { min: Math.min(...prices), max: Math.max(...prices) };
    for (const sec of this.venue.sections) {
      this.sectionById.set(sec.id, sec);
      for (const s of sec.seats) this.seatById.set(s.id, s);
    }
    // Best value: closest to centre court and the floor, per dollar.
    const scored = this.venue.sections
      .filter((s) => s.tier !== "courtside")
      .map((s) => {
        const ang = Math.atan2(s.center.y, s.center.x);
        const sideline = 1 - Math.abs(Math.cos(ang));
        const near = s.tier === "lower" ? 1 : 0.55;
        return { id: s.id, v: (0.5 + sideline * 0.5) * near / s.price };
      })
      .sort((a, b) => b.v - a.v);
    for (const s of scored.slice(0, 3)) this.bestValue.add(s.id);
  }

  private build() {
    const maxPrice = this.priceRange.max;
    this.root.innerHTML = `
      <style>${styles}</style>
      <div class="root">
        <div class="stage">
          <svg aria-label="Venue map"><g class="world"></g></svg>
          <canvas></canvas>
          <div class="topbar">
            <button class="pill heat" aria-pressed="false">Price view</button>
            <label class="pill"><span class="k">Budget</span><input type="range" min="50" max="${maxPrice}" step="10" value="${maxPrice}" aria-label="Maximum price per seat"><span class="val">Any</span></label>
            <div class="pill"><span class="k">Seats</span><button class="step" data-d="-1" aria-label="Fewer">−</button><span class="grp">${this.group}</span><button class="step" data-d="1" aria-label="More">+</button></div>
          </div>
          <div class="legend"><span><i data-k="open"></i>Available</span><span><i data-k="sold"></i>Reserved</span><span><i data-k="held"></i>On hold</span><span><i data-k="mine"></i>Selected</span></div>
          <button class="pill back" hidden>← Back to map</button>
          <div class="zoom"><button class="sq-btn" data-z="1.5" aria-label="Zoom in">${ICON.plus}</button><button class="sq-btn" data-z="0.67" aria-label="Zoom out">${ICON.minus}</button></div>
          <div class="tip"></div>
          <div class="toast" role="status"></div>
        </div>
        <aside class="panel">
          <div class="panel-scroll"></div>
          <div class="footer"></div>
        </aside>
        <div class="done" hidden></div>
      </div>`;
    const $ = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;
    this.stage = $(".stage");
    this.world = $(".world");
    this.canvas = $("canvas");
    this.ctx = this.canvas.getContext("2d")!;
    this.panelBody = $(".panel-scroll");
    this.footer = $(".footer");
    this.tip = $(".tip");
    this.toastEl = $(".toast");
    this.backBtn = $(".back");
    this.doneEl = $(".done");

    // view-from-seat element is created once and moved into the panel when needed
    this.viewWrap = document.createElement("div");
    this.viewWrap.className = "view";
    const mk = () => this.viewWrap.appendChild(document.createElement("canvas"));
    this.viewLayers = { far: mk(), court: mk(), near: mk() };
    this.viewCap = this.viewWrap.appendChild(document.createElement("div"));
    this.viewCap.className = "cap";
    this.bindParallax();

    this.drawSections();
    this.bindStage();

    $<HTMLButtonElement>(".heat").addEventListener("click", (e) => {
      this.heat = !this.heat;
      const b = e.currentTarget as HTMLButtonElement;
      b.classList.toggle("on", this.heat);
      b.setAttribute("aria-pressed", String(this.heat));
      this.styleSections();
    });
    const range = $<HTMLInputElement>("input[type=range]");
    const val = $<HTMLSpanElement>(".val");
    range.addEventListener("input", () => {
      const v = Number(range.value);
      this.budget = v >= maxPrice ? Infinity : v;
      val.textContent = this.budget === Infinity ? "Any" : money(v);
      this.styleSections();
      this.markDirty();
    });
    this.root.querySelectorAll<HTMLButtonElement>(".step").forEach((b) =>
      b.addEventListener("click", () => {
        this.group = Math.max(1, Math.min(8, this.group + Number(b.dataset.d)));
        $<HTMLSpanElement>(".grp").textContent = String(this.group);
        this.runCache.clear();
        this.styleSections();
        this.markDirty();
        this.renderPanel();
      }),
    );
    this.root.querySelectorAll<HTMLButtonElement>(".zoom button").forEach((b) =>
      b.addEventListener("click", () => this.cam.zoomAt(this.cam.w / 2, this.cam.h / 2, Number(b.dataset.z))),
    );
    this.backBtn.addEventListener("click", () => {
      this.focused = undefined;
      this.cam.animateTo(this.overview(), 600, this.reduceMotion);
      this.renderPanel();
    });
    this.panelBody.addEventListener("click", (e) => this.onPanelClick(e));
    this.footer.addEventListener("click", (e) => this.onPanelClick(e));
    this.doneEl.addEventListener("click", (e) => this.onPanelClick(e));
  }

  private drawSections() {
    const frag = document.createDocumentFragment();
    // court
    const { width: cw, height: ch } = this.venue.court;
    const court = (this.courtRect = document.createElementNS(SVG_NS, "rect"));
    Object.entries({ x: -cw / 2, y: -ch / 2, width: cw, height: ch, rx: 3, "stroke-width": 1 }).forEach(([k, v]) =>
      court.setAttribute(k, String(v)),
    );
    frag.appendChild(court);
    const lines = (this.courtLines = document.createElementNS(SVG_NS, "path"));
    lines.setAttribute(
      "d",
      `M0 ${-ch / 2}V${ch / 2} M${-cw / 2} -24H${-cw / 2 + 57}V24H${-cw / 2} M${cw / 2} -24H${cw / 2 - 57}V24H${cw / 2}` +
        ` M18 0A18 18 0 1 1 -18 0A18 18 0 1 1 18 0`,
    );
    lines.setAttribute("stroke-width", "1");
    lines.setAttribute("fill", "none");
    frag.appendChild(lines);
    const courtLabel = document.createElementNS(SVG_NS, "text");
    courtLabel.setAttribute("class", "court-label");
    courtLabel.textContent = ({ court: "COURT", stage: "STAGE", pitch: "PITCH", open: "FLOOR" } as Record<string, string>)[this.venue.floor ?? "court"] ?? "COURT";
    frag.appendChild(courtLabel);

    for (const sec of this.venue.sections) {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", "M" + sec.outline.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L") + "Z");
      path.setAttribute("class", "sec");
      path.setAttribute("stroke-width", "0.8");
      path.dataset.id = sec.id;
      frag.appendChild(path);
      const label = document.createElementNS(SVG_NS, "text");
      label.setAttribute("class", "sec-label");
      label.setAttribute("x", sec.center.x.toFixed(1));
      label.setAttribute("y", sec.center.y.toFixed(1));
      label.textContent = sec.id;
      frag.appendChild(label);
      this.secEls.set(sec.id, { path, label });
    }
    this.world.appendChild(frag);
    this.styleSections();
  }

  // ---------- state helpers ----------

  private availableToMe = (id: string) => this.service.isAvailableTo(id, this.sessionId);

  private runsFor(sec: Section): Set<string> {
    let set = this.runCache.get(sec.id);
    if (!set) {
      set = new Set(findTogether(sec, this.group, this.availableToMe).flat());
      this.runCache.set(sec.id, set);
    }
    return set;
  }

  private sectionUsable(sec: Section) {
    return sec.price <= this.budget && this.runsFor(sec).size > 0;
  }

  private overview() {
    return this.cam.fitState(this.venue.bounds, this.cam.w < 600 ? 10 : 56, { x: 0, y: this.cam.w < 600 ? 0 : 20 });
  }

  // ---------- rendering ----------

  private resize() {
    const r = this.stage.getBoundingClientRect();
    const wasOverview = !this.focused && this.cam.w > 1;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cam.resize(r.width, r.height);
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    if (wasOverview) this.cam.set(this.overview());
    else this.onCamera();
    this.viewSeatId = "";
    this.scheduleView();
  }

  private onCamera() {
    const { cx, cy, s, w, h } = this.cam;
    this.world.setAttribute("transform", `translate(${w / 2 - cx * s} ${h / 2 - cy * s}) scale(${s})`);
    const show = s >= SEAT_ZOOM;
    if (show !== this.seatsShown) {
      this.seatsShown = show;
      this.styleSections();
    }
    this.backBtn.hidden = !this.focused && s < SEAT_ZOOM;
    this.markDirty();
  }

  private styleSections() {
    const { min, max } = this.priceRange;
    for (const sec of this.venue.sections) {
      const el = this.secEls.get(sec.id)!;
      const usable = this.sectionUsable(sec);
      const color = this.heat ? heatColor(Math.log(sec.price / min) / Math.log(max / min), this.pal.heat) : this.pal.tier[sec.tier];
      el.path.setAttribute("fill", color);
      el.path.setAttribute("stroke", this.focused === sec ? (this.mode === "dark" ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.55)") : "none");
      el.path.setAttribute("stroke-width", "1");
      el.path.setAttribute("fill-opacity", this.seatsShown ? (usable ? "0.07" : "0.03") : usable ? "0.92" : "0.22");
      el.label.style.opacity = this.seatsShown ? "0" : usable ? "1" : "0.35";
    }
  }

  private markDirty() {
    if (this.dirty) return;
    this.dirty = true;
    requestAnimationFrame(() => {
      this.dirty = false;
      this.drawSeats();
    });
  }

  private drawSeats() {
    const { ctx, dpr, cam } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.seatsShown) return;
    ctx.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, dpr * (cam.w / 2 - cam.cx * cam.s), dpr * (cam.h / 2 - cam.cy * cam.s));
    const [x0, y0] = cam.toWorld(0, 0);
    const [x1, y1] = cam.toWorld(cam.w, cam.h);

    const buckets = new Map<string, Seat[]>();
    const push = (c: string, s: Seat) => {
      let b = buckets.get(c);
      if (!b) buckets.set(c, (b = []));
      b.push(s);
    };
    const mine: Seat[] = [];
    for (const sec of this.venue.sections) {
      const b = sec.bounds;
      if (b.maxX < x0 || b.minX > x1 || b.maxY < y0 || b.minY > y1) continue;
      const usable = sec.price <= this.budget;
      const runs = this.runsFor(sec);
      const SEAT = this.pal.seat;
      const base = sec.tier === "courtside" ? SEAT.courtside : SEAT.open;
      for (const seat of sec.seats) {
        if (this.selected.has(seat.id)) {
          mine.push(seat);
          continue;
        }
        const st = this.service.state(seat.id);
        if (st.kind === "sold") push(SEAT.sold, seat);
        else if (st.kind === "held") push(st.sessionId === this.sessionId ? SEAT.mine : SEAT.held, seat);
        else if (!usable || !runs.has(seat.id)) push(SEAT.dim, seat);
        else push(base, seat);
      }
    }
    for (const [color, seats] of buckets) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const s of seats) ctx.roundRect(s.x - SEAT_HALF, s.y - SEAT_HALF, SEAT_HALF * 2, SEAT_HALF * 2, 0.9);
      ctx.fill();
    }
    if (mine.length) {
      ctx.fillStyle = this.pal.seat.mine;
      ctx.beginPath();
      for (const s of mine) ctx.roundRect(s.x - SEAT_HALF, s.y - SEAT_HALF, SEAT_HALF * 2, SEAT_HALF * 2, 0.9);
      ctx.fill();
    }
    if (this.hoverSeat) {
      const h = this.hoverSeat;
      ctx.fillStyle = this.selected.has(h.id) ? this.pal.seat.mine : this.pal.seat.hover;
      ctx.beginPath();
      ctx.roundRect(h.x - SEAT_HALF, h.y - SEAT_HALF, SEAT_HALF * 2, SEAT_HALF * 2, 0.9);
      ctx.fill();
    }
  }

  // ---------- input ----------

  private bindStage() {
    const pts = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number; t: number } | undefined;
    let moved = 0;
    let pinch = 0;

    const local = (e: PointerEvent | WheelEvent) => {
      const r = this.stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    this.stage.addEventListener("pointerdown", (e) => {
      if ((e.target as Element).closest(".topbar, .zoom, .back")) return;
      this.stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, local(e));
      if (pts.size === 1) {
        start = { ...local(e), t: performance.now() };
        moved = 0;
      }
      if (pts.size === 2) {
        const [a, b] = [...pts.values()] as [{ x: number; y: number }, { x: number; y: number }];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });

    this.stage.addEventListener("pointermove", (e) => {
      const p = local(e);
      const prev = pts.get(e.pointerId);
      if (!prev) {
        if (e.pointerType === "mouse") this.onHover(p.x, p.y);
        return;
      }
      if (pts.size === 2) {
        pts.set(e.pointerId, p);
        const [a, b] = [...pts.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.cam.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
        pinch = d;
        moved += 10;
        return;
      }
      const dx = p.x - prev.x;
      const dy = p.y - prev.y;
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 6) {
        this.stage.classList.add("dragging");
        this.cam.panBy(dx, dy);
        this.tip.style.opacity = "0";
      }
      pts.set(e.pointerId, p);
    });

    const end = (e: PointerEvent) => {
      const wasTap = pts.size === 1 && moved <= 6 && start;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      this.stage.classList.remove("dragging");
      if (wasTap && e.type === "pointerup") this.onTap(start!.x, start!.y);
    };
    this.stage.addEventListener("pointerup", end);
    this.stage.addEventListener("pointercancel", end);
    this.stage.addEventListener("pointerleave", () => {
      this.tip.style.opacity = "0";
      if (this.hoverSeat) {
        this.hoverSeat = undefined;
        this.markDirty();
        this.scheduleView();
      }
    });
    this.stage.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const p = local(e);
        this.cam.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0016));
      },
      { passive: false },
    );
  }

  private seatAt(wx: number, wy: number): Seat | undefined {
    let best: Seat | undefined;
    let bestD = SEAT_HALF * 2;
    for (const sec of this.venue.sections) {
      const b = sec.bounds;
      if (wx < b.minX - 4 || wx > b.maxX + 4 || wy < b.minY - 4 || wy > b.maxY + 4) continue;
      for (const s of sec.seats) {
        const d = Math.hypot(s.x - wx, s.y - wy);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
    }
    return best;
  }

  private sectionAt(wx: number, wy: number) {
    return this.venue.sections.find((s) => {
      const b = s.bounds;
      return wx >= b.minX && wx <= b.maxX && wy >= b.minY && wy <= b.maxY && pointInPoly(wx, wy, s.outline);
    });
  }

  private onHover(sx: number, sy: number) {
    const [wx, wy] = this.cam.toWorld(sx, sy);
    const seat = this.seatsShown ? this.seatAt(wx, wy) : undefined;
    if (seat !== this.hoverSeat) {
      this.hoverSeat = seat;
      this.markDirty();
      this.scheduleView();
    }
    const sec = seat ? this.sectionById.get(seat.sectionId) : this.sectionAt(wx, wy);
    if (!sec) {
      this.tip.style.opacity = "0";
      return;
    }
    const open = openCount(sec, this.availableToMe);
    this.tip.innerHTML = seat
      ? `<b>${seat.row} - ${seat.number}</b><span class="sub">${money(sec.price)} · ${this.seatStatusText(seat.id)}</span>`
      : `<b>${esc(sec.label)}</b><span class="sub">from ${money(sec.price)} · ${open} open</span>`;
    this.tip.style.left = `${sx}px`;
    this.tip.style.top = `${sy}px`;
    this.tip.style.opacity = "1";
  }

  private seatStatusText(id: string) {
    if (this.selected.has(id)) return "Yours";
    const st = this.service.state(id);
    return st.kind === "open" ? "Available" : st.kind === "sold" ? "Reserved" : st.sessionId === this.sessionId ? "Held by you" : "On hold";
  }

  private onTap(sx: number, sy: number) {
    const [wx, wy] = this.cam.toWorld(sx, sy);
    if (this.seatsShown) {
      const seat = this.seatAt(wx, wy);
      if (seat) return this.toggleSeat(seat);
    }
    const sec = this.sectionAt(wx, wy);
    if (sec) this.focusSection(sec);
  }

  private focusSection(sec: Section) {
    if (sec.price > this.budget) this.toast(`${sec.label} is over your budget`);
    this.focused = sec;
    this.styleSections();
    const narrow = this.cam.w < 600;
    const st = this.cam.fitState(sec.bounds, narrow ? 24 : 70);
    st.s = Math.min(Math.max(st.s, SEAT_ZOOM * 1.15), narrow ? 3.6 : 3.0);
    this.cam.animateTo(st, 700, this.reduceMotion);
    this.viewSeatId = "";
    this.renderPanel();
  }

  private toggleSeat(seat: Seat) {
    if (this.hold) return this.toast("Release your hold to change seats");
    const sec = this.sectionById.get(seat.sectionId)!;
    if (this.focused !== sec) {
      this.focused = sec;
      this.styleSections();
    }
    if (this.selected.has(seat.id)) this.selected.delete(seat.id);
    else if (!this.availableToMe(seat.id)) return this.toast("That seat is taken");
    else if (this.selected.size >= this.service.maxSeats) return this.toast(`You can pick up to ${this.service.maxSeats} seats`);
    else {
      this.selected.add(seat.id);
      this.dispatch("seat:selected", { seatId: seat.id, sectionId: sec.id, price: sec.price });
    }
    this.lastPicked = seat;
    this.viewSeatId = "";
    this.markDirty();
    this.renderPanel();
  }
  private lastPicked: Seat | undefined;

  // ---------- live updates ----------

  private onSeatChanges(changes: SeatChange[]) {
    const touched = new Set<string>();
    const lost: string[] = [];
    for (const c of changes) {
      const seat = this.seatById.get(c.seatId);
      if (!seat) continue;
      touched.add(seat.sectionId);
      if (this.selected.has(c.seatId) && !this.availableToMe(c.seatId)) {
        this.selected.delete(c.seatId);
        lost.push(c.seatId);
      }
    }
    for (const id of touched) this.runCache.delete(id);
    if (lost.length) {
      const s = this.seatById.get(lost[0]!)!;
      this.toast(`Row ${s.row} Seat ${s.number} was just taken by someone else`);
      this.renderPanel();
    }
    this.markDirty();
    if (!this.seatsShown) this.styleSections();
    if (this.focused && touched.has(this.focused.id)) {
      clearTimeout(this.panelT);
      this.panelT = setTimeout(() => this.renderPanel(), 400);
    }
  }

  // ---------- view from seat ----------

  private currentViewSeat(): Seat | undefined {
    if (this.hoverSeat) return this.hoverSeat;
    if (this.lastPicked && this.selected.has(this.lastPicked.id)) return this.lastPicked;
    const sec = this.focused;
    if (!sec) return undefined;
    const midRow = sec.rows[Math.floor(sec.rows.length * 0.35)];
    const row = sec.seats.filter((s) => s.row === midRow);
    return row[Math.floor(row.length / 2)] ?? sec.seats[0];
  }

  private scheduleView() {
    clearTimeout(this.viewT);
    this.viewT = setTimeout(() => this.renderView(), 50);
  }

  private renderView() {
    const seat = this.currentViewSeat();
    if (!seat || !this.viewWrap.isConnected) return;
    const sec = this.sectionById.get(seat.sectionId)!;
    this.viewCap.textContent = `View from ${sec.id} · Row ${seat.row} · Seat ${seat.number}`;
    if (seat.id === this.viewSeatId) return;
    this.viewSeatId = seat.id;
    const r = this.viewWrap.getBoundingClientRect();
    if (r.width < 10) return;
    renderSeatView(this.viewLayers, this.venue, seat, (id) => this.service.state(id), r.width * 1.08, r.height * 1.08, this.dpr);
  }

  private bindParallax() {
    if (this.reduceMotion) return;
    const apply = (nx: number, ny: number) => {
      const { far, court, near } = this.viewLayers;
      far.style.transform = `translate(${nx * 3}px, ${ny * 2}px)`;
      court.style.transform = `translate(${nx * 7}px, ${ny * 4}px)`;
      near.style.transform = `translate(${nx * 14}px, ${ny * 8}px)`;
    };
    this.viewWrap.addEventListener("pointermove", (e) => {
      const r = this.viewWrap.getBoundingClientRect();
      apply(((e.clientX - r.left) / r.width - 0.5) * -2, ((e.clientY - r.top) / r.height - 0.5) * -2);
    });
    this.viewWrap.addEventListener("pointerleave", () => apply(0, 0));
    window.addEventListener("deviceorientation", (e) => {
      if (e.gamma == null || e.beta == null) return;
      apply(Math.max(-1, Math.min(1, e.gamma / 25)), Math.max(-1, Math.min(1, (e.beta - 45) / 25)));
    });
  }

  // ---------- panel ----------

  private renderPanel() {
    const sec = this.focused;
    const selected = [...this.selected].map((id) => this.seatById.get(id)!).filter(Boolean);
    const total = selected.reduce((sum, s) => sum + this.sectionById.get(s.sectionId)!.price, 0);
    const parts: string[] = [];
    const eventLine = `<div class="event-line">${esc(this.eventInfo.name)} · ${esc(this.eventInfo.date)}</div>`;

    if (!sec) {
      parts.push(`<div class="head">${eventLine}<h2 class="title">Choose seat zone</h2></div>`);
      const tiers: [Tier, string][] = [["courtside", frontLabel(this.venue.floor)], ["lower", "Lower Bowl"], ["upper", "Upper Level"]];
      const rows = tiers.map(([t, name]) => {
        const secs = this.venue.sections.filter((s) => s.tier === t);
        const p = secs.map((s) => s.price);
        const lo = Math.min(...p);
        const hi = Math.max(...p);
        const open = secs.reduce((n, s) => n + openCount(s, this.availableToMe), 0);
        const all = secs.reduce((n, s) => n + s.seats.length, 0);
        const last = open / all < 0.25 ? '<span class="tag">Last seats</span>' : "";
        return `<div class="zone"><span class="name"><i style="background:${this.pal.tier[t]}"></i>${name}</span>${last}<span class="amt">${lo === hi ? money(lo) : `${money(lo)} – ${money(hi)}`}</span></div>`;
      });
      const best = [...this.bestValue].map((id) => {
        const s = this.sectionById.get(id)!;
        return `<button class="zone link-row" data-action="focus" data-id="${s.id}"><span class="name">${esc(s.label)}</span><span class="amt">${money(s.price)}</span></button>`;
      });
      parts.push(
        `<div class="zones">${rows.join("")}</div>`,
        `<div><div class="eyebrow">Best value</div><div class="zones">${best.join("")}</div></div>`,
        `<p class="hint">Tap a section on the map to see its seats and the view from them.</p>`,
      );
    } else {
      const open = openCount(sec, this.availableToMe);
      const links = `<div class="head-links"><button class="link" data-action="back">Back to map</button>${
        this.hold ? "" : `<button class="link" data-action="best">Best ${this.group} together</button>`
      }</div>`;
      parts.push(
        `<div class="head">${eventLine}<div class="head-row"><h2 class="title">${esc(sec.label)}</h2>${links}</div><div class="meta"><span><b>${money(sec.price)}</b> / seat</span><span><b>${open}</b> available</span><span><b>${sec.rows.length}</b> rows</span>${open < 25 ? '<span class="tag" style="margin:0">Last seats</span>' : ""}</div></div>`,
        `<div data-slot="view"></div>`,
      );
    }

    if (selected.length) {
      parts.push(
        `<div><div class="eyebrow">Your seats</div><div class="seats">${selected
          .map((s) => {
            const p = this.sectionById.get(s.sectionId)!.price;
            return `<div class="seat-line"><span><i class="sq"></i>${s.sectionId} · Row ${s.row} · Seat ${s.number}</span><span><span class="amt">${money(p)}</span>${this.hold ? "" : `<button data-action="remove" data-id="${s.id}" aria-label="Remove">×</button>`}</span></div>`;
          })
          .join("")}</div></div>`,
      );
    }
    this.panelBody.innerHTML = parts.join("");
    const slot = this.panelBody.querySelector('[data-slot="view"]');
    if (slot) {
      slot.replaceWith(this.viewWrap);
      requestAnimationFrame(() => this.renderView());
    }

    if (this.hold) {
      this.footer.innerHTML = `<div class="total"><span class="eyebrow">Held for you</span><span class="timer"></span></div>
        <button class="cta" data-action="checkout"><span class="ico">${ICON.card}</span><span class="lbl">Checkout · ${money(total)}</span>${CHEV}</button>
        <button class="ghost" data-action="release">Release seats</button>`;
      this.tickTimer();
    } else {
      this.footer.innerHTML = `<div class="total"><span class="eyebrow">${selected.length} seat${selected.length === 1 ? "" : "s"}</span><span class="sum">${money(total)}</span></div>
        <button class="cta" data-action="hold" ${selected.length ? "" : "disabled"}><span class="ico">${ICON.seat}</span><span class="lbl">Hold seats for 10 min</span>${CHEV}</button>`;
    }
  }

  private onPanelClick(e: Event) {
    const el = (e.target as Element).closest<HTMLElement>("[data-action]");
    if (!el) return;
    const id = el.dataset.id ?? "";
    switch (el.dataset.action) {
      case "focus": {
        const s = this.sectionById.get(id);
        if (s) this.focusSection(s);
        break;
      }
      case "back":
        this.focused = undefined;
        this.styleSections();
        this.cam.animateTo(this.overview(), 600, this.reduceMotion);
        this.renderPanel();
        break;
      case "remove":
        this.selected.delete(id);
        this.viewSeatId = "";
        this.markDirty();
        this.renderPanel();
        break;
      case "best": {
        if (!this.focused) break;
        const run = bestTogether(this.focused, this.group, this.availableToMe);
        if (!run) {
          this.toast(`No ${this.group} seats together left in ${this.focused.id}. Try another section.`);
          break;
        }
        this.selected = new Set(run);
        this.lastPicked = this.seatById.get(run[0]!);
        this.viewSeatId = "";
        this.markDirty();
        this.renderPanel();
        break;
      }
      case "hold":
        void this.holdSeats();
        break;
      case "release":
        if (this.hold) void this.service.release(this.hold.id);
        this.endHold();
        break;
      case "checkout":
        void this.checkout();
        break;
      case "done":
        this.doneEl.hidden = true;
        this.selected.clear();
        this.renderPanel();
        this.markDirty();
        break;
    }
  }

  // ---------- holds ----------

  private async holdSeats() {
    if (this.busy) return;
    this.busy = true;
    const btn = this.footer.querySelector<HTMLButtonElement>('[data-action="hold"]');
    if (btn) btn.disabled = true;
    let res: Awaited<ReturnType<SeatBackend["hold"]>>;
    try {
      res = await this.service.hold(this.sessionId, [...this.selected]);
    } catch {
      this.toast("Couldn't reach the box office. Try again.");
      if (btn) btn.disabled = false;
      return;
    } finally {
      this.busy = false;
    }
    if (!res.ok) {
      if (res.reason === "unavailable") {
        res.seatIds.forEach((id) => this.selected.delete(id));
        this.toast("Some seats were just taken. We removed them.");
        this.renderPanel();
        this.markDirty();
      }
      return;
    }
    this.hold = res.hold;
    this.dispatch("hold:created", res.hold);
    clearInterval(this.timerIv);
    this.timerIv = setInterval(() => this.tickTimer(), 500);
    this.renderPanel();
    this.markDirty();
  }

  private tickTimer() {
    if (!this.hold) return;
    this.service.sweep();
    const left = this.hold.expiresAt - Date.now();
    const still = this.service.activeHold(this.sessionId)?.id === this.hold.id;
    if (left <= 0 || !still) {
      const h = this.hold;
      this.endHold();
      this.toast("Your hold expired, so the seats were released");
      this.dispatch("hold:expired", h);
      return;
    }
    const t = this.footer.querySelector(".timer");
    if (t) {
      const m = Math.floor(left / 60000);
      const s = Math.floor((left % 60000) / 1000);
      t.textContent = `${m}:${String(s).padStart(2, "0")}`;
      t.classList.toggle("low", left < 60000);
    }
  }

  private endHold() {
    clearInterval(this.timerIv);
    this.hold = undefined;
    this.selected.clear();
    this.renderPanel();
    this.markDirty();
  }

  private async checkout() {
    if (!this.hold || this.busy) return;
    const hold = this.hold;
    // Real events: the venue's own site takes payment, then confirms the hold server-side.
    if (this.remote && this.getAttribute("checkout") !== "demo") {
      this.dispatch("checkout:ready", { holdId: hold.id, seatIds: hold.seatIds, sessionId: this.sessionId });
      this.toast("Taking you to payment…");
      return;
    }
    const seats = hold.seatIds.map((id) => this.seatById.get(id)!);
    // Clear local hold state first so the confirm's own seat updates aren't read as "lost" seats.
    clearInterval(this.timerIv);
    this.hold = undefined;
    this.selected.clear();
    this.busy = true;
    const ok = await this.service.confirm(hold.id);
    this.busy = false;
    if (!ok) {
      this.endHold();
      this.toast("Your hold expired before checkout");
      return;
    }
    this.dispatch("checkout:ready", { holdId: hold.id, seatIds: hold.seatIds });
    const [home, away] = this.eventInfo.name.split(/\s+vs\.?\s+/i);
    const [day, time] = this.eventInfo.date.split(" · ");
    const groups = new Map<string, Seat[]>();
    for (const st of seats) {
      const k = `${st.sectionId}|${st.row}`;
      groups.set(k, [...(groups.get(k) ?? []), st]);
    }
    const tickets = [...groups.values()].map((g, i) => {
      const art = this.snapshot(g[0]!);
      return `<div class="ticket" style="animation-delay:${i * 100}ms"><div class="art" style="background-image:url(${art})"></div>
        <div class="route"><div class="a">${esc(home ?? this.eventInfo.name)}</div><div class="path"><span></span>vs</div><div class="b">${esc(away ?? "")}</div></div>
        <div class="perf"></div>
        <div class="when"><b>${esc(day ?? "")}</b><b>${esc(time ?? "")}</b></div>
        <div class="rows"><div><small>Section</small><b>${g[0]!.sectionId}</b></div><div><small>Row</small><b>${g[0]!.row}</b></div><div class="r"><small>Seat${g.length > 1 ? "s" : ""}</small><b>${g.map((x) => x.number).join(", ")}</b></div></div>
        <div class="perf"></div>
        <div class="bars"></div></div>`;
    });
    this.doneEl.innerHTML = `<div class="done-inner"><div class="done-head"><h2>Your tickets</h2><span class="eyebrow">${esc(this.venue.name)}</span></div>${tickets.join("")}
      <div class="bar"><button class="round" aria-label="Save tickets">${ICON.down}</button><button class="wide"><span class="ico">${ICON.qr}</span>Show QR code${CHEV}</button></div>
      <button class="ghost" data-action="done">Done</button>
      <p class="fine">Demo checkout, no payment taken. In production the venue's own checkout takes payment, then confirms the hold.</p></div>`;
    // Put the side notches exactly on the first perforation line.
    requestAnimationFrame(() =>
      this.doneEl.querySelectorAll<HTMLElement>(".ticket").forEach((t) => {
        const perf = t.querySelector<HTMLElement>(".perf");
        if (perf) t.style.setProperty("--c1", `${perf.offsetTop + 1}px`);
      }),
    );
    this.doneEl.hidden = false;
  }

  /** Flattens the view-from-seat layers into one image for the ticket header. */
  private snapshot(seat: Seat): string {
    const w = 340;
    const h = 132;
    const mk = () => document.createElement("canvas");
    const layers = { far: mk(), court: mk(), near: mk() };
    renderSeatView(layers, this.venue, seat, (id) => this.service.state(id), w, h, 2);
    const out = mk();
    out.width = w * 2;
    out.height = h * 2;
    const ctx = out.getContext("2d")!;
    for (const c of [layers.far, layers.court, layers.near]) ctx.drawImage(c, 0, 0);
    return out.toDataURL("image/jpeg", 0.86);
  }

  // ---------- misc ----------

  private toast(msg: string) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add("show");
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => this.toastEl.classList.remove("show"), 2600);
  }

  private dispatch(name: string, detail: unknown) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }
}
