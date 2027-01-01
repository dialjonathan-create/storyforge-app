import { describe, expect, it } from "vitest";
import { byRecent, recentDrafts, splitHidden } from "../../src/studio/recent.js";

const story = (storyId, chapters) => ({ storyId, title: storyId, chapters });
const lib = [
  { universeId: "old", stories: [story("a", [{ chapterNumber: 1, status: "draft", updatedAt: "2026-10-01T00:00:00Z" }])] },
  { universeId: "undated", stories: [story("b", [{ chapterNumber: 1, status: "published" }])] },
  { universeId: "new", stories: [
    story("quiet", [{ chapterNumber: 1, status: "published", updatedAt: "2026-11-01T00:00:00Z" }]),
    story("threshold", [
      { chapterNumber: 7, status: "published", updatedAt: "2027-01-01T11:14:46+00:00" },
      { chapterNumber: 8, chapterTitle: "Deckhand", status: "draft", unpublished: true, updatedAt: "2027-01-01T18:40:47+00:00" },
      { chapterNumber: 9, chapterTitle: "Keepings", status: "draft", unpublished: true, updatedAt: "2027-01-01T19:50:00Z" },
    ]),
  ] },
];

describe("the studio opens on what he worked on last", () => {
  it("puts the most recently touched world and story first, undated ones last", () => {
    const out = byRecent(lib);
    expect(out.map((u) => u.universeId)).toEqual(["new", "old", "undated"]);
    expect(out[0].stories.map((s) => s.storyId)).toEqual(["threshold", "quiet"]);
    expect(lib[0].universeId).toBe("old");
  });
  const shape = (groups) => groups.map((g) => `${g.storyId}:${g.drafts.map((d) => d.page).join(",")}`);
  it("keeps a story's drafts together in reading order, the story worked on last first", () => {
    const mixed = [
      { universeId: "x", title: "X", stories: [story("between", [{ chapterNumber: 5, status: "draft", updatedAt: "2027-01-01T19:00:00Z" }])] },
      ...lib,
    ];
    expect(shape(recentDrafts(mixed))).toEqual(["threshold:8,9", "between:5", "a:1"]);
    expect(shape(recentDrafts(mixed, 1))).toEqual(["threshold:8,9"]);
    expect(shape(recentDrafts(mixed, 1, 1))).toEqual(["threshold:9"]);
  });
  it("leaves out worlds he hid, but never the one he has open", () => {
    const ids = (us) => us.map((u) => u.universeId);
    expect(ids(splitHidden(lib, ["old", "new"]).shown)).toEqual(["undated"]);
    expect(ids(splitHidden(lib, ["old", "new"]).hidden)).toEqual(["old", "new"]);
    expect(ids(splitHidden(lib, ["old", "new"], "new").shown)).toEqual(["undated", "new"]);
    expect(splitHidden(lib, undefined).hidden).toEqual([]);
  });
  it("links a new draft of a published chapter to its own page", () => {
    const u = [{ universeId: "u", stories: [story("s", [{ chapterNumber: 2, status: "published", rewrite: { page: "2~new", createdAt: "2027-01-01T00:00:00Z" } }])] }];
    expect(recentDrafts(u)[0].drafts[0]).toMatchObject({ page: "2~new", title: "Chapter 2", isNew: true });
  });
  it("without dates, the story with the most unread chapters comes first", () => {
    const u = [{ universeId: "u", stories: [
      story("one", [{ chapterNumber: 31, status: "draft", unpublished: true }]),
      story("two", [{ chapterNumber: 8, status: "draft", unpublished: true }, { chapterNumber: 9, status: "draft", unpublished: true }])] }];
    expect(shape(recentDrafts(u))).toEqual(["two:8,9", "one:31"]);
  });
});
