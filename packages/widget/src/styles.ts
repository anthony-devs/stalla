export const styles = /* css */ `
:host {
  --bg: #1c1d22;
  --panel: #212227;
  --panel-2: #2a2b31;
  --line: rgba(255,255,255,0.07);
  --text: #ececf0;
  --muted: #8b8d98;
  --faint: #5f616b;
  --select: #a5a0ff;
  --tan: #c9a27a;
  --radius: 14px;
  --pop-bg: #f4f4f6;
  --pop-fg: #1c1d22;
  --on-select: #17171d;
  --overlay: rgba(22,23,28,0.94);
  --label: rgba(255,255,255,0.72);
  display: block;
  position: relative;
  height: 100%;
  min-height: 520px;
  color: var(--text);
  background: var(--bg);
  font: 14px/1.45 "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;
  border-radius: var(--radius);
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
}
:host([data-mode="light"]) {
  --bg: #f5f5f7;
  --panel: #ffffff;
  --panel-2: #f0f0f3;
  --line: rgba(0,0,0,0.08);
  --text: #1c1d22;
  --muted: #6b6d78;
  --faint: #a0a2ab;
  --select: #7b74f0;
  --tan: #a87d52;
  --pop-bg: #1c1d22;
  --pop-fg: #f4f4f6;
  --on-select: #ffffff;
  --overlay: rgba(226,227,232,0.96);
  --label: rgba(28,29,34,0.62);
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; }
.cap-label { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
.root { position: absolute; inset: 0; display: grid; grid-template-columns: 1fr 360px; }
.stage { position: relative; overflow: hidden; touch-action: none; cursor: grab; }
.stage.dragging { cursor: grabbing; }
.stage svg, .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.stage canvas { pointer-events: none; }
.sec { transition: fill-opacity .3s, fill .3s; cursor: pointer; }
.sec:hover { fill-opacity: 1; }
.sec-label { font-size: 8px; font-weight: 600; letter-spacing: .04em; fill: var(--label); pointer-events: none; text-anchor: middle; dominant-baseline: middle; transition: opacity .2s; }
.court-label { font-size: 7px; letter-spacing: .3em; fill: var(--faint); text-anchor: middle; dominant-baseline: middle; pointer-events: none; }

.topbar { position: absolute; left: 16px; right: 16px; top: 16px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; pointer-events: none; }
.topbar > * { pointer-events: auto; }
.chip { display: inline-flex; align-items: center; gap: 10px; height: 34px; padding: 0 14px; border-radius: 10px; background: var(--panel); border: 1px solid var(--line); white-space: nowrap; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; font-weight: 600; color: var(--muted); transition: color .2s, border-color .2s; }
.chip:hover { color: var(--text); }
.chip.on { color: var(--text); border-color: rgba(165,160,255,0.5); }
.chip input[type=range] { width: 100px; accent-color: var(--select); }
.chip .val { min-width: 40px; font-variant-numeric: tabular-nums; color: var(--text); letter-spacing: 0; }
.step { width: 22px; height: 22px; border-radius: 6px; background: var(--panel-2); line-height: 22px; text-align: center; color: var(--text); letter-spacing: 0; }
.grp { color: var(--text); letter-spacing: 0; }
.back { position: absolute; left: 16px; bottom: 16px; }
.zoom { position: absolute; right: 16px; bottom: 16px; display: flex; flex-direction: column; gap: 6px; }
.zoom button { width: 34px; height: 34px; border-radius: 10px; background: var(--panel); border: 1px solid var(--line); font-size: 16px; color: var(--muted); }
.zoom button:hover { color: var(--text); }
.legend { position: absolute; left: 50%; transform: translateX(-50%); bottom: 22px; display: flex; gap: 22px; font-size: 13px; color: var(--muted); }
.legend i { display: inline-block; width: 14px; height: 14px; border-radius: 4px; margin-right: 8px; vertical-align: -2px; }
.tip { position: absolute; pointer-events: none; padding: 7px 11px; border-radius: 8px; background: var(--pop-bg); color: var(--pop-fg); font-size: 12px; transform: translate(-50%, calc(-100% - 14px)); white-space: nowrap; opacity: 0; transition: opacity .12s; box-shadow: 0 6px 20px rgba(0,0,0,0.25); }
.tip::after { content: ""; position: absolute; left: 50%; bottom: -5px; width: 10px; height: 10px; background: var(--pop-bg); transform: translateX(-50%) rotate(45deg); }
.tip b { font-weight: 700; }
.tip .sub { opacity: .6; margin-left: 6px; }

.panel { position: relative; background: var(--panel); border-left: 1px solid var(--line); display: flex; flex-direction: column; overflow: hidden; }
.panel-scroll { overflow-y: auto; padding: 22px 20px; display: flex; flex-direction: column; gap: 18px; flex: 1; }
.event h2 { margin: 6px 0 2px; font-size: 20px; font-weight: 800; letter-spacing: -0.01em; text-transform: uppercase; line-height: 1.15; }
.event p { margin: 0; color: var(--muted); font-size: 13px; }
.rule { height: 1px; background: var(--line); }
.zones { display: flex; flex-direction: column; }
.zone { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 11px 0; border-bottom: 1px solid var(--line); font-size: 13px; width: 100%; text-align: left; }
.zone:last-child { border-bottom: 0; }
.zone .name { color: var(--muted); display: flex; align-items: center; gap: 10px; }
.zone .name i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
.zone .amt { font-variant-numeric: tabular-nums; font-weight: 600; }
.zone.link:hover .name { color: var(--text); }
.tag { font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: var(--tan); font-weight: 700; }
.sec-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.sec-head h3 { margin: 0; font-size: 16px; font-weight: 800; text-transform: uppercase; letter-spacing: .01em; }
.sec-head .meta { color: var(--muted); font-size: 13px; margin-top: 2px; }
.price { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.price small { font-size: 12px; color: var(--muted); font-weight: 400; }
.view { position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #15161a; }
.view canvas { position: absolute; inset: -4%; width: 108%; height: 108%; transition: transform .2s ease-out; will-change: transform; }
.view .cap { position: absolute; left: 10px; bottom: 10px; font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: rgba(255,255,255,0.85); background: rgba(20,21,26,0.6); padding: 4px 8px; border-radius: 6px; }
.textlink { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; text-decoration: underline; text-underline-offset: 3px; color: var(--text); font-weight: 600; align-self: flex-start; }
.textlink:hover { color: var(--select); }
.seats { display: flex; flex-direction: column; }
.seat-line { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.seat-line:last-child { border-bottom: 0; }
.seat-line .sq { display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: var(--select); margin-right: 10px; vertical-align: -1px; }
.seat-line button { color: var(--faint); font-size: 16px; padding: 0 2px 0 8px; }
.seat-line button:hover { color: var(--text); }
.btn { height: 48px; border-radius: 12px; font-weight: 700; padding: 0 16px; font-size: 13px; letter-spacing: .06em; text-transform: uppercase; }
.btn.primary { background: var(--select); color: var(--on-select); }
.btn.primary:disabled { background: var(--panel-2); color: var(--faint); cursor: not-allowed; }
.btn.ghost { background: transparent; border: 1px solid var(--line); color: var(--muted); }
.btn.ghost:hover { color: var(--text); }
.footer { padding: 16px 20px 20px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px; background: var(--panel); }
.total { display: flex; justify-content: space-between; align-items: baseline; }
.timer { font-variant-numeric: tabular-nums; font-weight: 700; color: var(--tan); }
.timer.low { color: #e58a7a; }
.hint { color: var(--muted); font-size: 13px; margin: 0; }

.toast { position: absolute; left: 50%; top: 64px; transform: translate(-50%, -8px); background: var(--pop-bg); color: var(--pop-fg); padding: 10px 14px; border-radius: 10px; opacity: 0; transition: all .25s; pointer-events: none; z-index: 5; max-width: 90%; font-size: 13px; box-shadow: 0 8px 24px rgba(0,0,0,0.3); }
.toast.show { opacity: 1; transform: translate(-50%, 0); }

.done { position: absolute; inset: 0; background: var(--overlay); display: grid; place-items: center; z-index: 6; padding: 20px; overflow-y: auto; }
.done-inner { width: min(360px, 100%); display: flex; flex-direction: column; gap: 14px; }
.done-inner h2 { margin: 0; font-size: 22px; font-weight: 800; text-transform: uppercase; text-align: center; }
.ticket { --notch: 12px; position: relative; background: #f6f6f8; box-shadow: 0 1px 0 rgba(0,0,0,0.02); color: #1c1d22; border-radius: 18px; overflow: hidden; animation: rise .5s cubic-bezier(.2,.8,.2,1) both;
  -webkit-mask: radial-gradient(circle var(--notch) at 0 var(--cut), #0000 98%, #000) left / 51% 100% no-repeat, radial-gradient(circle var(--notch) at 100% var(--cut), #0000 98%, #000) right / 51% 100% no-repeat;
          mask: radial-gradient(circle var(--notch) at 0 var(--cut), #0000 98%, #000) left / 51% 100% no-repeat, radial-gradient(circle var(--notch) at 100% var(--cut), #0000 98%, #000) right / 51% 100% no-repeat;
  --cut: 112px; }
.ticket .top { padding: 18px 20px 16px; height: 112px; }
.ticket .ev { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: #6b6d78; font-weight: 600; }
.ticket .seat { display: flex; align-items: baseline; gap: 18px; margin-top: 8px; }
.ticket .seat div { display: flex; flex-direction: column; }
.ticket .seat small { font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: #8b8d98; }
.ticket .seat b { font-size: 26px; font-weight: 800; line-height: 1.1; }
.ticket .perf { border-top: 2px dashed #cfd0d6; margin: 0 18px; }
.ticket .bars { height: 56px; margin: 14px 20px 18px; background: repeating-linear-gradient(90deg, #1c1d22 0 2px, transparent 2px 4px, #1c1d22 4px 5px, transparent 5px 7px, #1c1d22 7px 10px, transparent 10px 12px); border-radius: 2px; }
:host([data-mode="light"]) .ticket { background: #ffffff; }
@keyframes rise { from { opacity: 0; transform: translateY(14px); } }

@media (max-width: 760px) {
  .root { display: flex; flex-direction: column; }
  .stage { flex: 1; min-height: 0; }
  .panel { border-left: 0; border-top: 1px solid var(--line); border-radius: 16px 16px 0 0; max-height: 46%; }
  .panel-scroll { padding: 16px; gap: 12px; }
  .event { display: none; }
  .topbar { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; left: 0; right: 0; padding: 0 12px; top: 12px; }
  .topbar::-webkit-scrollbar { display: none; }
  .chip { height: 32px; padding: 0 12px; }
  .chip input[type=range] { width: 70px; }
  .legend { display: none; }
  .back { bottom: 12px; left: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; animation: none !important; }
}
`;
