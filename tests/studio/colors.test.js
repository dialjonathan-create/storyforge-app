// Highlights and text colors: a writer's own marks. They must never reach published prose, never break a device
// still on an older studio, and never lose a comment they share text with.
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { Mark, getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { prosemirrorToYXmlFragment, yXmlFragmentToProsemirrorJSON } from "y-prosemirror";
import { MANUSCRIPT_EXTENSIONS, markRange } from "../../src/studio/schema.js";
import { docToMarkdown, markdownToDoc } from "../../src/studio/manuscriptMarkdown.js";
import { FRAGMENT, applyOpsToYDoc, yFragmentToDoc } from "../../src/studio/yjsManuscript.js";

const PROSE = "Sable **stood at** the rail for a *very long* time.\n\nThe sea was calm.";
const schema = getSchema(MANUSCRIPT_EXTENSIONS);
const start = () => EditorState.create({ schema, doc: schema.nodeFromJSON(markdownToDoc(PROSE)) });
const marksAt = (s, pos) => schema.marks.comment.isInSet(s.doc.nodeAt(pos)?.marks || [])?.attrs || null;

describe("highlights and text colors", () => {
  it("change nothing that is published, even across bold and italic", () => {
    let s = start();
    s = s.apply(markRange(s.tr, 4, 35, { hl: "yellow" }));
    s = s.apply(markRange(s.tr, 10, 20, { ink: "red" }));
    expect(marksAt(s, 12)).toMatchObject({ id: null, hl: "yellow", ink: "red" });
    expect(docToMarkdown(s.doc.toJSON())).toBe(PROSE);
    s = s.apply(markRange(s.tr, 1, 60, { hl: null }));
    expect(marksAt(s, 12)).toMatchObject({ hl: null, ink: "red" });
    s = s.apply(markRange(s.tr, 1, 60, { ink: null }));
    expect(marksAt(s, 12)).toBe(null);
  });

  it("share text with a comment and leave it alone", () => {
    let s = start();
    s = s.apply(markRange(s.tr, 1, 6, { id: "c_1" }));
    s = s.apply(markRange(s.tr, 1, 6, { hl: "green" }));
    expect(marksAt(s, 2)).toMatchObject({ id: "c_1", hl: "green" });
    s = s.apply(markRange(s.tr, 1, 6, { hl: null }));
    expect(marksAt(s, 2)).toMatchObject({ id: "c_1", hl: null });
  });

  it("an older studio, and the sync server, read the text whole", () => {
    let s = start();
    s = s.apply(markRange(s.tr, 4, 35, { hl: "blue", ink: "gray" }));
    const ydoc = new Y.Doc();
    const fragment = ydoc.getXmlFragment(FRAGMENT);
    prosemirrorToYXmlFragment(s.doc, fragment);
    expect(docToMarkdown(yFragmentToDoc(fragment))).toBe(PROSE);
    const OldComment = Mark.create({ name: "comment", inclusive: false, addAttributes: () => ({ id: { default: null } }), parseHTML: () => [{ tag: "span.ms-comment" }], renderHTML: () => ["span", 0] });
    const old = getSchema(MANUSCRIPT_EXTENSIONS.map((e) => (e.name === "comment" ? OldComment : e)));
    const doc = old.nodeFromJSON(yXmlFragmentToProsemirrorJSON(fragment));
    doc.check();
    expect(docToMarkdown(doc.toJSON())).toBe(PROSE);
    // Ability can still find and change a colored passage.
    const pid = yFragmentToDoc(fragment).content[0].attrs.pid;
    const res = applyOpsToYDoc(ydoc, [{ op: "replace", pid, quote: "very long", text: "long" }], { requestedBy: "jonathan" });
    expect(res.applied.length).toBe(1);
  });
});
