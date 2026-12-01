import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import { PAGES } from "../docs/content";

export function Docs() {
  const { slug = "" } = useParams();
  const [q, setQ] = useState("");
  const [toc, setToc] = useState<{ id: string; text: string }[]>([]);
  const i = PAGES.findIndex((p) => p.slug === slug);
  const page = PAGES[i] ?? PAGES[0]!;
  const idx = PAGES.indexOf(page);

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? PAGES.filter((p) => `${p.title} ${p.blurb} ${p.group}`.toLowerCase().includes(needle)) : PAGES;
    const g = new Map<string, typeof PAGES>();
    for (const p of list) g.set(p.group, [...(g.get(p.group) ?? []), p]);
    return [...g];
  }, [q]);

  useEffect(() => {
    scrollTo({ top: 0 });
    document.title = `${page.title} · Stalla docs`;
    const hs = [...document.querySelectorAll<HTMLElement>(".doc h2[id]")];
    setToc(hs.map((h) => ({ id: h.id, text: h.textContent ?? "" })));
  }, [page]);

  const prev = PAGES[idx - 1];
  const next = PAGES[idx + 1];
  const href = (s: string) => (s ? `/docs/${s}` : "/docs");

  return (
    <div className="docs">
      <aside className="docs-side">
        <input className="docs-search" placeholder="Search docs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search docs" />
        {groups.map(([g, items]) => (
          <div className="docs-group" key={g}>
            <h5>{g}</h5>
            {items.map((p) => (
              <NavLink key={p.slug} to={href(p.slug)} end className={() => (p === page ? "active" : "")}>
                {p.title}
              </NavLink>
            ))}
          </div>
        ))}
        {groups.length === 0 && <p className="muted" style={{ fontSize: 14 }}>Nothing matches “{q}”.</p>}
      </aside>
      <article className="doc">
        <span className="eyebrow">{page.group}</span>
        <h1>{page.title}</h1>
        <p style={{ fontSize: 17 }}>{page.blurb}</p>
        {page.body()}
        <div className="pager">
          {prev ? (
            <Link to={href(prev.slug)}>
              <small>Previous</small>
              {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link to={href(next.slug)} className="next">
              <small>Next</small>
              {next.title}
            </Link>
          )}
        </div>
      </article>
      <aside className="toc">
        {toc.length > 0 && <h5>On this page</h5>}
        {toc.map((t) => (
          <a key={t.id} href={`#${t.id}`}>
            {t.text}
          </a>
        ))}
      </aside>
    </div>
  );
}
