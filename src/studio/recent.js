// What he worked on last comes first (Jonathan, 2027-01-01: his new drafts were at the bottom of a long list).

const time = (value) => Date.parse(value || "") || 0;
const chapterTime = (c) => Math.max(time(c.updatedAt), time(c.rewrite?.createdAt));
const storyTime = (st) => Math.max(0, ...st.chapters.map(chapterTime));

/** Universes and their stories, the most recently touched first. Anything without a date keeps its place below. */
export function byRecent(universes) {
  const newest = (key) => (a, b) => key(b) - key(a);
  return universes
    .map((u) => ({ ...u, stories: [...u.stories].sort(newest(storyTime)) }))
    .sort(newest((u) => Math.max(0, ...u.stories.map(storyTime))));
}

export const RECENT_DRAFTS = 6;

/** Every page with words readers don't have yet, newest first. */
export function recentDrafts(universes, limit = RECENT_DRAFTS) {
  const rows = [];
  for (const u of universes) {
    for (const st of u.stories) {
      const base = { universeId: u.universeId, storyId: st.storyId, storyTitle: st.title };
      for (const c of st.chapters) {
        const title = c.chapterTitle || `Chapter ${c.chapterNumber}`;
        if (c.status === "draft") rows.push({ ...base, chapterNumber: c.chapterNumber, page: String(c.chapterNumber), title, isNew: Boolean(c.unpublished), at: time(c.updatedAt) });
        if (c.rewrite) rows.push({ ...base, chapterNumber: c.chapterNumber, page: c.rewrite.page, title: c.rewrite.chapterTitle || title, isNew: true, at: time(c.rewrite.createdAt) });
      }
    }
  }
  // Until the server sends dates: chapters nobody has read yet first, later chapters before earlier ones.
  return rows.sort((a, b) => b.at - a.at || Number(b.isNew) - Number(a.isNew) || b.chapterNumber - a.chapterNumber).slice(0, limit);
}
