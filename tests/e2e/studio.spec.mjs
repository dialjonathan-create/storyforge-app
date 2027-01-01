// The writing studio, end to end in Chromium (spec §12.3.6-7): editing, suggestions,
// Ability's edits, publish, permissions, sharing, print, session expiry with no data lost,
// no token in any URL, and axe. Against tests/e2e/fakeStudioServer.mjs: synthetic prose only.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = process.env.STUDIO_SHOTS || "";
const CH1 = "/studio/meridian-universe/the-meridian/1";

async function as(page, user, { token } = {}) {
  await page.addInitScript(([who, tok]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("otherwise_session", JSON.stringify({ accessToken: tok || `tok-${who}`, expiresAt: new Date(Date.now() + 36e5).toISOString(), refreshToken: "r", refreshExpiresAt: new Date(Date.now() + 864e5).toISOString(), sessionId: "s1", userId: who, child: who === "keen" || who === "talia" }));
    localStorage.setItem("otherwise_device", JSON.stringify({ deviceId: "d1", deviceSecret: "secret" }));
    localStorage.setItem("storyforge_active_readers", JSON.stringify([who]));
  }, [user, token]);
}

const body = (page) => page.locator(".ms-page-body");
async function openChapter(page, user = "jonathan", opts) {
  await as(page, user, opts);
  await page.goto(CH1);
  await expect(body(page)).toContainText("Sable stood at the rail");
  await page.waitForTimeout(500);
}
async function selectText(page, text) {
  await page.evaluate((needle) => {
    const root = document.querySelector(".ms-page-body");
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const i = node.textContent.indexOf(needle);
      if (i >= 0) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + needle.length);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
    }
    throw new Error(`not found: ${needle}`);
  }, text);
  await page.waitForTimeout(150);
}
async function state(page) {
  return (await page.request.get("/__state")).json();
}

test.beforeEach(async ({ request }) => { await request.post("/__reset"); });

