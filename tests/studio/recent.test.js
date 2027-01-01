import { describe, expect, it } from "vitest";
import { byRecent, recentDrafts } from "../../src/studio/recent.js";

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
  it("lists drafts newest first and never a published chapter", () => {
    expect(recentDrafts(lib).map((d) => `${d.storyId}:${d.page}`)).toEqual(["threshold:9", "threshold:8", "a:1"]);
    expect(recentDrafts(lib, 1)).toHaveLength(1);
  });
  it("links a new draft of a published chapter to its own page", () => {
    const u = [{ universeId: "u", stories: [story("s", [{ chapterNumber: 2, status: "published", rewrite: { page: "2~new", createdAt: "2027-01-01T00:00:00Z" } }])] }];
    expect(recentDrafts(u)[0]).toMatchObject({ page: "2~new", title: "Chapter 2", isNew: true });
  });
  it("without dates, chapters nobody has read come first, the latest on top", () => {
    const u = [{ universeId: "u", stories: [story("s", [{ chapterNumber: 3, status: "draft" }, { chapterNumber: 8, status: "draft", unpublished: true }, { chapterNumber: 9, status: "draft", unpublished: true }])] }];
    expect(recentDrafts(u).map((d) => d.chapterNumber)).toEqual([9, 8, 3]);
  });
});
