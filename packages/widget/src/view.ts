import { bowlPoint, seatElevation, type Seat, type SeatState, type Venue } from "@stalla/core";

/**
 * View from a seat, drawn in plain 2D Canvas. Every seat in the venue is
 * projected from the chosen seat's position in a light 3D model, then split
 * into three layers (far, court, near) that shift at different speeds with
 * the mouse or phone tilt. Looks like 3D, costs a few thousand dot draws.
 */

type V3 = [number, number, number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface ViewLayers {
  far: HTMLCanvasElement;
  court: HTMLCanvasElement;
  near: HTMLCanvasElement;
}

const PEOPLE = ["#4a4441", "#5a5250", "#6b6260", "#3f3f46", "#706864", "#55525a", "#66666e"];

export function renderSeatView(
  layers: ViewLayers,
  venue: Venue,
  seat: Seat,
  stateOf: (id: string) => SeatState,
  w: number,
  h: number,
  dpr: number,
) {
  const eye: V3 = [seat.x, seat.y, seatElevation(seat.x, seat.y) + 9];
  // Look at the court, slightly toward the near half so the floor fills the frame.
  const target: V3 = [seat.x * 0.32, seat.y * 0.32, 0];
  const f = norm(sub(target, eye));
  const r = norm(cross(f, [0, 0, 1]));
  const u = cross(r, f);
  const fov = w * 1.05;

  const project = (p: V3): [number, number, number] | null => {
    const v = sub(p, eye);
    const z = dot(v, f);
    if (z < 2) return null;
    return [w / 2 + (fov * dot(v, r)) / z, h / 2 - (fov * dot(v, u)) / z, z];
  };

  const ctxs = (Object.values(layers) as HTMLCanvasElement[]).map((c) => {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  });
  const [far, court, near] = ctxs as [CanvasRenderingContext2D, CanvasRenderingContext2D, CanvasRenderingContext2D];

  // --- far layer: arena darkness, roof lights, scoreboard, distant stands
  const sky = far.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#121317");
  sky.addColorStop(0.55, "#191a1f");
  sky.addColorStop(1, "#1e1f25");
  far.fillStyle = sky;
  far.fillRect(0, 0, w, h);

  for (let i = 0; i < 48; i++) {
    const p = bowlPoint((i / 48) * Math.PI * 2, 2.05);
    const s = project([p.x, p.y, 128]);
    if (!s) continue;
    const g = far.createRadialGradient(s[0], s[1], 0, s[0], s[1], 900 / s[2]);
    g.addColorStop(0, "rgba(236,232,224,0.32)");
    g.addColorStop(1, "rgba(236,232,224,0)");
    far.fillStyle = g;
    far.beginPath();
    far.arc(s[0], s[1], 900 / s[2], 0, Math.PI * 2);
    far.fill();
  }

  drawScoreboard(far, project);

  const courtDist = Math.hypot(eye[0], eye[1]);
  type Dot = { x: number; y: number; z: number; c: string; size: number };
  const farDots: Dot[] = [];
  const nearDots: Dot[] = [];
  let k = 0;
  for (const sec of venue.sections) {
    const base = sec.tier === "courtside" ? "#6e665c" : "#454852";
    for (const s of sec.seats) {
      if (s.id === seat.id) continue;
      const p = project([s.x, s.y, seatElevation(s.x, s.y) + 1.2]);
      if (!p) continue;
      const st = stateOf(s.id).kind;
      const c = st === "sold" ? PEOPLE[k++ % PEOPLE.length]! : st === "held" ? "#8c7458" : base;
      const size = Math.min(16, 520 / p[2]);
      const d = { x: p[0], y: p[1], z: p[2], c, size };
      (p[2] < courtDist * 0.55 ? nearDots : farDots).push(d);
    }
  }
  const drawDots = (ctx: CanvasRenderingContext2D, dots: Dot[]) => {
    dots.sort((a, b) => b.z - a.z);
    for (const d of dots) {
      if (d.x < -20 || d.x > w + 20 || d.y < -20 || d.y > h + 20) continue;
      ctx.fillStyle = d.c;
      if (d.size < 1.6) {
        ctx.fillRect(d.x - d.size / 2, d.y - d.size / 2, d.size, d.size);
      } else {
        // A seat back: rounded block, slightly darker base.
        const sw = d.size;
        const sh = d.size * 0.9;
        ctx.beginPath();
        ctx.roundRect(d.x - sw / 2, d.y - sh, sw, sh, sw * 0.25);
        ctx.fill();
      }
    }
  };
  drawDots(far, farDots);

  // --- floor layer: what the seat looks down on
  drawFloor(venue.floor ?? "court", court, project, w, h);

  // --- near layer: rows in front of you, big and soft
  drawDots(near, nearDots);
  const shade = near.createLinearGradient(0, h * 0.7, 0, h);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,0.45)");
  near.fillStyle = shade;
  near.fillRect(0, h * 0.7, w, h * 0.3);
}


