// Where he was in the writing studio, kept on this device (Jonathan, 2027-01-01: "when I put the phone down for a
// while, I don't lose my place"). A phone throws a page away when it has been out of sight; what comes back is a fresh
// load. Only ids, a paragraph number and a fingerprint are kept, never his words, and only for the person who wrote them.

const KEY = "otherwise_studio_place";
const KEEP_SPOTS = 30;
export const RETURN_WITHIN_MS = 3 * 24 * 60 * 60 * 1000;

const same = (a, b) => Boolean(a) && String(a).toLowerCase() === String(b || "").toLowerCase();

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch { return {}; }
}
function store(next) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: no memory, nothing breaks */ }
}
const mine = (userId) => { const p = load(); return same(p.userId, userId) ? p : { userId }; };

export function forgetPlace() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** A chapter is open on the screen. `open` stays true if the phone drops the page: nothing ran to say he left. */
export function enterChapter(userId, path) {
  if (userId) store({ ...mine(userId), path, open: true, at: Date.now() });
}
/** He went somewhere else in the app himself. */
export function leaveChapter() {
  const p = load();
  if (p.open) store({ ...p, open: false });
}

/** The chapter to go back to when the app starts over, or null. */
export function placeToReturnTo(userId, now = Date.now()) {
  const p = load();
  return p.open && same(p.userId, userId) && /^\/studio\/[^/]+\/[^/]+\/[^/]+$/.test(p.path || "") && now - (p.at || 0) < RETURN_WITHIN_MS ? p.path : null;
}
/** Who was writing here, so a sign-in that ran out asks for their PIN on the page they left. */
export function lastWriter() {
  const p = load();
  return p.open ? p.userId || "" : "";
}

export function saveSpot(userId, docId, spot) {
  if (!userId) return;
  const p = mine(userId);
  const spots = { ...(p.spots || {}) };
  delete spots[docId];
  if (spot) spots[docId] = spot;
  store({ ...p, at: Date.now(), spots: Object.fromEntries(Object.entries(spots).slice(-KEEP_SPOTS)) });
}
export function savedSpot(userId, docId) {
  return mine(userId).spots?.[docId] || null;
}

function fingerprint(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}.${h.toString(36)}`;
}

/** The paragraph at the top of the screen and how far into it the screen begins. Null at the very top. */
export function readSpot(scroller, blocks) {
  if (!scroller || !blocks.length || scroller.scrollTop <= 4) return null;
  const top = scroller.getBoundingClientRect().top;
  const index = blocks.findIndex((b) => b.getBoundingClientRect().bottom > top + 1);
  if (index < 0) return null;
  const box = blocks[index].getBoundingClientRect();
  return { index, into: Math.round(((top - box.top) / (box.height || 1)) * 1000) / 1000, print: fingerprint(blocks[index].textContent || "") };
}

/** The same paragraph now: by its words, nearest to where it was; else (`byNumber`) the one with its number. */
export function findSpot(blocks, spot, byNumber = false) {
  let best = -1;
  blocks.forEach((b, i) => {
    if (fingerprint(b.textContent || "") === spot.print && (best < 0 || Math.abs(i - spot.index) < Math.abs(best - spot.index))) best = i;
  });
  return best >= 0 ? best : byNumber && blocks.length > spot.index ? spot.index : -1;
}

export function goToSpot(scroller, block, spot) {
  const box = block.getBoundingClientRect();
  scroller.scrollTop += box.top + spot.into * box.height - scroller.getBoundingClientRect().top;
}
