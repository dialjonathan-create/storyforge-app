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

/** His own pick of which worlds his studio shows (2027-01-01: "only shows what you're actually writing"). Reading is not
 *  touched. The world of the page that is open always shows. */
export function splitHidden(universes, hiddenIds, currentId = "") {
  const hidden = new Set(Array.isArray(hiddenIds) ? hiddenIds : []);
  const away = (u) => hidden.has(u.universeId) && u.universeId !== currentId;
  return { shown: universes.filter((u) => !away(u)), hidden: universes.filter(away) };
}

export const RECENT_STORIES = 4;
export const DRAFTS_PER_STORY = 6;

/** Pages with words readers don't have yet, kept with their story (Jonathan, 2027-01-01: "drafts from the same
 *  stories/universes together"). The story worked on last comes first; its chapters are in reading order. */
export function recentDrafts(universes, stories = RECENT_STORIES, perStory = DRAFTS_PER_STORY) {
  const groups = [];
  for (const u of universes) {
    for (const st of u.stories) {
      const drafts = [];
      for (const c of st.chapters) {
        const title = c.chapterTitle || `Chapter ${c.chapterNumber}`;
        if (c.status === "draft") drafts.push({ chapterNumber: c.chapterNumber, page: String(c.chapterNumber), title, isNew: Boolean(c.unpublished), at: time(c.updatedAt) });
        if (c.rewrite) drafts.push({ chapterNumber: c.chapterNumber, page: c.rewrite.page, title: c.rewrite.chapterTitle || title, isNew: true, at: time(c.rewrite.createdAt) });
      }
      if (!drafts.length) continue;
      const newest = (a, b) => b.at - a.at || Number(b.isNew) - Number(a.isNew) || b.chapterNumber - a.chapterNumber;
      const kept = drafts.sort(newest).slice(0, perStory);
      groups.push({ universeId: u.universeId, universeTitle: u.title, storyId: st.storyId, storyTitle: st.title,
        at: kept[0].at, fresh: kept.filter((d) => d.isNew).length, drafts: kept.sort((a, b) => a.chapterNumber - b.chapterNumber) });
    }
  }
  // Until the server sends dates, the story with the most unread chapters is the likeliest.
  return groups.sort((a, b) => b.at - a.at || b.fresh - a.fresh).slice(0, stories);
}
