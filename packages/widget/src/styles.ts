export const FONT_HREF = "https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600;700;800&display=swap";

export const styles = /* css */ `
:host {
  --font: "Onest", "Helvetica Neue", Helvetica, Arial, sans-serif;
  --bg: #1c1d22;
  --panel: #202126;
  --panel-2: #2a2b31;
  --line: rgba(255,255,255,0.08);
  --line-strong: rgba(255,255,255,0.22);
  --text: #ececf0;
  --muted: #8b8d98;
  --faint: #5f616b;
  --select: #a5a0ff;
  --tan: #c9a27a;
  --cta-bg: #ececf0;
  --cta-fg: #17171d;
  --cta-ico: #c9c9d0;
  --pop-bg: #f4f4f6;
  --pop-fg: #1c1d22;
  --overlay: rgba(22,23,28,0.96);
  --label: rgba(255,255,255,0.7);
  --glass: rgba(32,33,38,0.72);
  --radius: 16px;
  display: block;
  position: relative;
  height: 100%;
  min-height: 520px;
  color: var(--text);
  background: var(--bg);
  font: 400 14px/1.45 var(--font);
  border-radius: var(--radius);
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
  -webkit-font-smoothing: antialiased;
}
:host([data-mode="light"]) {
  --bg: #f4f4f6;
  --panel: #ffffff;
  --panel-2: #f0f0f3;
  --line: rgba(0,0,0,0.08);
  --line-strong: rgba(0,0,0,0.2);
  --text: #141519;
  --muted: #6b6d78;
  --faint: #a0a2ab;
  --select: #7b74f0;
  --tan: #a87d52;
  --cta-bg: #141519;
  --cta-fg: #ffffff;
  --cta-ico: #34353c;
  --pop-bg: #141519;
  --pop-fg: #f4f4f6;
  --overlay: rgba(228,229,234,0.97);
  --label: rgba(20,21,25,0.6);
  --glass: rgba(255,255,255,0.82);
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; padding: 0; }

.loading { position: absolute; inset: 0; display: grid; place-items: center; align-content: center; gap: 14px; color: var(--muted); font-size: 13px; letter-spacing: .02em; }
.loading span { width: 28px; height: 28px; border-radius: 50%; border: 2px solid var(--line-strong); border-top-color: var(--text); animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* type */
.eyebrow { font-size: 11px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }
.title { margin: 0; font-size: 26px; line-height: 1.02; font-weight: 800; text-transform: uppercase; letter-spacing: -0.015em; }
.link { font-size: 11px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; color: var(--text); white-space: nowrap; }
.link:hover { color: var(--select); }
.hint { color: var(--muted); font-size: 13px; margin: 0; }

/* layout */
.root { position: absolute; inset: 0; display: grid; grid-template-columns: 1fr 372px; }
.stage { position: relative; overflow: hidden; touch-action: none; cursor: grab; }
.stage.dragging { cursor: grabbing; }
.stage > svg, .stage > canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.stage > canvas { pointer-events: none; }
.sec { transition: fill-opacity .3s, fill .3s; cursor: pointer; }
.sec:hover { fill-opacity: 1; }
.sec-label { font-family: var(--font); font-size: 7.5px; font-weight: 600; letter-spacing: .04em; fill: var(--label); pointer-events: none; text-anchor: middle; dominant-baseline: middle; transition: opacity .2s; }
.court-label { font-family: var(--font); font-size: 6px; font-weight: 600; letter-spacing: .32em; fill: var(--faint); text-anchor: middle; dominant-baseline: middle; pointer-events: none; }

/* pills (Book My Show style): outlined, selected = solid */
.topbar { position: absolute; left: 20px; right: 20px; top: 20px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; pointer-events: none; }
.topbar > * { pointer-events: auto; }
.pill { display: inline-flex; align-items: center; gap: 10px; height: 36px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--line-strong); background: var(--glass); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); white-space: nowrap; font-size: 13px; font-weight: 500; color: var(--text); transition: background .2s, color .2s, border-color .2s; }
.pill:hover { border-color: var(--text); }
.pill.on { background: var(--cta-bg); color: var(--cta-fg); border-color: var(--cta-bg); }
.pill .k { color: var(--muted); }
.pill input[type=range] { width: 96px; accent-color: var(--text); }
.pill .val { min-width: 34px; font-variant-numeric: tabular-nums; }
.step { width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--line-strong); line-height: 20px; text-align: center; font-size: 14px; }
.step:hover { border-color: var(--text); }
.back { position: absolute; left: 20px; bottom: 20px; }

/* squircle icon buttons (flight-ticket style) */
.zoom { position: absolute; right: 20px; bottom: 20px; display: flex; flex-direction: column; gap: 8px; }
.sq-btn { width: 40px; height: 40px; border-radius: 12px; background: var(--glass); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border: 1px solid var(--line); display: grid; place-items: center; color: var(--text); }
.sq-btn:hover { border-color: var(--line-strong); }

.legend { position: absolute; left: 50%; transform: translateX(-50%); bottom: 28px; display: flex; gap: 26px; font-size: 13px; color: var(--muted); }
.legend i { display: inline-block; width: 16px; height: 16px; border-radius: 4px; margin-right: 10px; vertical-align: -3px; }

.tip { position: absolute; pointer-events: none; padding: 8px 12px; border-radius: 8px; background: var(--pop-bg); color: var(--pop-fg); font-size: 13px; transform: translate(-50%, calc(-100% - 14px)); white-space: nowrap; opacity: 0; transition: opacity .12s; box-shadow: 0 8px 24px rgba(0,0,0,0.22); }
.tip::after { content: ""; position: absolute; left: 50%; bottom: -5px; width: 10px; height: 10px; background: var(--pop-bg); transform: translateX(-50%) rotate(45deg); }
.tip b { font-weight: 700; }
.tip .sub { opacity: .6; margin-left: 8px; }

/* panel (theatre style): big uppercase title, rule, quiet list */
.panel { position: relative; background: var(--panel); border-left: 1px solid var(--line); display: flex; flex-direction: column; overflow: hidden; }
.panel-scroll { overflow-y: auto; padding: 26px 24px 20px; display: flex; flex-direction: column; gap: 20px; flex: 1; }
.head { display: flex; flex-direction: column; gap: 14px; padding-bottom: 20px; border-bottom: 1px solid var(--line); }
.head-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.head-links { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; padding-top: 4px; }
.event-line { font-size: 12px; color: var(--muted); }
.zones { display: flex; flex-direction: column; }
.zone { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 12px 0; border-bottom: 1px solid var(--line); font-size: 13px; width: 100%; text-align: left; }
.zone:last-child { border-bottom: 0; }
.zone .name { color: var(--muted); display: flex; align-items: center; gap: 10px; }
.zone .name i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
.zone .amt { font-variant-numeric: tabular-nums; font-weight: 700; }
.zone.link-row:hover .name { color: var(--text); }
.tag { font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: var(--tan); font-weight: 700; margin-left: auto; margin-right: 14px; }
.meta { display: flex; gap: 18px; font-size: 13px; color: var(--muted); flex-wrap: wrap; }
.meta b { color: var(--text); font-weight: 700; }
.view { position: relative; aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; background: #15161a; }
.view canvas { position: absolute; inset: -4%; width: 108%; height: 108%; transition: transform .2s ease-out; will-change: transform; }
.view .cap { position: absolute; left: 12px; bottom: 12px; font-size: 10px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: #fff; background: rgba(20,21,26,0.55); padding: 5px 9px; border-radius: 999px; backdrop-filter: blur(6px); }
.seats { display: flex; flex-direction: column; }
.seat-line { display: flex; justify-content: space-between; align-items: center; padding: 11px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.seat-line:last-child { border-bottom: 0; }
.seat-line .sq { display: inline-block; width: 14px; height: 14px; border-radius: 4px; background: var(--select); margin-right: 12px; vertical-align: -2px; }
.seat-line .amt { font-weight: 700; font-variant-numeric: tabular-nums; }
.seat-line button { color: var(--faint); font-size: 18px; line-height: 1; padding-left: 10px; }
.seat-line button:hover { color: var(--text); }

/* footer + CTA bar (flight-ticket style) */
.footer { padding: 16px 24px 24px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px; background: var(--panel); }
.total { display: flex; justify-content: space-between; align-items: baseline; }
.total .sum { font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
.timer { font-variant-numeric: tabular-nums; font-weight: 700; color: var(--tan); font-size: 15px; }
.timer.low { color: #e58a7a; }
.cta { display: flex; align-items: center; gap: 12px; height: 56px; padding: 6px 20px 6px 6px; border-radius: 999px; background: var(--cta-bg); color: var(--cta-fg); font-size: 14px; font-weight: 600; width: 100%; transition: transform .15s, opacity .2s; }
.cta:active { transform: scale(.985); }
.cta .ico { width: 44px; height: 44px; border-radius: 50%; background: var(--cta-ico); display: grid; place-items: center; flex: none; }
.cta .lbl { flex: 1; text-align: left; }
.cta .chev { letter-spacing: -2px; opacity: .45; font-size: 16px; }
.cta:disabled { opacity: .28; cursor: not-allowed; }
.ghost { height: 48px; border-radius: 999px; border: 1px solid var(--line-strong); font-size: 13px; font-weight: 600; width: 100%; }
.ghost:hover { border-color: var(--text); }

.toast { position: absolute; left: 50%; top: 72px; transform: translate(-50%, -8px); background: var(--pop-bg); color: var(--pop-fg); padding: 11px 16px; border-radius: 999px; opacity: 0; transition: all .25s; pointer-events: none; z-index: 5; max-width: 90%; font-size: 13px; font-weight: 500; box-shadow: 0 8px 24px rgba(0,0,0,0.25); }
.toast.show { opacity: 1; transform: translate(-50%, 0); }

/* ticket (flight-ticket reference) */
.done { position: absolute; inset: 0; background: var(--overlay); display: flex; justify-content: center; z-index: 6; padding: 28px 20px; overflow-y: auto; }
.done-inner { width: min(360px, 100%); display: flex; flex-direction: column; gap: 14px; margin: auto 0; }
.done-head { display: flex; align-items: center; justify-content: space-between; }
.done-head h2 { margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.02em; }
.ticket { --notch: 13px; position: relative; background: #ffffff; color: #141519; border-radius: 26px; padding: 10px; animation: rise .55s cubic-bezier(.2,.8,.2,1) both;
  -webkit-mask: radial-gradient(circle var(--notch) at 0 var(--c1), #0000 98%, #000) left / 51% 100% no-repeat, radial-gradient(circle var(--notch) at 100% var(--c1), #0000 98%, #000) right / 51% 100% no-repeat;
          mask: radial-gradient(circle var(--notch) at 0 var(--c1), #0000 98%, #000) left / 51% 100% no-repeat, radial-gradient(circle var(--notch) at 100% var(--c1), #0000 98%, #000) right / 51% 100% no-repeat; }
:host([data-mode="light"]) .ticket { box-shadow: none; }
.ticket .art { height: 132px; border-radius: 18px; background-size: cover; background-position: center; background-color: #1c1d22; }
.ticket .route { padding: 16px 8px 0; }
.ticket .route .a, .ticket .route .b { font-size: 30px; font-weight: 700; letter-spacing: -0.035em; line-height: 1; }
.ticket .route .b { text-align: right; }
.ticket .route .path { display: flex; align-items: center; gap: 8px; margin: 6px 0 6px 46%; font-size: 11px; color: #7b7e8a; }
.ticket .route .path span { flex: 1; border-top: 2px dashed #141519; height: 0; }
.ticket .perf { border-top: 2px dashed #b9bcc8; margin: 16px 6px; }
.ticket .when { display: flex; justify-content: space-between; padding: 0 8px; }
.ticket .when b { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
.ticket .rows { display: flex; justify-content: space-between; padding: 6px 8px 0; gap: 10px; }
.ticket .rows div { display: flex; flex-direction: column; gap: 1px; }
.ticket .rows small { font-size: 12px; color: #7b7e8a; }
.ticket .rows b { font-size: 15px; font-weight: 600; }
.ticket .rows .r { text-align: right; align-items: flex-end; }
.ticket .bars { height: 64px; margin: 0 8px 8px; background: repeating-linear-gradient(90deg, #141519 0 2px, transparent 2px 4px, #141519 4px 5px, transparent 5px 7px, #141519 7px 10px, transparent 10px 12px, #141519 12px 13px, transparent 13px 16px); }
.bar { display: flex; gap: 8px; padding: 6px; border-radius: 999px; background: #141519; color: #fff; }
.bar .round { width: 52px; height: 52px; border-radius: 50%; background: #24252b; display: grid; place-items: center; flex: none; }
.bar .wide { flex: 1; display: flex; align-items: center; gap: 12px; padding: 0 20px 0 6px; border-radius: 999px; background: #2a2b31; font-size: 14px; font-weight: 600; }
.bar .wide .ico { width: 40px; height: 40px; border-radius: 50%; background: #c9c9d0; color: #141519; display: grid; place-items: center; }
.bar .wide .chev { margin-left: auto; letter-spacing: -2px; opacity: .5; }
.fine { font-size: 12px; color: var(--muted); text-align: center; margin: 0; }
@keyframes rise { from { opacity: 0; transform: translateY(16px); } }

@media (max-width: 760px) {
  .root { display: flex; flex-direction: column; }
  .stage { flex: 1; min-height: 0; }
  .panel { border-left: 0; border-top: 1px solid var(--line); border-radius: 20px 20px 0 0; max-height: 48%; }
  .panel-scroll { padding: 18px 16px 14px; gap: 14px; }
  .title { font-size: 21px; }
  .head { padding-bottom: 14px; gap: 10px; }
  .footer { padding: 12px 16px 16px; }
  .topbar { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; left: 0; right: 0; padding: 0 12px; top: 12px; }
  .topbar::-webkit-scrollbar { display: none; }
  .pill { height: 34px; padding: 0 14px; }
  .pill input[type=range] { width: 70px; }
  .legend { display: none; }
  .back { bottom: 12px; left: 12px; }
  .zoom { right: 12px; bottom: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; animation: none !important; }
}
`;