test("edits, saves to the Dell in local mode, counts words", async ({ page }) => {
  await openChapter(page);
  await expect(page.locator(".st-footer")).toContainText("words");
  await page.locator(".ms-page-body p", { hasText: "Nobody answered" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Then the bell rang.");
  await expect(body(page)).toContainText("Then the bell rang.");
  await expect(page.locator(".st-status")).toHaveText(/Unsaved changes|Saving|Saved/);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(async () => (await state(page)).checkpoints["1"] || 0).toBeGreaterThan(0);
  await expect(page.locator(".st-footer")).toContainText("4 this session");
});

test("suggesting mode: typing becomes a suggestion, accept and reject work", async ({ page }) => {
  await openChapter(page);
  await page.getByRole("radio", { name: "Suggesting" }).click();
  await page.locator(".ms-page-body p", { hasText: "Nobody answered" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Still nothing.");
  await expect(page.locator("ins.sg-ins")).toContainText("Still nothing.");
  await page.getByRole("tab", { name: /Review/ }).click();
  await expect(page.locator(".sg-card")).toHaveCount(1);
  await expect(page.locator(".sg-card .sg-who")).toHaveText("Jonathan");
  await page.getByRole("button", { name: /Reject suggestion/ }).click();
  await expect(page.locator("ins.sg-ins")).toHaveCount(0);
  await expect(body(page)).not.toContainText("Still nothing.");
  // deletion as a suggestion, then accepted
  await selectText(page, "a little");
  await page.keyboard.press("Backspace");
  await expect(page.locator("del.sg-del")).toContainText("a little");
  await page.getByRole("button", { name: /Accept suggestion/ }).click();
  await expect(body(page)).not.toContainText("a little");
});

test("Ability: Tighten lands as Ability's suggestion; accept, publish, version kept, pending ones left out", async ({ page }) => {
  await openChapter(page);
  await selectText(page, "Sable stood at the rail for a very long time, watching the clouds fold over themselves.");
  await page.locator(".st-bubble").getByRole("button", { name: "Tighten" }).click();
  await expect(page.locator("ins.sg-ins.sg-ability")).toContainText("Sable watched the clouds fold over themselves.");
  await expect(page.locator("del.sg-del.sg-ability")).toContainText("very long time");
  await page.getByRole("tab", { name: /Review/ }).click();
  await expect(page.locator(".sg-card .sg-who")).toHaveText("Ability, asked by Jonathan");
  await page.getByRole("button", { name: /Accept suggestion/ }).click();
  // a pending suggestion that must NOT be published
  await page.getByRole("radio", { name: "Suggesting" }).click();
  await page.locator(".ms-page-body p", { hasText: "Keen climbed" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" PENDING");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.locator(".st-banner")).toContainText("Published. 1 suggestion is still waiting");
  const s = await state(page);
  expect(s.published["1"].prose).toContain("Sable watched the clouds fold over themselves.");
  expect(s.published["1"].prose).not.toContain("PENDING");
  expect(s.published["1"].prose).toContain("<!-- pause -->");
  const pub = s.calls.find((c) => c.command === "storyforge.studio.publish.v1");
  expect(pub.args.choices.length).toBe(3);
  await page.getByRole("button", { name: "History" }).click();
  await expect(page.getByRole("dialog", { name: "Version history" })).toContainText("Published");
});

test("chat answers with chapter citations and shows what it read", async ({ page }) => {
  await openChapter(page);
  await page.getByLabel("Message to Ability").fill("Does Sable know what Verath looks like yet?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".chat-turn.assistant").last()).toContainText("Not yet");
  await expect(page.locator(".chip.cite")).toHaveText("Ch 2");
  await expect(page.locator(".chips.context")).toContainText("Ch 1 draft");
});

test("check against the lore leaves Ability's comment in Review", async ({ page }) => {
  await openChapter(page);
  await page.locator(".ms-page-body p", { hasText: "Sable stood" }).click();
  await page.getByRole("button", { name: "Check this against the lore" }).click();
  await expect(page.locator(".chat-turn.assistant").last()).toContainText("1 note");
  await page.getByRole("tab", { name: /Review/ }).click();
  await expect(page.locator(".cm-card")).toContainText("[Lore: Sable]");
  await expect(page.locator(".ms-comment")).toHaveCount(1);
});

test("comment & suggest: no Editing, no Publish, typing is a suggestion", async ({ page }) => {
  await openChapter(page, "adele");
  await expect(page.getByRole("radio", { name: "Editing" })).toBeDisabled();
  await expect(page.getByRole("radio", { name: "Suggesting" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Publish" })).toHaveCount(0);
  await page.locator(".ms-page-body p", { hasText: "Nobody answered" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Hers.");
  await expect(page.locator("ins.sg-ins")).toContainText("Hers.");
  await expect(page.locator(".st-level")).toHaveText("Your changes are suggestions");
});

test("read only: watching, cannot type", async ({ page }) => {
  await openChapter(page, "keen");
  await expect(page.getByRole("radio", { name: "Viewing" })).toBeChecked();
  await expect(body(page)).toHaveAttribute("contenteditable", "false");
  await page.locator(".ms-page-body p", { hasText: "Nobody answered" }).click();
  await page.keyboard.type("XYZ");
  await expect(body(page)).not.toContainText("XYZ");
  await expect(page.locator(".st-level")).toHaveText("Read only");
});

test("Direct mode is off by default: the box is unticked and Ability's edits arrive as suggestions", async ({ page }) => {
  await openChapter(page);
  await page.getByRole("button", { name: "Share" }).click();
  const box = page.getByRole("dialog", { name: "Share this story" }).getByLabel(/apply Ability's changes directly/);
  await expect(box).not.toBeChecked();
  await page.getByRole("button", { name: "Close sharing" }).click();
  await selectText(page, "Sable stood at the rail for a very long time, watching the clouds fold over themselves.");
  await page.locator(".st-bubble").getByRole("button", { name: "Tighten" }).click();
  await expect(page.locator("ins.sg-ins.sg-ability")).toBeVisible();
  const run = (await state(page)).calls.find((c) => c.command === "storyforge.studio.ai.run.v1");
  expect(run.args.mode).toBe("suggest");
});

test("review: per-suggestion buttons, and Accept all / Reject all only for two or more", async ({ page }) => {
  await openChapter(page);
  await page.getByRole("radio", { name: "Suggesting" }).click();
  await page.locator(".ms-page-body p", { hasText: "Nobody answered" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" One.");
  await page.getByRole("tab", { name: /Review/ }).click();
  await expect(page.locator(".sg-card")).toHaveCount(1);
  await expect(page.locator(".review-bulk")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Accept (it|all)/ })).toHaveCount(0);
  await page.locator(".ms-page-body p", { hasText: "Keen climbed" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Two.");
  await expect(page.locator(".sg-card")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Accept all 2" })).toBeVisible();
  await page.getByRole("button", { name: "Reject all" }).click();
  await expect(page.locator(".sg-card")).toHaveCount(0);
  await expect(body(page)).not.toContainText("One.");
});

test("sharing: the owner changes levels, others cannot", async ({ page, browser }) => {
  await openChapter(page);
  await page.getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog", { name: "Share this story" });
  await dialog.getByLabel("Access for Talia").selectOption("none");
  await dialog.getByLabel("Access for Adele").selectOption("edit");
  await dialog.getByRole("button", { name: "Save sharing" }).click();
  await expect(dialog).toContainText("Talia lost access at once");
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await openChapter(other, "adele");
  await expect(other.getByRole("radio", { name: "Editing" })).toBeEnabled();
  await other.getByRole("button", { name: "Share" }).click();
  await expect(other.getByRole("dialog", { name: "Share this story" })).toContainText("Only Jonathan, who made this story");
  await expect(other.getByLabel("Access for Talia")).toBeDisabled();
  await ctx.close();
});

test("print: title page, chapter breaks, no suggestion marks or narration cues", async ({ page }) => {
  await openChapter(page);
  await page.getByRole("radio", { name: "Suggesting" }).click();
  await page.locator(".ms-page-body p", { hasText: "Nobody answered" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" DRAFTONLY");
  await page.getByRole("button", { name: "Print" }).click();
  const dialog = page.getByRole("dialog", { name: "Print" });
  await dialog.getByLabel("The whole story").check();
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(page.locator(".pr-title-page h1")).toHaveText("The Meridian");
  await expect(page.locator(".pr-chapter")).toHaveCount(2);
  await expect(page.locator(".print-book")).not.toContainText("pause");
  await expect(page.locator(".print-book")).not.toContainText("DRAFTONLY");
  await expect(page.locator(".print-book em", { hasText: "Meridian" })).toHaveCount(1);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".print-bar")).toBeHidden();
  const breaks = await page.locator(".pr-chapter").last().evaluate((el) => getComputedStyle(el).breakBefore);
  expect(breaks).toBe("page");
  const pdf = await page.pdf({ format: "Letter" });
  expect(pdf.length).toBeGreaterThan(5000);
  if (SHOTS) {
    await page.emulateMedia({ media: "screen" });
    await page.screenshot({ path: path.join(SHOTS, "print-preview.png") });
    fs.writeFileSync(path.join(SHOTS, "print.pdf"), pdf);
  }
  // the draft, with suggestions accepted
  await page.goBack();
  await expect(body(page)).toContainText("DRAFTONLY");
  await page.getByRole("button", { name: "Print" }).click();
  await page.getByRole("dialog", { name: "Print" }).getByLabel("This chapter's current draft").check();
  await page.getByRole("dialog", { name: "Print" }).getByLabel("Print waiting suggestions as if accepted").check();
  await page.getByRole("dialog", { name: "Print" }).getByRole("button", { name: "Preview" }).click();
  await expect(page.locator(".print-book")).toContainText("DRAFTONLY");
  await expect(page.locator(".print-book ins, .print-book del")).toHaveCount(0);
});

test("an expired session keeps the text and resumes with the PIN", async ({ page }) => {
  await openChapter(page, "jonathan", { token: "tok-jonathan-old" });
  await page.locator(".ms-page-body p", { hasText: "Nobody answered" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Written before the timeout.");
  await page.request.post("/__expire", { data: { token: "tok-jonathan-old" } });
  await page.getByRole("button", { name: "History" }).click();   // any call now meets the lapsed session
  const pin = page.getByRole("dialog", { name: /Welcome back/ });
  await expect(pin).toBeVisible();
  await expect(body(page)).toHaveAttribute("contenteditable", "false");
  await expect(body(page)).toContainText("Written before the timeout.");
  await expect(page.locator(".st-status")).toContainText("kept on this device");
  await pin.getByLabel("PIN").fill("2468");
  await expect(pin.getByLabel(/my own computer/)).toBeChecked();
  await pin.getByRole("button", { name: "Keep writing" }).click();
  await expect(pin).toBeHidden();
  await expect(body(page)).toHaveAttribute("contenteditable", "true");
  await expect(body(page)).toContainText("Written before the timeout.");
  await expect.poll(async () => (await state(page)).calls.some((c) => c.command === "storyforge.studio.checkpoint.v1" && String(c.args.markdown).includes("Written before the timeout."))).toBe(true);
  const signin = await page.evaluate(() => JSON.parse(localStorage.getItem("otherwise_session")));
  expect(signin.accessToken).not.toBe("tok-jonathan-old");
});

test("no token in any URL or Referer", async ({ page }) => {
  const seen = [];
  page.on("request", (r) => seen.push({ url: r.url(), referer: r.headers().referer || "" }));
  await openChapter(page);
  await page.getByLabel("Message to Ability").fill("Who is Sable?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".chat-turn.assistant").last()).toBeVisible();
  for (const r of seen) {
    expect(r.url).not.toMatch(/tok-|token=|ticket=|v1\.[A-Za-z0-9_-]{20,}/);
    expect(r.referer).not.toMatch(/tok-|token=|ticket=/);
  }
});

test("axe: no serious or critical issues, light and dark", async ({ page }) => {
  await openChapter(page);
  const axe = fs.readFileSync(path.resolve("node_modules/axe-core/axe.min.js"), "utf8");
  for (const theme of ["light", "dark"]) {
    await page.getByLabel("Theme").selectOption(theme);
    await page.waitForTimeout(200);
    await page.addScriptTag({ content: axe });
    const result = await page.evaluate(async () => window.axe.run(document.querySelector(".studio"), { resultTypes: ["violations"] }));
    const bad = result.violations.filter((v) => ["serious", "critical"].includes(v.impact));
    expect(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});

test("screenshots of the studio (light, dark, sepia)", async ({ page }) => {
  test.skip(!SHOTS, "set STUDIO_SHOTS to a folder to keep screenshots");
  await openChapter(page);
  await selectText(page, "Sable stood at the rail for a very long time, watching the clouds fold over themselves.");
  await page.locator(".st-bubble").getByRole("button", { name: "Tighten" }).click();
  await expect(page.locator("ins.sg-ins.sg-ability")).toBeVisible();
  await page.getByLabel("Message to Ability").fill("Does Sable know what Verath looks like yet?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".chip.cite")).toBeVisible();
  await page.mouse.click(5, 450);
  for (const theme of ["light", "dark", "sepia"]) {
    await page.getByLabel("Theme").selectOption(theme);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, `studio-${theme}.png`) });
  }
  await page.getByLabel("Theme").selectOption("light");
  await page.getByRole("tab", { name: /Review/ }).click();
  await page.screenshot({ path: path.join(SHOTS, "studio-review.png") });
  await page.getByRole("button", { name: "Share" }).click();
  await page.screenshot({ path: path.join(SHOTS, "studio-share.png") });
});

test("a new draft of a published chapter has its own page: read it, change it, publish it", async ({ page }) => {
  await page.request.post("/__rewrite");
  await openChapter(page);
  const row = page.locator(".st-binder").getByRole("link", { name: /New draft of chapter 2/ });
  await expect(row).toBeVisible();
  await expect(page.locator(".st-binder .here")).toHaveCount(1);
  await row.click();
  await expect(body(page)).toContainText("toward the west this time");
  await expect(page.locator(".st-binder .here")).toContainText("New draft");
  await expect(page.locator(".st-banner")).toContainText("Readers still have the current one");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "rewrite.png") });
  await page.waitForTimeout(500);
  await body(page).locator("p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" He kept this line.");
  expect((await state(page)).published["2"].prose).toContain("toward the east");       // nothing changed for readers
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.locator(".st-banner")).toContainText("Published");
  expect((await state(page)).published["2"].prose).toBe("The deck tilted toward the west this time. He kept this line.");
  await expect(page.getByRole("button", { name: "Publish" })).toBeDisabled();
  await page.locator(".st-banner").getByRole("link", { name: "Open chapter 2" }).click();
  await expect(body(page)).toContainText("He kept this line.");
  await expect(page.locator(".st-binder")).not.toContainText("New draft");
});

test("writing on a phone: the modes and counts step aside for the text, and come back", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 430 });
  await page.addInitScript(() => localStorage.setItem("otherwise_studio_prefs", JSON.stringify({ chat: false })));      // as the iOS app does
  await openChapter(page);
  await expect(page.locator(".st-footer")).toBeVisible();
  const before = await page.locator(".ms-scroll").evaluate((e) => e.clientHeight);
  await page.locator(".ms-page-body p").first().click();
  await expect(page.locator(".st-footer")).toBeHidden();
  expect(await page.locator(".ms-scroll").evaluate((e) => e.clientHeight)).toBeGreaterThan(before);
  await page.locator(".ms-page-body").evaluate((e) => e.blur());
  await expect(page.locator(".st-footer")).toBeVisible();
});

test("a new draft on a phone: the note is a tag to tap, and writing gets the whole top of the screen", async ({ page }) => {
  await page.request.post("/__rewrite");
  await page.setViewportSize({ width: 393, height: 430 });
  await page.addInitScript(() => localStorage.setItem("otherwise_studio_prefs", JSON.stringify({ chat: false })));
  await openChapter(page);
  await page.goto(page.url().replace(/\/\d+$/, "/2~new"));
  await expect(body(page)).toContainText("toward the west this time");
  // The iOS app's own rules at this width (storyforge-ios, StudioBridge.swift).
  await page.addStyleTag({ content: `.studio-narrow { display: none !important; } @media (max-width: 599px) {
    .studio .st-header { flex-wrap: wrap; height: auto; gap: 6px 8px; padding: 8px 12px; }
    .st-modes { display: inline-flex !important; order: 2; flex: 1 0 100%; }
    .st-toolbar { flex-wrap: nowrap !important; overflow-x: auto; } .st-toolbar > * { flex-shrink: 0; } }` });
  const tag = page.getByRole("button", { name: /New draft/ });
  await expect(tag).toBeVisible();
  await expect(page.locator(".st-draft-note")).toBeHidden();
  await tag.click();
  await expect(page.locator(".st-draft-note")).toContainText("Readers still have the current one");
  await tag.click();
  const para = body(page).locator("p").first();
  await para.click();
  await expect(page.locator(".st-header")).toBeHidden();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  expect(await page.locator(".ms-scroll").evaluate((e) => e.getBoundingClientRect().top)).toBeLessThan(60);
  await body(page).evaluate((e) => e.blur());
  await expect(page.getByRole("button", { name: "Publish" })).toBeVisible();
  await expect(tag).toBeVisible();
});

test("text size: bigger text on a wider page, remembered on this device", async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 1100 });
  await openChapter(page);
  const size = () => body(page).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const width = () => page.locator(".ms-page").evaluate((e) => e.clientWidth);
  const [s0, w0] = [await size(), await width()];
  const bigger = page.getByRole("button", { name: "Larger text" });
  await bigger.click();
  await bigger.click();
  expect(await size()).toBeGreaterThan(s0 * 1.2);
  expect(await width()).toBeGreaterThan(w0 * 1.1);
  const chosen = await size();
  await page.reload();
  await expect(body(page)).toContainText("Sable stood at the rail");
  expect(await size()).toBe(chosen);
  for (let i = 0; i < 8 && await bigger.isEnabled(); i++) await bigger.click();
  await expect(bigger).toBeDisabled();
  expect(await page.locator(".ms-scroll").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

test("highlight and text color: seen in the studio, undone, never published", async ({ page }) => {
  await openChapter(page);
  await page.getByRole("button", { name: "Highlight", exact: true }).click();
  await expect(page.locator(".st-swatches")).toContainText("Select some text first");
  await page.keyboard.press("Escape");
  await selectText(page, "a very long time");
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Highlight", exact: true }).click();
  await page.getByRole("button", { name: "Highlight: green" }).click();
  await expect(body(page).locator('[data-hl="green"]')).toHaveText("a very long time");
  await page.getByRole("button", { name: "Text color", exact: true }).click();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "colors.png") });
  await page.getByRole("button", { name: "Text color: red" }).click();
  await expect(body(page).locator('[data-hl="green"][data-ink="red"]')).toHaveText("a very long time");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Text color", exact: true }).click();
  await page.getByRole("button", { name: "Text color: none" }).click();
  await expect(body(page).locator("[data-ink]")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(body(page).locator('[data-ink="red"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.locator(".st-banner")).toContainText("Published");
  const prose = (await state(page)).published["1"].prose;
  expect(prose).toContain("Sable stood at the rail for a very long time, watching");
  expect(prose).not.toMatch(/<span|data-|hl|ink/);
});

test("find: the close button sits at the right edge, on a phone too", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("otherwise_studio_prefs", JSON.stringify({ chat: false })));      // as the iOS app does
  await openChapter(page);
  await page.getByRole("button", { name: "Find and replace" }).click();
  for (const width of [1400, 393]) {
    await page.setViewportSize({ width, height: 800 });
    const [bar, x, find] = await Promise.all([".st-find", ".st-find-close", '.st-find input[aria-label="Find"]'].map((q) => page.locator(q).boundingBox()));
    expect(bar.x + bar.width - (x.x + x.width)).toBeLessThan(20);
    expect(Math.abs(x.y + x.height / 2 - (find.y + find.height / 2))).toBeLessThan(6);
  }
  for (const width of [393, 1400]) {
    await page.setViewportSize({ width, height: 800 });
    await page.locator('.st-find input[aria-label="Find"]').click();
    await page.getByRole("button", { name: "Close find" }).click();
    await expect(page.locator(".st-find")).toHaveCount(0);
    if (width === 393) await page.getByRole("button", { name: "Find and replace" }).click();
  }
});

test("the toolbar follows the cursor once it rests", async ({ page }) => {
  await openChapter(page);
  await page.locator(".ms-page-body h1").click();
  await expect(page.getByLabel("Paragraph style")).toHaveValue("h1");
  await page.locator(".ms-page-body p").first().click();
  await expect(page.getByLabel("Paragraph style")).toHaveValue("p");
});

test("a touch screen keeps no scrolling margin round the cursor (the space bar ran away with one)", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, hasTouch: true, isMobile: true, viewport: { width: 393, height: 430 } });
  const page = await context.newPage();
  await openChapter(page);
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  expect(await page.locator(".ms-scroll").evaluate((e) => getComputedStyle(e).scrollPaddingTop + getComputedStyle(e).scrollPaddingBottom)).toBe("0px0px");
  await context.close();
});

test("Rewrite… on a phone: the closed chat opens on the passage, and any wording changes it", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, hasTouch: true, isMobile: true, viewport: { width: 393, height: 700 } });
  const page = await context.newPage();
  await openChapter(page);
  if (await page.locator(".st-side").isVisible()) await page.getByRole("button", { name: "Hide chat" }).click();
  await expect(page.locator(".st-side")).toBeHidden();
  await body(page).focus();
  await selectText(page, "Sable stood at the rail for a very long time, watching the clouds fold over themselves.");
  await page.locator(".st-bubble").getByRole("button", { name: "Rewrite…" }).tap();
  await expect(page.locator(".chat-rewriting")).toContainText("Sable stood at the rail");
  await expect(page.getByLabel("Message to Ability")).toBeFocused();
  await expect(page.locator(".st-bubble")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "rewrite-phone.png") });
  await page.keyboard.type("Take out the part about how long it was");
  await page.getByRole("button", { name: "Send" }).tap();
  await expect(page.locator("ins.sg-ins.sg-ability")).toContainText("Sable watched the clouds fold over themselves.");
  await expect(page.locator(".chat-turn.assistant")).toContainText("1 change added as suggestions");
  await expect(page.locator(".chat-rewriting")).toHaveCount(0);
  await context.close();
});

