import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { restingCursor } from "../../src/studio/sync.js";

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
});