function drawFloor(kind: string, court: CanvasRenderingContext2D, project: Proj, w: number, h: number) {
  poly(court, project, [[-190, -122, 0], [190, -122, 0], [190, 122, 0], [-190, 122, 0]], "#1f2026");
  if (kind === "pitch") {
    const g = court.createLinearGradient(0, h * 0.4, 0, h);
    g.addColorStop(0, "#3f6b4a");
    g.addColorStop(1, "#4d7d57");
    poly(court, project, [[-150, -90, 0], [150, -90, 0], [150, 90, 0], [-150, 90, 0]], g);
    court.strokeStyle = "rgba(255,255,255,0.7)";
    court.lineWidth = 1.2;
    line(court, project, [[-150, -90], [150, -90], [150, 90], [-150, 90], [-150, -90]]);
    line(court, project, [[0, -90], [0, 90]]);
    line(court, project, circle(0, 0, 20));
    for (const sx of [-1, 1]) {
      line(court, project, [[sx * 150, -44], [sx * 112, -44], [sx * 112, 44], [sx * 150, 44]]);
      line(court, project, [[sx * 150, -20], [sx * 134, -20], [sx * 134, 20], [sx * 150, 20]]);
      poly(court, project, [[sx * 150, -12, 0.1], [sx * 156, -12, 0.1], [sx * 156, 12, 0.1], [sx * 150, 12, 0.1]], "rgba(255,255,255,0.45)");
    }
    return;
  }
  if (kind === "stage") {
    // Floor in front of a raised stage at the left end, with soft light cones.
    const f = court.createLinearGradient(0, h * 0.4, 0, h);
    f.addColorStop(0, "#2a2833");
    f.addColorStop(1, "#33303d");
    poly(court, project, [[-120, -110, 0], [150, -110, 0], [150, 110, 0], [-120, 110, 0]], f);
    for (const y of [-70, -35, 0, 35, 70]) {
      const apex = project([-150, y, 70]);
      const l = project([-60, y - 22, 0]);
      const r = project([-60, y + 22, 0]);
      if (apex && l && r) {
        court.fillStyle = "rgba(165,160,255,0.10)";
        court.beginPath();
        court.moveTo(apex[0], apex[1]);
        court.lineTo(l[0], l[1]);
        court.lineTo(r[0], r[1]);
        court.closePath();
        court.fill();
      }
    }
    const top = court.createLinearGradient(0, h * 0.3, 0, h * 0.6);
    top.addColorStop(0, "#5b5470");
    top.addColorStop(1, "#7a7196");
    poly(court, project, [[-180, -70, 9], [-118, -70, 9], [-118, 70, 9], [-180, 70, 9]], top);
    poly(court, project, [[-118, -70, 9], [-118, 70, 9], [-118, 70, 0], [-118, -70, 0]], "#2d2a38");
    court.strokeStyle = "rgba(255,255,255,0.35)";
    court.lineWidth = 1.2;
    line(court, project, [[-118, -70], [-118, 70]]);
    return;
  }
  if (kind === "open") {
    const f = court.createLinearGradient(0, h * 0.4, 0, h);
    f.addColorStop(0, "#34353d");
    f.addColorStop(1, "#40414b");
    poly(court, project, [[-150, -95, 0], [150, -95, 0], [150, 95, 0], [-150, 95, 0]], f);
    court.strokeStyle = "rgba(255,255,255,0.12)";
    court.lineWidth = 1;
    for (let x = -150; x <= 150; x += 30) line(court, project, [[x, -95], [x, 95]]);
    for (let y = -90; y <= 90; y += 30) line(court, project, [[-150, y], [150, y]]);
    return;
  }
  poly(court, project, [[-190, -122, 0], [190, -122, 0], [190, 122, 0], [-190, 122, 0]], "#1f2026");
  const wood = court.createLinearGradient(0, h * 0.4, 0, h);
  wood.addColorStop(0, "#9e8668");
  wood.addColorStop(1, "#b49a7a");
  poly(court, project, [[-140, -75, 0], [140, -75, 0], [140, 75, 0], [-140, 75, 0]], wood);
  for (const sx of [-1, 1]) {
    poly(court, project, [[sx * 140, -24, 0.05], [sx * 83, -24, 0.05], [sx * 83, 24, 0.05], [sx * 140, 24, 0.05]], "#4a4b5e");
  }
  court.strokeStyle = "rgba(255,255,255,0.6)";
  court.lineWidth = 1.2;
  line(court, project, [[-140, -75], [140, -75], [140, 75], [-140, 75], [-140, -75]]);
  line(court, project, [[0, -75], [0, 75]]);
  line(court, project, circle(0, 0, 18));
  for (const sx of [-1, 1]) {
    line(court, project, [[sx * 140, -24], [sx * 83, -24], [sx * 83, 24], [sx * 140, 24]]);
    line(court, project, circle(sx * 83, 0, 18, sx > 0 ? Math.PI / 2 : -Math.PI / 2, sx > 0 ? (3 * Math.PI) / 2 : Math.PI / 2));
    const three: [number, number][] = [[sx * 140, -66]];
    for (let i = 0; i <= 24; i++) {
      const a = -1.19 + (2.38 * i) / 24;
      three.push([sx * 124 - sx * Math.cos(a) * 71, Math.sin(a) * 71]);
    }
    three.push([sx * 140, 66]);
    line(court, project, three);
    drawHoop(court, project, sx);
  }
  // centre logo
  const logo = project([0, 0, 0.05]);
  if (logo) {
    court.fillStyle = "rgba(40,41,48,0.55)";
    court.font = `700 ${Math.max(8, 1400 / logo[2])}px system-ui, sans-serif`;
    court.textAlign = "center";
    court.fillText("STALLA", logo[0], logo[1] + 4);
  }
}