test("a newer draft on a phone: the list of changes has its spaces and stays on the screen", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, hasTouch: true, isMobile: true, viewport: { width: 393, height: 760 } });
  const page = await context.newPage();
  await page.route((url) => url.pathname !== "/__state", async (route) => {
    if (!(route.request().postData() || "").includes("storyforge.studio.doc.open.v1")) return route.fallback();
    const response = await route.fetch();
    const json = await response.json();
    const out = json.result?.seed ? json.result : json;
    const oldProse = out.seed.markdown;
    const first = oldProse.split("\n\n").find((p) => p.startsWith("Keen climbed"));
    out.outsideChange = { oldProse, newProse: oldProse.replace(first, "By the third week people had begun to come down and watch, two at a time, and then to argue about what the string was for."), source: "A newer draft from Otherwise" };
    await route.fulfill({ response, json });
  });
  await openChapter(page);
  if (!(await page.locator(".st-side").isVisible())) await page.getByRole("button", { name: "Show chat" }).click();
  await page.getByRole("tab", { name: /Review/ }).click();
  await expect(page.locator(".sg-card ins")).toContainText("By the third week people had begun");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "review-phone.png") });
  const box = await page.locator(".sg-card").boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(393);
  expect(await page.locator(".review").evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  await page.getByRole("button", { name: /Accept suggestion/ }).tap();
  await expect(body(page)).toContainText("By the third week people had begun to come down and watch, two at a time, and then to argue about what the string was for.");
  await context.close();
});

