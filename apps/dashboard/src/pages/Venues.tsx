import { ARENA_LIMITS, generateArena, type ArenaOptions } from "@stalla/core";
import { useMemo, useRef, useState } from "react";
import { api, num, when } from "../api";
import { can, useMe } from "../session";
import { Empty, Head, Loading, Modal, useLoad, useToast } from "../ui";

interface VenueRow {
  id: string;
  name: string;
  source: string;
  seats: number;
  sections: number;
  created_at: string;
}

interface TierState {
  on: boolean;
  sections: number;
  rows: number;
  minPrice: number;
  maxPrice: number;
}
interface Form {
  name: string;
  floor: "court" | "stage" | "pitch" | "open";
  courtside: { on: boolean; price: number };
  lower: TierState;
  upper: TierState;
}

const DEFAULT: Form = {
  name: "",
  floor: "court",
  courtside: { on: true, price: 1400 },
  lower: { on: true, sections: 20, rows: 10, minPrice: 185, maxPrice: 420 },
  upper: { on: true, sections: 28, rows: 12, minPrice: 55, maxPrice: 150 },
};

const toOptions = (f: Form): ArenaOptions => ({
  floor: f.floor,
  courtside: f.courtside.on ? { price: f.courtside.price } : null,
  lower: f.lower.on ? { sections: f.lower.sections, rows: f.lower.rows, minPrice: f.lower.minPrice, maxPrice: f.lower.maxPrice } : null,
  upper: f.upper.on ? { sections: f.upper.sections, rows: f.upper.rows, minPrice: f.upper.minPrice, maxPrice: f.upper.maxPrice } : null,
});

const fromOptions = (name: string, o: ArenaOptions): Form => ({
  name,
  floor: o.floor ?? "court",
  courtside: { on: !!o.courtside, price: o.courtside?.price ?? 1400 },
  lower: { on: !!o.lower, ...(o.lower ?? DEFAULT.lower) },
  upper: { on: !!o.upper, ...(o.upper ?? DEFAULT.upper) },
});

function Preview({ form }: { form: Form }) {
  const built = useMemo(() => {
    try {
      const v = generateArena(form.name || "Preview", toOptions(form));
      return { v, seats: v.sections.reduce((n, s) => n + s.seats.length, 0) };
    } catch {
      return null;
    }
  }, [form]);
  if (!built) return <div className="preview empty-prev">Turn on at least one tier.</div>;
  const b = built.v.bounds;
  const fill = (t: string) => (t === "courtside" ? "var(--tan)" : t === "lower" ? "var(--select)" : "color-mix(in srgb, var(--select) 45%, transparent)");
  return (
    <div className="preview">
      <svg viewBox={`${b.minX - 12} ${b.minY - 12} ${b.maxX - b.minX + 24} ${b.maxY - b.minY + 24}`} role="img" aria-label="Venue preview">
        <rect x={-built.v.court.width / 2} y={-built.v.court.height / 2} width={built.v.court.width} height={built.v.court.height} rx="10" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" />
        {built.v.sections.map((s) => (
          <polygon key={s.id} points={s.outline.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} fill={fill(s.tier)} opacity=".9" />
        ))}
      </svg>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span>
          <b style={{ fontSize: 20 }}>{num(built.seats)}</b> <span className="muted">seats · {built.v.sections.length} sections</span>
        </span>
      </div>
    </div>
  );
}

function Tier({ title, t, lim, set }: { title: string; t: TierState; lim: { sections: readonly [number, number]; rows: readonly [number, number] }; set: (t: TierState) => void }) {
  return (
    <div className={`tier ${t.on ? "" : "off"}`}>
      <label className="check-row">
        <input type="checkbox" checked={t.on} onChange={(e) => set({ ...t, on: e.target.checked })} />
        <b>{title}</b>
      </label>
      {t.on && (
        <div className="tier-grid">
          <label>
            Sections <span className="mono">{t.sections}</span>
            <input type="range" min={lim.sections[0]} max={lim.sections[1]} value={t.sections} onChange={(e) => set({ ...t, sections: Number(e.target.value) })} />
          </label>
          <label>
            Rows <span className="mono">{t.rows}</span>
            <input type="range" min={lim.rows[0]} max={lim.rows[1]} value={t.rows} onChange={(e) => set({ ...t, rows: Number(e.target.value) })} />
          </label>
          <label>
            Cheapest $
            <input className="input price-input mono" inputMode="numeric" value={t.minPrice} onChange={(e) => set({ ...t, minPrice: Number(e.target.value) || 0 })} />
          </label>
          <label>
            Best $
            <input className="input price-input mono" inputMode="numeric" value={t.maxPrice} onChange={(e) => set({ ...t, maxPrice: Number(e.target.value) || 0 })} />
          </label>
        </div>
      )}
    </div>
  );
}

