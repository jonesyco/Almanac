// The dreams.json format (version 1), its defaults and small date helpers.
// Dates use Almanac's unpadded "Y-M-D" keys, e.g. "2027-8-15".

import { suggestScene } from "./scenes.js";
import { firstFree, overlaps } from "./layout.js";

export const VERSION = 1;
export const AREAS = ["adventure", "travel", "wonder", "health", "home", "work", "learning", "craft", "money", "other"];
export const STATUSES = ["active", "achieved", "released"];
export const METRIC_KINDS = ["money", "count", "percent"];

const KEY_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

export function isDateKey(value) {
  const m = KEY_RE.exec(String(value || ""));
  if (!m) return false;
  const d = new Date(+m[1], m[2] - 1, +m[3]);
  return d.getMonth() === m[2] - 1 && d.getDate() === +m[3];
}

export function keyFromDate(d) {
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}

export function dateFromKey(key) {
  const [y, m, d] = String(key).split("-").map(Number);
  return new Date(y, m - 1, d);
}

/// "2027-8-15" <-> "2027-08-15" (what <input type="date"> uses)
export function isoFromKey(key) {
  if (!isDateKey(key)) return "";
  const [y, m, d] = key.split("-");
  return y + "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0");
}
export function keyFromIso(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? +m[1] + "-" + +m[2] + "-" + +m[3] : "";
}

export function newId(prefix) {
  const rand = (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(16).slice(2))
    .replace(/-/g, "").slice(0, 8);
  return prefix + "_" + rand;
}

export function emptyData() {
  return { version: VERSION, dreams: [], cards: [], affirmations: [], layout: { columns: 6 } };
}

const str = (v, max = 2000) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const int = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(num(v))));

function normalizeTile(t, columns) {
  const w = int(t && t.w, 1, columns) || 1;
  return {
    x: int(t && t.x, 0, columns - w),
    y: int(t && t.y, 0, 999),
    w,
    h: int(t && t.h, 1, 6) || 1,
  };
}

function normalizeMilestone(m) {
  return {
    ...m,
    id: str(m.id, 40) || newId("m"),
    title: str(m.title, 200),
    date: isDateKey(m.date) ? m.date : "",
    done: Boolean(m.done),
  };
}

function normalizeMetric(m) {
  if (!m || !METRIC_KINDS.includes(m.kind)) return null;
  return { kind: m.kind, target: Math.max(0, num(m.target)), current: Math.max(0, num(m.current)) };
}

export function normalizeDream(d, columns = 6) {
  const area = AREAS.includes(d.area) ? d.area : "other";
  return {
    ...d, // fields a newer version added are kept
    id: str(d.id, 40) || newId("d"),
    title: str(d.title, 200) || "Untitled dream",
    area,
    why: str(d.why),
    image: str(d.image, 300) || suggestScene(area),
    target: isDateKey(d.target) ? d.target : "",
    status: STATUSES.includes(d.status) ? d.status : "active",
    nextStep: str(d.nextStep, 300),
    milestones: Array.isArray(d.milestones) ? d.milestones.filter((m) => m && typeof m === "object").map(normalizeMilestone) : [],
    metric: normalizeMetric(d.metric),
    affirmation: str(d.affirmation, 300),
    proof: Array.isArray(d.proof) ? d.proof.filter((p) => p && typeof p === "object") : [],
    tile: normalizeTile(d.tile, columns),
  };
}

export function normalizeCard(c, columns = 6) {
  return {
    ...c,
    id: str(c.id, 40) || newId("c"),
    kind: c.kind === "quote" ? "quote" : "text",
    text: str(c.text, 1000),
    tile: normalizeTile(c.tile, columns),
  };
}

/// normalize(data) : any parsed dreams.json (or null) -> a complete, valid object
export function normalize(input) {
  const src = input && typeof input === "object" ? input : {};
  const cols = src.layout && Number(src.layout.columns);
  const columns = Number.isFinite(cols) && cols > 0 ? int(cols, 2, 12) : 6;
  const rawDreams = (Array.isArray(src.dreams) ? src.dreams : []).filter((d) => d && typeof d === "object");
  const rawCards = (Array.isArray(src.cards) ? src.cards : []).filter((c) => c && typeof c === "object");
  const data = {
    ...src,
    version: VERSION,
    dreams: rawDreams.map((d) => normalizeDream(d, columns)),
    cards: rawCards.map((c) => normalizeCard(c, columns)),
    affirmations: (Array.isArray(src.affirmations) ? src.affirmations : []).filter((a) => typeof a === "string"),
    layout: { ...(src.layout || {}), columns },
  };
  // Items written without a tile (by hand, or by an older tool) get a free spot.
  const raw = [...rawDreams, ...rawCards];
  const items = [...data.dreams, ...data.cards];
  const placed = items.filter((_, i) => raw[i].tile).map((i) => i.tile);
  items.forEach((item, i) => {
    if (raw[i].tile && !placed.some((t) => t !== item.tile && overlaps(t, item.tile))) return;
    if (raw[i].tile) placed.splice(placed.indexOf(item.tile), 1);
    const size = item.kind ? [2, 1] : [2, 2];
    item.tile = firstFree(placed, Math.min(size[0], columns), size[1], columns);
    placed.push(item.tile);
  });
  return data;
}

/// progress(dream) : 0..1, from milestones if it has any, else from its metric
export function progress(dream) {
  if (dream.status === "achieved") return 1;
  const ms = dream.milestones || [];
  if (ms.length) return ms.filter((m) => m.done).length / ms.length;
  const m = dream.metric;
  if (m && m.target > 0) return Math.min(1, m.current / m.target);
  return 0;
}

/// daysUntil(key, today) : whole days from today to the key (negative if past)
export function daysUntil(key, today = new Date()) {
  if (!isDateKey(key)) return null;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((dateFromKey(key) - start) / 864e5);
}