test("the studio opens with his recent drafts on top (phone)", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, hasTouch: true, isMobile: true, viewport: { width: 393, height: 760 } });
  const page = await context.newPage();
  await page.route((url) => url.pathname !== "/__state", async (route) => {
    if (!(route.request().postData() || "").includes("storyforge.studio.library.v1")) return route.fallback();
    const response = await route.fetch();
    const json = await response.json();
    const out = json.result?.universes ? json.result : json;
    const old = Array.from({ length: 6 }, (_, i) => ({ universeId: `old-${i}`, title: `Older world ${i + 1}`, kind: "interactive", stories: [{ storyId: "s", title: `Older story ${i + 1}`, level: "owner", chapters: [{ chapterNumber: 1, chapterTitle: "Beginning", status: "published", updatedAt: "2026-10-01T00:00:00Z" }] }] }));
    old[0].stories.push({ ...old[0].stories[0], storyId: "s2", title: "Second story" });
    old[5].stories[0].chapters.push({ chapterNumber: 2, chapterTitle: "Halfway", status: "draft", unpublished: true, updatedAt: "2027-01-01T18:30:00Z" });
    const book = { universeId: "last-world", title: "Last World", kind: "manuscript", stories: [{ storyId: "book", title: "The Book", level: "owner", chapters: [
      { chapterNumber: 7, chapterTitle: "Published One", status: "published", updatedAt: "2027-01-01T11:00:00Z" },
      { chapterNumber: 8, chapterTitle: "The Eighth", status: "draft", unpublished: true, updatedAt: "2027-01-01T18:00:00Z" },
      { chapterNumber: 9, chapterTitle: "The Ninth", status: "draft", unpublished: true, updatedAt: "2027-01-01T19:00:00Z" }] }] };
    out.universes = [...old, book];
    await route.fulfill({ response, json });
  });
  await as(page, "jonathan");
  await page.goto("/studio");
  const recent = page.getByRole("region", { name: "Recent drafts" });
  await expect(recent.getByRole("link")).toHaveText([/The Eighth/, /The Ninth/, /Halfway/]);
  await expect(recent.getByRole("heading", { level: 3 })).toHaveText([/The Book/, /Older story 6/]);
  await expect(recent.getByRole("link").first()).toBeInViewport();
  await expect(page.locator(".binder-universe h2").nth(1)).toContainText("Last World");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "recent-phone.png") });
  // Worlds are closed until he opens one; a world with one story opens straight to its chapters.
  const links = page.getByRole("link", { name: /Published One|Beginning/ });
  await expect(links).toHaveCount(0);
  const world = page.getByRole("button", { name: /Last World/ });
  await expect(world).toHaveAttribute("aria-expanded", "false");
  await world.tap();
  await expect(page.getByRole("link", { name: /Published One/ })).toBeVisible();
  await world.tap();
  await expect(links).toHaveCount(0);
  await page.getByRole("button", { name: "Older world 1" }).tap();
  await expect(page.getByRole("button", { name: "Older story 1" })).toBeVisible();
  await expect(links).toHaveCount(0);
  await page.getByRole("button", { name: "Second story" }).tap();
  await expect(links).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "worlds-open-phone.png") });
  // A world he isn't writing in leaves his studio, drafts and all, stays gone after a reload, and comes back.
  await page.getByRole("button", { name: "Older world 6" }).tap();
  await page.locator(".binder-universe", { hasText: "Older world 6" }).last().getByRole("button", { name: "Hide from my studio" }).tap();
  await expect(page.getByRole("button", { name: "Older world 6" })).toHaveCount(0);
  await expect(recent.getByRole("link")).toHaveText([/The Eighth/, /The Ninth/]);
  await page.reload();
  await expect(recent.getByRole("link")).toHaveText([/The Eighth/, /The Ninth/]);
  await page.getByRole("button", { name: /Hidden from my studio \(1\)/ }).tap();
  if (SHOTS) await page.getByRole("button", { name: "Show Older world 6" }).scrollIntoViewIfNeeded();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "hidden-phone.png") });
  await page.getByRole("button", { name: "Show Older world 6" }).tap();
  await expect(page.getByRole("button", { name: "Older world 6" })).toBeVisible();
  await recent.getByRole("link").first().tap();
  await expect(page).toHaveURL(/last-world\/book\/8$/);
  await context.close();
});

