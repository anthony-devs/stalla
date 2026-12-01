import {
  LocalHoldService,
  bestTogether,
  findTogether,
  generateArena,
  initialSoldSeats,
  openCount,
  simulateCrowd,
  type Hold,
  type Seat,
  type SeatChange,
  type Section,
  type Tier,
  type Venue,
} from "@stalla/core";
import { Camera } from "./camera";
import { styles } from "./styles";
import { renderSeatView, type ViewLayers } from "./view";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Camera scale (px per world unit) at which individual seats appear. */
const SEAT_ZOOM = 1.9;
const SEAT_R = 2.9;

const TIER_COLOR: Record<Tier, string> = { courtside: "#ff7a45", lower: "#3d7bff", upper: "#5a63ff" };
const HEAT = ["#2dd4bf", "#3d7bff", "#a855f7", "#ff4d6d"];

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function heatColor(t: number): string {
  const x = Math.max(0, Math.min(0.9999, t)) * (HEAT.length - 1);
  const i = Math.floor(x);
  const a = hexToRgb(HEAT[i]!);
  const b = hexToRgb(HEAT[i + 1]!);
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
  service!: LocalHoldService;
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

  connectedCallback() {
    if (!this.venue) {
      this.venue = generateArena();
      this.service = new LocalHoldService(this.venue, { sold: initialSoldSeats(this.venue) });
      this.stopCrowd = simulateCrowd(this.service, this.venue);
    }
    this.reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.index();
    this.build();
    this.unsub = this.service.subscribe((c) => this.onSeatChanges(c));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.stage);
    this.resize();
    this.cam.set(this.overview());
    this.renderPanel();
  }

  disconnectedCallback() {
    this.stopCrowd?.();
    this.unsub?.();
    this.ro?.disconnect();
    clearInterval(this.timerIv);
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
    this.root = this.attachShadow({ mode: "open" });
    const maxPrice = this.priceRange.max;
    this.root.innerHTML = `
      <style>${styles}</style>
      <div class="root">
        <div class="stage">
          <svg aria-label="Venue map"><g class="world"></g></svg>
          <canvas></canvas>
          <div class="topbar">
            <button class="chip heat" aria-pressed="false">Price heatmap</button>
            <label class="chip">Budget <input type="range" min="50" max="${maxPrice}" step="10" value="${maxPrice}" aria-label="Maximum price per seat"><span class="val">Any</span></label>
            <div class="chip">Seats together <button class="step" data-d="-1" aria-label="Fewer">−</button><span class="grp">${this.group}</span><button class="step" data-d="1" aria-label="More">+</button></div>
          </div>
          <div class="legend"><span><i style="background:#3d7bff"></i>Open</span><span><i style="background:#f5b544"></i>Someone's holding</span><span><i style="background:#262b3d"></i>Sold</span><span><i style="background:#fff"></i>Yours</span></div>
          <button class="chip back" hidden>← All sections</button>
          <div class="zoom"><button data-z="1.5" aria-label="Zoom in">+</button><button data-z="0.67" aria-label="Zoom out">−</button></div>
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
    const court = document.createElementNS(SVG_NS, "rect");
    Object.entries({ x: -cw / 2, y: -ch / 2, width: cw, height: ch, rx: 4, fill: "#c99a63" }).forEach(([k, v]) =>
      court.setAttribute(k, String(v)),
    );
    frag.appendChild(court);
    const lines = document.createElementNS(SVG_NS, "path");
    lines.setAttribute(
      "d",
      `M0 ${-ch / 2}V${ch / 2} M${-cw / 2} -24H${-cw / 2 + 57}V24H${-cw / 2} M${cw / 2} -24H${cw / 2 - 57}V24H${cw / 2}` +
        ` M18 0A18 18 0 1 1 -18 0A18 18 0 1 1 18 0`,
    );
    lines.setAttribute("stroke", "rgba(255,255,255,0.8)");
    lines.setAttribute("stroke-width", "1.2");
    lines.setAttribute("fill", "none");
    frag.appendChild(lines);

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
      label.textContent = this.bestValue.has(sec.id) ? `★${sec.id}` : sec.id;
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
      const color = this.heat ? heatColor(Math.log(sec.price / min) / Math.log(max / min)) : TIER_COLOR[sec.tier];
      el.path.setAttribute("fill", color);
      el.path.setAttribute("stroke", this.focused === sec ? "#ffffff" : "rgba(255,255,255,0.18)");
      el.path.setAttribute("stroke-width", this.focused === sec ? "1.6" : "0.8");
      el.path.setAttribute("fill-opacity", this.seatsShown ? (usable ? "0.10" : "0.04") : usable ? "0.88" : "0.16");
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
      const base = TIER_COLOR[sec.tier];
      for (const seat of sec.seats) {
        if (this.selected.has(seat.id)) {
          mine.push(seat);
          continue;
        }
        const st = this.service.state(seat.id);
        if (st.kind === "sold") push("#262b3d", seat);
        else if (st.kind === "held") push(st.sessionId === this.sessionId ? "#ffffff" : "#f5b544", seat);
        else if (!usable || !runs.has(seat.id)) push(base + "40", seat);
        else push(base, seat);
      }
    }
    for (const [color, seats] of buckets) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const s of seats) {
        ctx.moveTo(s.x + SEAT_R, s.y);
        ctx.arc(s.x, s.y, SEAT_R, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    if (mine.length) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#ff7a45";
      ctx.lineWidth = 1.4;
      for (const s of mine) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, SEAT_R + 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    if (this.hoverSeat && !this.selected.has(this.hoverSeat.id)) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(this.hoverSeat.x, this.hoverSeat.y, SEAT_R + 1.4, 0, Math.PI * 2);
      ctx.stroke();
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
    let bestD = SEAT_R * 1.6;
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
      ? `<b>${esc(sec.label)} · Row ${seat.row} · Seat ${seat.number}</b>${money(sec.price)} · ${this.seatStatusText(seat.id)}`
      : `<b>${esc(sec.label)}</b>from ${money(sec.price)} · ${open} open${this.bestValue.has(sec.id) ? ' · <span class="best">★ Best value</span>' : ""}`;
    this.tip.style.left = `${sx}px`;
    this.tip.style.top = `${sy}px`;
    this.tip.style.opacity = "1";
  }

  private seatStatusText(id: string) {
    if (this.selected.has(id)) return "Yours";
    const st = this.service.state(id);
    return st.kind === "open" ? "Open" : st.kind === "sold" ? "Sold" : st.sessionId === this.sessionId ? "Held by you" : "Someone's holding it";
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
    parts.push(
      `<div class="event"><small>${esc(this.venue.name)}</small><h2>${esc(this.eventInfo.name)}</h2><p>${esc(this.eventInfo.date)}</p></div>`,
    );

    if (!sec) {
      const tiers: [Tier, string][] = [["courtside", "Courtside"], ["lower", "Lower Bowl"], ["upper", "Upper Level"]];
      const ranges = tiers.map(([t, name]) => {
        const p = this.venue.sections.filter((s) => s.tier === t).map((s) => s.price);
        const lo = Math.min(...p);
        const hi = Math.max(...p);
        return `<div class="row"><span><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${TIER_COLOR[t]};margin-right:8px"></i>${name}</span><span class="muted">${lo === hi ? money(lo) : `${money(lo)} – ${money(hi)}`}</span></div>`;
      });
      const best = [...this.bestValue].map((id) => {
        const s = this.sectionById.get(id)!;
        return `<button class="seat-line" data-action="focus" data-id="${s.id}"><span>★ ${esc(s.label)}</span><span class="muted">${money(s.price)}</span></button>`;
      });
      parts.push(
        `<div class="hint card"><b>Tap a section to zoom in</b><span>Pick seats, then preview the view from that exact seat.</span></div>`,
        `<div class="card" style="display:flex;flex-direction:column;gap:8px">${ranges.join("")}</div>`,
        `<div class="list" style="display:flex;flex-direction:column;gap:6px"><small class="muted">BEST VALUE</small>${best.join("")}</div>`,
      );
    } else {
      const open = openCount(sec, this.availableToMe);
      parts.push(
        `<div class="card"><div class="row"><div><div class="muted">${esc(sec.label)}</div><div class="price">${money(sec.price)}<span class="muted" style="font-size:13px;font-weight:400"> / seat</span></div></div>${this.bestValue.has(sec.id) ? '<span class="badge">★ Best value</span>' : ""}</div><div class="muted" style="margin-top:4px">${open} seats open · ${sec.rows.length} rows</div></div>`,
        `<div data-slot="view"></div>`,
        this.hold
          ? ""
          : `<button class="btn ghost" data-action="best">Find best ${this.group} seat${this.group > 1 ? "s" : ""} together</button>`,
      );
    }

    if (selected.length) {
      parts.push(
        `<div class="seats"><small class="muted">YOUR SEATS</small>${selected
          .map((s) => {
            const p = this.sectionById.get(s.sectionId)!.price;
            return `<div class="seat-line"><span>${s.sectionId} · Row ${s.row} · Seat ${s.number}</span><span>${money(p)}${this.hold ? "" : ` <button data-action="remove" data-id="${s.id}" aria-label="Remove">×</button>`}</span></div>`;
          })
          .join("")}</div>`,
      );
    }
    this.panelBody.innerHTML = parts.join("");
    const slot = this.panelBody.querySelector('[data-slot="view"]');
    if (slot) {
      slot.replaceWith(this.viewWrap);
      this.viewSeatId = this.viewSeatId; // keep cached render if seat unchanged
      requestAnimationFrame(() => this.renderView());
    }

    if (this.hold) {
      this.footer.innerHTML = `<div class="row"><span>Seats held for you</span><span class="timer"></span></div>
        <button class="btn primary" data-action="checkout">Checkout · ${money(total)}</button>
        <button class="btn ghost" data-action="release">Release seats</button>`;
      this.tickTimer();
    } else {
      this.footer.innerHTML = `<div class="row"><span class="muted">${selected.length} seat${selected.length === 1 ? "" : "s"}</span><span class="price" style="font-size:18px">${money(total)}</span></div>
        <button class="btn primary" data-action="hold" ${selected.length ? "" : "disabled"}>Hold seats for 10 min</button>`;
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
        this.holdSeats();
        break;
      case "release":
        if (this.hold) this.service.release(this.hold.id);
        this.endHold();
        break;
      case "checkout":
        this.checkout();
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

  private holdSeats() {
    const res = this.service.hold(this.sessionId, [...this.selected]);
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

  private checkout() {
    if (!this.hold) return;
    const hold = this.hold;
    const seats = hold.seatIds.map((id) => this.seatById.get(id)!);
    if (!this.service.confirm(hold.id)) {
      this.endHold();
      this.toast("Your hold expired before checkout");
      return;
    }
    clearInterval(this.timerIv);
    this.hold = undefined;
    this.dispatch("checkout:ready", { holdId: hold.id, seatIds: hold.seatIds });
    this.doneEl.innerHTML = `<div class="done-inner"><h2 style="margin:0">You're going! 🎉</h2><p class="muted" style="margin:0">${esc(this.eventInfo.name)} · ${esc(this.eventInfo.date)}</p>${seats
      .map(
        (s, i) =>
          `<div class="ticket" style="animation-delay:${i * 90}ms"><div><small>${esc(this.venue.name)}</small><div class="big">Section ${s.sectionId}</div><div>Row ${s.row} · Seat ${s.number}</div></div><div class="stub"></div></div>`,
      )
      .join("")}<button class="btn primary" data-action="done">Done</button><p class="muted" style="margin:0;font-size:12px">Demo checkout: no payment taken. In production the venue's own checkout takes payment, then confirms the hold.</p></div>`;
    this.doneEl.hidden = false;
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
