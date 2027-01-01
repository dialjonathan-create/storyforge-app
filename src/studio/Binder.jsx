// The binder: universe -> story -> chapters, with what is published and what has draft changes.
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { call } from "./api.js";
import { byRecent, recentDrafts, splitHidden } from "./recent.js";

let cache = null;

export default function Binder({ current, home = false, settings = {}, setSettings }) {
  const nav = useNavigate();
  const [lib, setLib] = useState(cache);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(() => new Set(current ? [current.universeId, `${current.universeId}/${current.storyId}`] : []));

  useEffect(() => {
    call("storyforge.studio.library.v1", {}).then((res) => { cache = byRecent(res.universes || []); setLib(cache); }).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="st-error" role="alert">{error}</p>;
  if (!lib) return <p className="muted binder-pad" role="status">Loading your stories…</p>;
  if (!lib.length) return <p className="muted binder-pad">No stories are open to you in the studio yet.</p>;

  const toggle = (key) => setOpen((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const { shown, hidden } = splitHidden(lib, settings.hiddenWorlds, current?.universeId);
  const hide = (id, away) => setSettings({ ...settings, hiddenWorlds: [...(settings.hiddenWorlds || []).filter((x) => x !== id), ...(away ? [id] : [])] });
  const drafts = home ? recentDrafts(shown) : [];
  return (
    <nav className="binder" aria-label="Stories and chapters">
      {drafts.length > 0 && (
        <section className="binder-universe binder-recent" aria-label="Recent drafts">
          <h2>Recent drafts</h2>
          {drafts.map((g) => (
            <div key={`${g.universeId}/${g.storyId}`} className="binder-story" role="group" aria-label={g.storyTitle}>
              <h3>{g.storyTitle}{g.universeTitle && g.universeTitle !== g.storyTitle && <small>{g.universeTitle}</small>}</h3>
              <ol className="binder-chapters">
                {g.drafts.map((d) => (
                  <li key={d.page}>
                    <Link to={`/studio/${g.universeId}/${g.storyId}/${d.page}`}>
                      <span className="num">{d.chapterNumber}</span>
                      <span className="ttl">{d.title}</span>
                      <span className="chip draft">{d.isNew ? "New" : "Draft"}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      )}
      {shown.map((u) => (
        <div key={u.universeId} className="binder-universe">
          <h2>
            <button type="button" className="binder-universe-btn" aria-expanded={open.has(u.universeId)} onClick={() => toggle(u.universeId)}>
              <span className="caret" aria-hidden="true">{open.has(u.universeId) ? "▾" : "▸"}</span>{u.title}
              {u.kind === "manuscript" && <span className="tag">Manuscript</span>}
            </button>
          </h2>
          {open.has(u.universeId) && u.stories.map((st) => {
            const key = `${u.universeId}/${st.storyId}`;
            // A world with one story has nothing to choose between: its chapters are what he opened it for.
            const only = u.stories.length === 1;
            const isOpen = only ? !open.has(`-${key}`) : open.has(key);
            const next = (st.chapters.at(-1)?.chapterNumber || 0) + 1;
            return (
              <div key={st.storyId} className="binder-story">
                <button type="button" className="binder-story-btn" aria-expanded={isOpen} onClick={() => toggle(only ? `-${key}` : key)}>
                  <span className="caret" aria-hidden="true">{isOpen ? "▾" : "▸"}</span>{st.title}
                </button>
                {isOpen && (
                  <ol className="binder-chapters">
                    {st.chapters.map((c) => {
                      const here = current && current.universeId === u.universeId && current.storyId === st.storyId && String(current.page) === String(c.chapterNumber);
                      const onRewrite = c.rewrite && current && current.universeId === u.universeId && current.storyId === st.storyId && String(current.page) === c.rewrite.page;
                      return (
                        <li key={c.chapterNumber}>
                          <Link to={`/studio/${u.universeId}/${st.storyId}/${c.chapterNumber}`} aria-current={here ? "page" : undefined} className={here ? "here" : ""}>
                            <span className="num">{c.chapterNumber}</span>
                            <span className="ttl">{c.chapterTitle || `Chapter ${c.chapterNumber}`}</span>
                            {c.status === "draft" && <span className="chip draft" title="Draft changes not yet published">Draft</span>}
                            {c.pending > 0 && <span className="chip" title="Suggestions waiting">{c.pending}</span>}
                          </Link>
                          {c.rewrite && (
                            <Link to={`/studio/${u.universeId}/${st.storyId}/${c.rewrite.page}`} aria-label={`New draft of chapter ${c.chapterNumber}`} aria-current={onRewrite ? "page" : undefined} className={onRewrite ? "here" : ""}>
                              <span className="num" aria-hidden="true">↳</span>
                              <span className="ttl">New draft</span>
                              <span className="chip draft" title="Written but not published. Readers still have the current chapter.">New</span>
                            </Link>
                          )}
                        </li>
                      );
                    })}
                    {["owner", "edit"].includes(st.level) && (
                      <li><button type="button" className="binder-new" onClick={() => nav(`/studio/${u.universeId}/${st.storyId}/${next}`)}>New chapter {next}</button></li>
                    )}
                  </ol>
                )}
              </div>
            );
          })}
          {home && setSettings && open.has(u.universeId) && (
            <button type="button" className="binder-hide" onClick={() => hide(u.universeId, true)}>Hide from my studio</button>
          )}
        </div>
      ))}
      {home && setSettings && hidden.length > 0 && (
        <div className="binder-hidden">
          <button type="button" className="binder-hide" aria-expanded={open.has("hidden")} onClick={() => toggle("hidden")}>{open.has("hidden") ? "▾" : "▸"} Hidden from my studio ({hidden.length})</button>
          {open.has("hidden") && hidden.map((u) => (
            <p key={u.universeId}>{u.title}<button type="button" className="binder-hide" aria-label={`Show ${u.title}`} onClick={() => hide(u.universeId, false)}>Show</button></p>
          ))}
        </div>
      )}
    </nav>
  );
}