function Builder({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState<Form>({ ...DEFAULT, name: "" });
  const [desc, setDesc] = useState("");
  const [image, setImage] = useState<{ mediaType: string; data: string; name: string } | null>(null);
  const [ai, setAi] = useState<{ notes: string; source: string } | null>(null);
  const [busy, setBusy] = useState<"" | "ai" | "save">("");
  const file = useRef<HTMLInputElement>(null);

  const pick = (f?: File) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast("Use a PNG, JPG or WebP image", true);
    if (f.size > 3.5e6) return toast("That image is over 3.5 MB. Try a smaller export.", true);
    const r = new FileReader();
    r.onload = () => setImage({ mediaType: f.type, data: String(r.result).split(",")[1] ?? "", name: f.name });
    r.readAsDataURL(f);
  };

  const runAi = async () => {
    setBusy("ai");
    try {
      const out = await api<{ name: string; options: ArenaOptions; notes: string; source: string }>("/venues/import", {
        method: "POST",
        body: { description: desc || undefined, image: image ? { mediaType: image.mediaType, data: image.data } : undefined },
      });
      setForm((f) => ({ ...fromOptions(f.name || out.name, out.options) }));
      setAi({ notes: out.notes, source: out.source });
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    setBusy("save");
    try {
      await api("/venues", { method: "POST", body: { name: form.name, options: toOptions(form), source: ai?.source === "claude" ? "ai" : "template" } });
      toast("Venue created");
      onDone();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy("");
    }
  };

  return (
    <Modal title="New venue" onClose={onClose}>
      <div className="builder">
        <div className="form">
          <div className="field">
            <label htmlFor="vn">Venue name</label>
            <input id="vn" className="input" placeholder="Kestrel Arena" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="fl">What's in the middle?</label>
            <select id="fl" className="select" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value as Form["floor"] })}>
              <option value="court">Basketball or arena sports court</option>
              <option value="stage">Concert or show stage</option>
              <option value="pitch">Football pitch</option>
              <option value="open">Open floor (conference, expo, other)</option>
            </select>
          </div>
          <div className="ai-box">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="eyebrow">Set up with AI</span>
            </div>
            <textarea className="input" rows={3} style={{ height: "auto", padding: 12 }} placeholder="Describe it: a 6,000 seat arena with courtside seats, tickets from $45 to $300" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={1500} />
            <div className="row">
              <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
              <button className="btn line sm" onClick={() => file.current?.click()}>
                {image ? "Change chart" : "Upload seating chart"}
              </button>
              {image && (
                <button className="link" onClick={() => setImage(null)}>
                  Remove {image.name.length > 18 ? image.name.slice(0, 16) + "…" : image.name}
                </button>
              )}
              <button className="btn solid sm" style={{ marginLeft: "auto" }} disabled={busy !== "" || (!desc.trim() && !image)} onClick={runAi}>
                {busy === "ai" ? "Reading…" : "Set it up"}
              </button>
            </div>
            {ai && <div className="callout" style={{ marginTop: 4 }}>{ai.notes || "Done."} {ai.source === "estimate" && <span className="muted">(estimate, no AI key on this server)</span>}</div>}
          </div>
          <div className="field">
            <label>Tiers</label>
            <div className="tier">
              <label className="check-row">
                <input type="checkbox" checked={form.courtside.on} onChange={(e) => setForm({ ...form, courtside: { ...form.courtside, on: e.target.checked } })} />
                <b>{form.floor === "stage" ? "Front floor" : form.floor === "pitch" ? "Pitchside" : form.floor === "open" ? "Front rows" : "Courtside"}</b> <span className="muted">4 sections</span>
                {form.courtside.on && (
                  <span style={{ marginLeft: "auto" }} className="row">
                    <span className="muted">$</span>
                    <input className="input price-input mono" style={{ width: 110, textAlign: "right" }} value={form.courtside.price} onChange={(e) => setForm({ ...form, courtside: { ...form.courtside, price: Number(e.target.value) || 0 } })} />
                  </span>
                )}
              </label>
            </div>
            <Tier title="Lower bowl" t={form.lower} lim={ARENA_LIMITS.lower} set={(t) => setForm({ ...form, lower: t })} />
            <Tier title="Upper level" t={form.upper} lim={ARENA_LIMITS.upper} set={(t) => setForm({ ...form, upper: t })} />
          </div>
        </div>
        <div>
          <Preview form={form} />
          <p className="muted" style={{ fontSize: 12.5, margin: "10px 0 0" }}>Works for arenas, stadiums and concert halls with seating all around. Theatres with a fan of rows facing a stage are next.</p>
        </div>
      </div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button className="btn line" onClick={onClose}>Cancel</button>
        <button className="btn solid" disabled={busy !== "" || !form.name.trim() || (!form.courtside.on && !form.lower.on && !form.upper.on)} onClick={save}>
          {busy === "save" ? "Creating…" : "Create venue"}
        </button>
      </div>
    </Modal>
  );
}

export function Venues() {
  const { me } = useMe();
  const { data, error, reload } = useLoad(() => api<{ data: VenueRow[] }>("/venues"));
  const [open, setOpen] = useState(false);
  return (
    <div className="page">
      <Head eyebrow="Seat maps" title="Venues" sub="Build a layout once, use it for every event.">
        {can(me, "admin") && (
          <button className="btn solid" onClick={() => setOpen(true)}>
            New venue <span className="chev">›››</span>
          </button>
        )}
      </Head>
      {error ? (
        <Empty title="Couldn't load venues">{error}</Empty>
      ) : !data ? (
        <Loading />
      ) : data.data.length === 0 ? (
        <div className="card">
          <Empty title="No venues yet">
            <span>Describe your venue, or upload a seating chart, and Stalla sets up the sections and prices.</span>
          </Empty>
        </div>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
          {data.data.map((v) => (
            <div className="card" key={v.id}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <b style={{ fontSize: 17 }}>{v.name}</b>
                {v.source === "ai" && <span className="pill tan">AI setup</span>}
              </div>
              <div className="muted" style={{ marginTop: 10 }}>
                {num(v.seats)} seats · {v.sections} sections
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Created {when(v.created_at)}</div>
            </div>
          ))}
        </div>
      )}
      {open && (
        <Builder
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            reload();
          }}
        />
      )}
    </div>
  );
}