test("the phone drops the page: he comes back to the same paragraph", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, hasTouch: true, isMobile: true, viewport: { width: 393, height: 760 } });
  const page = await context.newPage();
  const prose = Array.from({ length: 80 }, (_, i) => `Paragraph ${i + 1}. The string ran the length of the row and nobody could say what it was for, though most of them had a view.`).join("\n\n");
  await page.route((url) => url.pathname !== "/__state", async (route) => {
    if (!(route.request().postData() || "").includes("storyforge.studio.doc.open.v1")) return route.fallback();
    const response = await route.fetch();
    const json = await response.json();
    (json.result?.seed ? json.result : json).seed = { markdown: prose, checkpoint: null };
    await route.fulfill({ response, json });
  });
  await as(page, "jonathan");
  await page.goto(CH1);
  await expect(body(page)).toContainText("Paragraph 80.");
  await page.waitForTimeout(700);
  const topOfScreen = () => page.evaluate(() => {
    const box = document.querySelector(".ms-scroll").getBoundingClientRect();
    const p = [...document.querySelectorAll(".ms-page-body > *")].find((e) => e.getBoundingClientRect().bottom > box.top + 1);
    return { text: p.textContent.slice(0, 14), top: Math.round(p.getBoundingClientRect().top - box.top) };
  });
  await page.evaluate(() => { const s = document.querySelector(".ms-scroll"); s.scrollTop = [...document.querySelectorAll(".ms-page-body > *")][41].getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop + 30; });
  const before = await topOfScreen();
  expect(before.text).toContain("Paragraph 42");
  await page.waitForTimeout(600);
  const back = async () => {
    await expect(body(page)).toContainText("Paragraph 80.");
    await expect.poll(async () => (await topOfScreen()).text).toBe(before.text);
    await page.waitForTimeout(1000);
    const now = await topOfScreen();
    expect(now.text).toBe(before.text);
    expect(Math.abs(now.top - before.top)).toBeLessThanOrEqual(3);
  };
  await page.reload();
  await back();

  // His sign-in ran out while the phone was down: the PIN, on this page, then the same paragraph.
  await page.evaluate(() => localStorage.removeItem("otherwise_session"));
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Welcome back, Jonathan" })).toBeVisible();
  await page.getByLabel("PIN").fill("2468");
  await page.getByRole("button", { name: "Keep writing" }).click();
  await back();

  // The Home Screen app starts at the front door.
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.goto("/");
  await expect(page).toHaveURL(/\/studio\/meridian-universe\/the-meridian\/1$/);
  await back();
  await context.close();
});
