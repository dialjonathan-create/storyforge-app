import { beforeEach, describe, expect, it } from "vitest";
import { enterChapter, findSpot, forgetPlace, lastWriter, leaveChapter, placeToReturnTo, RETURN_WITHIN_MS, savedSpot, saveSpot } from "../../src/studio/place.js";

const PATH = "/studio/world/book/9";
beforeEach(() => localStorage.clear());

describe("his place in the writing studio", () => {
  it("is where the app returns to when the phone dropped the page, and only for him", () => {
    enterChapter("jonathan", PATH);
    expect(placeToReturnTo("jonathan")).toBe(PATH);
    expect(placeToReturnTo("keen")).toBe(null);
    expect(placeToReturnTo("")).toBe(null);
    expect(lastWriter()).toBe("jonathan");
    expect(placeToReturnTo("jonathan", Date.now() + RETURN_WITHIN_MS + 1)).toBe(null);
  });
  it("is not returned to once he has gone somewhere else himself", () => {
    enterChapter("jonathan", PATH);
    saveSpot("jonathan", "d", { index: 4, into: 0, print: "x" });
    leaveChapter();
    expect(placeToReturnTo("jonathan")).toBe(null);
    expect(lastWriter()).toBe("");
    expect(savedSpot("jonathan", "d").index).toBe(4);
  });
  it("never goes anywhere but a studio chapter", () => {
    enterChapter("jonathan", "https://elsewhere.test/studio/a/b/1");
    expect(placeToReturnTo("jonathan")).toBe(null);
  });
  it("is gone when somebody else writes here", () => {
    saveSpot("jonathan", "d", { index: 4, into: 0, print: "x" });
    enterChapter("adele", PATH);
    expect(savedSpot("jonathan", "d")).toBe(null);
    forgetPlace();
    expect(lastWriter()).toBe("");
  });
  it("finds the paragraph by its words when others were added above it", () => {
    const el = (t) => ({ textContent: t, getBoundingClientRect: () => ({ top: -10, bottom: 30, height: 40 }) });
    const print = (t) => { let h = 5381; for (const c of t) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return `${t.length}.${h.toString(36)}`; };
    const spot = { index: 1, into: 0.25, print: print("two") };
    expect(findSpot([el("new"), el("one"), el("two")], spot)).toBe(2);
    expect(findSpot([el("one"), el("rewritten")], spot)).toBe(-1);
    expect(findSpot([el("one"), el("rewritten")], spot, true)).toBe(1);
  });
});
