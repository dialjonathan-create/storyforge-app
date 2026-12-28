import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { restingCursor } from "../../src/studio/sync.js";
import { followCaret } from "../../src/studio/Workspace.jsx";

describe("a cursor dragged on a phone", () => {
  it("is told to others once it rests, and at once when it leaves", () => {
    vi.useFakeTimers();
    const awareness = new Awareness(new Y.Doc());
    restingCursor(awareness);
    const told = vi.fn();
    awareness.on("change", told);
    for (let i = 0; i < 40; i += 1) awareness.setLocalStateField("cursor", { anchor: i, head: i });
    expect(told).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(told).toHaveBeenCalledTimes(1);
    expect(awareness.getLocalState().cursor.head).toBe(39);
    awareness.setLocalStateField("cursor", { anchor: 1, head: 1 });
    awareness.setLocalStateField("cursor", null);
    vi.advanceTimersByTime(200);
    expect(awareness.getLocalState().cursor).toBeNull();
    awareness.setLocalStateField("user", { name: "J" });
    expect(awareness.getLocalState().user.name).toBe("J");
    awareness.destroy();
    vi.useRealTimers();
  });

  it("keeps a line of text beyond the cursor, only on a touch screen", () => {
    const view = (top, empty = true) => ({ hasFocus: () => true, state: { selection: { empty, head: 5 } }, coordsAtPos: () => ({ top, bottom: top + 20 }) });
    const page = () => ({ scrollTop: 500, getBoundingClientRect: () => ({ top: 100, bottom: 400, height: 300 }) });
    const at = (top, touch = true, empty = true) => { const p = page(); followCaret(view(top, empty), p, touch); return p.scrollTop; };
    expect(at(240)).toBe(500);
    expect(at(375)).toBe(525);
    expect(at(105)).toBe(475);
    expect(at(900)).toBe(560);              // never a leap
    expect(at(375, false)).toBe(500);
    expect(at(375, true, false)).toBe(500);
  });
});
