export const styles = /* css */ `
:host {
  --bg: #070912;
  --panel: #0e1220;
  --panel-2: #151a2c;
  --line: rgba(255,255,255,0.08);
  --text: #eef1ff;
  --muted: #8a92b2;
  --accent: #ff7a45;
  --blue: #3d7bff;
  --held: #f5b544;
  --good: #34d399;
  --radius: 14px;
  display: block;
  position: relative;
  height: 100%;
  min-height: 520px;
  color: var(--text);
  background: var(--bg);
  font: 14px/1.4 "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;
  border-radius: var(--radius);
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; }
.root { position: absolute; inset: 0; display: grid; grid-template-columns: 1fr 360px; }
.stage { position: relative; overflow: hidden; touch-action: none; cursor: grab; }
.stage.dragging { cursor: grabbing; }
.stage svg, .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.stage canvas { pointer-events: none; }
.sec { transition: fill-opacity .25s, opacity .25s; cursor: pointer; }
.sec-label { font-size: 9px; font-weight: 700; fill: rgba(255,255,255,0.85); pointer-events: none; text-anchor: middle; dominant-baseline: middle; transition: opacity .2s; }
.star { font-size: 8px; fill: #ffd166; pointer-events: none; text-anchor: middle; }

.topbar { position: absolute; left: 12px; right: 12px; top: 12px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; pointer-events: none; }
.topbar > * { pointer-events: auto; }
.chip { display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px; border-radius: 999px; background: rgba(14,18,32,0.82); border: 1px solid var(--line); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); white-space: nowrap; }
.chip.on { border-color: var(--accent); color: #ffd2bf; }
.chip input[type=range] { width: 110px; accent-color: var(--accent); }
.chip .val { min-width: 48px; font-variant-numeric: tabular-nums; color: var(--muted); }
.step { width: 24px; height: 24px; border-radius: 50%; background: var(--panel-2); line-height: 24px; text-align: center; }
.back { position: absolute; left: 12px; bottom: 12px; }
.zoom { position: absolute; right: 12px; bottom: 12px; display: flex; flex-direction: column; gap: 6px; }
.zoom button { width: 36px; height: 36px; border-radius: 10px; background: rgba(14,18,32,0.82); border: 1px solid var(--line); font-size: 18px; }
.legend { position: absolute; left: 12px; bottom: 60px; display: flex; gap: 10px; font-size: 12px; color: var(--muted); background: rgba(14,18,32,0.7); padding: 6px 10px; border-radius: 999px; }
.legend i { display: inline-block; width: 9px; height: 9px; border-radius: 3px; margin-right: 5px; vertical-align: -1px; }
.tip { position: absolute; pointer-events: none; padding: 8px 10px; border-radius: 10px; background: rgba(8,10,20,0.92); border: 1px solid var(--line); font-size: 12px; transform: translate(-50%, calc(-100% - 14px)); white-space: nowrap; opacity: 0; transition: opacity .12s; }
.tip b { display: block; font-size: 13px; }
.tip .best { color: #ffd166; }

.panel { position: relative; background: var(--panel); border-left: 1px solid var(--line); display: flex; flex-direction: column; overflow: hidden; }
.panel-scroll { overflow-y: auto; padding: 18px; display: flex; flex-direction: column; gap: 14px; flex: 1; }
.event small { color: var(--muted); letter-spacing: .08em; text-transform: uppercase; font-size: 11px; }
.event h2 { margin: 2px 0 2px; font-size: 18px; }
.event p { margin: 0; color: var(--muted); }
.card { background: var(--panel-2); border: 1px solid var(--line); border-radius: 12px; padding: 12px; }
.muted { color: var(--muted); }
.row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.price { font-size: 22px; font-weight: 700; }
.badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(255,209,102,0.12); color: #ffd166; }
.view { position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #05060c; }
.view canvas { position: absolute; inset: -4%; width: 108%; height: 108%; transition: transform .12s ease-out; will-change: transform; }
.view .cap { position: absolute; left: 10px; bottom: 8px; font-size: 11px; color: rgba(255,255,255,0.8); background: rgba(0,0,0,0.45); padding: 2px 8px; border-radius: 999px; }
.seats { display: flex; flex-direction: column; gap: 6px; }
.seat-line { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.03); }
.seat-line button { color: var(--muted); font-size: 16px; padding: 0 4px; }
.btn { height: 46px; border-radius: 12px; font-weight: 700; padding: 0 16px; }
.btn.primary { background: var(--accent); color: #1a0b03; }
.btn.primary:disabled { opacity: .4; cursor: not-allowed; }
.btn.ghost { background: var(--panel-2); border: 1px solid var(--line); }
.footer { padding: 14px 18px 18px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px; background: var(--panel); }
.timer { font-variant-numeric: tabular-nums; font-weight: 700; color: var(--held); }
.timer.low { color: #ff5d5d; }
.hint { display: flex; flex-direction: column; gap: 6px; color: var(--muted); }
.hint b { color: var(--text); }
.list button { width: 100%; text-align: left; }
.list .seat-line:hover { background: rgba(255,255,255,0.06); }

.toast { position: absolute; left: 50%; top: 60px; transform: translate(-50%, -10px); background: #1b2136; border: 1px solid var(--line); padding: 10px 14px; border-radius: 12px; opacity: 0; transition: all .25s; pointer-events: none; z-index: 5; max-width: 90%; }
.toast.show { opacity: 1; transform: translate(-50%, 0); }

.done { position: absolute; inset: 0; background: rgba(5,6,12,0.86); display: grid; place-items: center; z-index: 6; backdrop-filter: blur(6px); padding: 20px; }
.done-inner { width: min(420px, 100%); display: flex; flex-direction: column; gap: 12px; }
.ticket { display: grid; grid-template-columns: 1fr 64px; background: linear-gradient(135deg, #1b2240, #2a1b3d); border-radius: 16px; overflow: hidden; border: 1px solid rgba(255,255,255,0.1); animation: drop .5s cubic-bezier(.2,.9,.3,1.2) both; }
.ticket > div:first-child { padding: 14px 16px; }
.ticket .stub { border-left: 2px dashed rgba(255,255,255,0.18); display: grid; place-items: center; background: repeating-linear-gradient(90deg, #eef1ff 0 2px, transparent 2px 4px, #eef1ff 4px 5px, transparent 5px 8px); background-size: 40px 70%; background-repeat: no-repeat; background-position: center; }
.ticket small { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
.ticket .big { font-size: 20px; font-weight: 800; }
@keyframes drop { from { opacity: 0; transform: translateY(-16px) rotate(-2deg); } }
@keyframes pulse { 50% { opacity: .45; } }

@media (max-width: 760px) {
  .root { display: flex; flex-direction: column; }
  .stage { flex: 1; min-height: 0; }
  .panel { border-left: 0; border-top: 1px solid var(--line); border-radius: 16px 16px 0 0; }
  .panel-scroll { padding: 14px; gap: 10px; }
  .event { display: none; }
  .chip input[type=range] { width: 70px; }
  .topbar { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; right: 0; left: 0; padding: 0 10px; top: 10px; }
  .topbar::-webkit-scrollbar { display: none; }
  .chip { height: 34px; font-size: 13px; padding: 0 10px; }
  .back { bottom: 10px; left: 10px; }
  .panel { max-height: 46%; }
  .legend { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; animation: none !important; }
}
`;