type Proj = (p: V3) => [number, number, number] | null;

function poly(ctx: CanvasRenderingContext2D, project: Proj, pts: V3[], fill: string | CanvasGradient) {
  // Subdivide edges so polygons that pass beside the camera still clip cleanly.
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    for (let j = 0; j < 16; j++) {
      const t = j / 16;
      const s = project([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      if (s) out.push([s[0], s[1]]);
    }
  }
  if (out.length < 3) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  out.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function line(ctx: CanvasRenderingContext2D, project: Proj, pts: [number, number][]) {
  ctx.beginPath();
  let open = false;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      const s = project([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.08]);
      if (!s) {
        open = false;
        continue;
      }
      if (open) ctx.lineTo(s[0], s[1]);
      else ctx.moveTo(s[0], s[1]);
      open = true;
    }
  }
  ctx.stroke();
}

function circle(cx: number, cy: number, rad: number, a0 = 0, a1 = Math.PI * 2): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 32; i++) {
    const a = a0 + ((a1 - a0) * i) / 32;
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  return pts;
}

function drawHoop(ctx: CanvasRenderingContext2D, project: Proj, sx: number) {
  const base = project([sx * 150, 0, 0]);
  const top = project([sx * 140, 0, 13]);
  const rim = project([sx * 125, 0, 10]);
  if (!base || !top || !rim) return;
  ctx.strokeStyle = "#2a2f3d";
  ctx.lineWidth = Math.max(1, 30 / base[2]);
  ctx.beginPath();
  ctx.moveTo(base[0], base[1]);
  ctx.lineTo(top[0], top[1]);
  ctx.stroke();
  const bl = project([sx * 140, -6, 9]);
  const tr = project([sx * 140, 6, 15]);
  if (bl && tr) {
    ctx.fillStyle = "rgba(230,240,255,0.55)";
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(Math.min(bl[0], tr[0]), Math.min(bl[1], tr[1]), Math.abs(tr[0] - bl[0]), Math.abs(tr[1] - bl[1]));
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = "#c9a27a";
  ctx.lineWidth = Math.max(1, 20 / rim[2]);
  ctx.beginPath();
  ctx.ellipse(rim[0], rim[1], Math.max(1.5, 140 / rim[2]), Math.max(0.6, 45 / rim[2]), 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawScoreboard(ctx: CanvasRenderingContext2D, project: Proj) {
  const hw = 22;
  const hd = 14;
  const z0 = 66;
  const z1 = 92;
  const faces: V3[][] = [
    [[-hw, -hd, z0], [hw, -hd, z0], [hw, -hd, z1], [-hw, -hd, z1]],
    [[hw, -hd, z0], [hw, hd, z0], [hw, hd, z1], [hw, -hd, z1]],
    [[hw, hd, z0], [-hw, hd, z0], [-hw, hd, z1], [hw, hd, z1]],
    [[-hw, hd, z0], [-hw, -hd, z0], [-hw, -hd, z1], [-hw, hd, z1]],
  ];
  const projected = faces
    .map((f) => ({ pts: f.map(project), z: f.reduce((s, p) => s + Math.hypot(p[0], p[1]), 0) }))
    .filter((f) => f.pts.every(Boolean)) as { pts: [number, number, number][]; z: number }[];
  projected.sort((a, b) => b.pts[0]![2] - a.pts[0]![2]);
  for (const f of projected) {
    ctx.fillStyle = "#16171b";
    ctx.beginPath();
    f.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
    // screen inset
    const [a, b, c, d] = f.pts;
    const lerp = (p: number[], q: number[], t: number) => [p[0]! + (q[0]! - p[0]!) * t, p[1]! + (q[1]! - p[1]!) * t];
    const inset = [lerp(a!, c!, 0.08), lerp(b!, d!, 0.08), lerp(c!, a!, 0.08), lerp(d!, b!, 0.08)];
    const g = ctx.createLinearGradient(inset[0]![0]!, inset[0]![1]!, inset[2]![0]!, inset[2]![1]!);
    g.addColorStop(0, "#4b4f73");
    g.addColorStop(1, "#7d78c8");
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    inset.forEach(([x, y], i) => (i ? ctx.lineTo(x!, y!) : ctx.moveTo(x!, y!)));
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}
