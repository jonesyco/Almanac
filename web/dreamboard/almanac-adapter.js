// Almanac integration. Almanac imports this lazily when "Dream board" is
// ticked in its options and calls the hooks below from its own render passes.
// disable() takes everything away again; no data is touched.
//
//   const adapter = await import("../dreamboard/almanac-adapter.js")
//   adapter.enable(host)   // host: see HOST below
//   adapter.renderYear(year) / renderRail() / renderDay(key) / decorateTask(...)

import { createStore } from "./store.js";
import { mountBoard, pictureInto, shortDate } from "./board.js";
import { openDreamPanel } from "./dream-panel.js";
import { dateFromKey, keyFromDate, isDateKey } from "./schema.js";

const MORROW_URL = "https://github.com/jonesyco/Morrow";
const RUN_UP_DAYS = 30;

// HOST (given by Almanac): { todayKey(), snackbar(msg), refresh(),
//   options: { markers, card } }
let host = null;
let store = null;
let unsubscribe = null;
let board = null; // board view, while shown
let panel = null;
let year = null; // year last drawn
let openKey = ""; // day open in the day panel

const active = () => (store ? store.data.dreams.filter((d) => d.status === "active") : []);

function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}

/// enable(almanacHost) : starts watching dreams.json and draws everything
export async function enable(almanacHost) {
  host = almanacHost;
  if (!store) store = createStore();
  // A change from Morrow (or dreams.json appearing) can change the task
  // lists' links too, so Almanac redraws those; local edits only need ours.
  if (!unsubscribe) {
    unsubscribe = store.subscribe((_s, reason) => {
      redraw();
      if (reason !== "local" && host && host.refresh) host.refresh();
    });
  }
  await store.ready;
  redraw();
}

/// disable() : removes every trace from the page
export function disable() {
  hideBoard();
  if (panel) panel.close();
  if (unsubscribe) unsubscribe();
  unsubscribe = null;
  clearYear();
  const card = document.getElementById("dbRailCard");
  if (card) card.remove();
  const day = document.getElementById("dbDaySection");
  if (day) day.remove();
  document.querySelectorAll(".dbTaskLink").forEach((b) => b.remove());
  host = null;
}

export function isEnabled() {
  return host != null;
}

/// setOptions({ markers, card }) : the two sub-options changed
export function setOptions(options) {
  if (!host) return;
  host.options = { ...host.options, ...options };
  redraw();
}

function redraw() {
  if (!host) return;
  if (year != null) renderYear(year);
  renderRail();
  if (openKey) renderDay(openKey);
}

// ---------------------------------------------------------------------------
// Calendar markers: target dates (flag), milestones (dot), the run-up to a
// target (a faint bar along the bottom of the last 30 days).
// ---------------------------------------------------------------------------
function clearYear() {
  document.querySelectorAll(".dbFlag, .dbDot").forEach((n) => n.remove());
  document.querySelectorAll("td.dbRunup").forEach((td) => td.classList.remove("dbRunup"));
  document.querySelectorAll("td[data-db-title]").forEach((td) => {
    td.removeAttribute("title");
    td.removeAttribute("data-db-title");
  });
}

export function renderYear(y) {
  year = y;
  if (!host) return;
  clearYear();
  if (!host.options.markers) return;
  const titles = new Map(); // cell id -> lines for its tooltip
  const note = (key, line) => titles.set(key, [...(titles.get(key) || []), line]);

  for (const d of active()) {
    if (isDateKey(d.target)) {
      const cell = document.getElementById(d.target);
      if (cell) {
        const flag = h("span", "dbFlag");
        cell.append(flag);
        note(d.target, "\u2691 " + d.title + " (target)");
      }
      const end = dateFromKey(d.target);
      for (let i = 1; i <= RUN_UP_DAYS; i++) {
        const day = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i);
        const td = document.getElementById(keyFromDate(day));
        if (td) td.classList.add("dbRunup");
      }
    }
    for (const m of d.milestones) {
      if (!isDateKey(m.date) || m.done) continue;
      const cell = document.getElementById(m.date);
      if (!cell || cell.querySelector(".dbDot")) {
        if (cell) note(m.date, "\u25c6 " + m.title + " \u00b7 " + d.title);
        continue;
      }
      cell.append(h("span", "dbDot"));
      note(m.date, "\u25c6 " + m.title + " \u00b7 " + d.title);
    }
  }
  for (const [key, lines] of titles) {
    const cell = document.getElementById(key);
    if (!cell) continue;
    cell.title = lines.join("\n");
    cell.dataset.dbTitle = "1";
  }
}

// ---------------------------------------------------------------------------
// Today panel card
// ---------------------------------------------------------------------------
function todaysAffirmation() {
  const all = [...active().map((d) => d.affirmation).filter(Boolean), ...store.data.affirmations];
  if (!all.length) return "";
  const t = dateFromKey(host.todayKey());
  const dayNumber = Math.floor((t - new Date(t.getFullYear(), 0, 0)) / 864e5);
  return all[dayNumber % all.length];
}

export function renderRail() {
  if (!host) return;
  const rail = document.getElementById("rail");
  if (!rail) return;
  let card = document.getElementById("dbRailCard");
  if (!host.options.card) {
    if (card) card.remove();
    return;
  }
  if (!card) {
    card = h("section", "railCard dbRailCard");
    card.id = "dbRailCard";
    // After the "Today" card.
    const today = rail.querySelector("#railTasks");
    const after = today ? today.closest(".railCard") : null;
    if (after) after.after(card);
    else rail.append(card);
  }
  card.innerHTML = "";

  const head = h("div", "railCardHead");
  head.append(h("h3", null, "Dreams"));
  card.append(head);

  if (!store.exists) {
    card.classList.add("dbMissing");
    card.append(h("p", "dbStrong", "No dream board yet"));
    card.append(h("p", "railMuted", "Morrow keeps your dreams and their next steps. Almanac shows them here and on the calendar."));
    const link = h("a", "dbGet", "Get Morrow on GitHub \u2197");
    link.href = MORROW_URL;
    link.target = "_blank";
    link.rel = "noopener";
    card.append(link);
    return;
  }
  card.classList.remove("dbMissing");

  const boardBtn = h("button", "linkBtn", "Board \u2192");
  boardBtn.type = "button";
  boardBtn.title = "Board view (B)";
  boardBtn.addEventListener("click", () => toggleBoard());
  head.append(boardBtn);

  const dreams = active();
  if (dreams.length) {
    const mini = h("div", "dbMini");
    for (const d of dreams.slice(0, 3)) {
      const tile = h("button", "dbMiniTile");
      tile.type = "button";
      tile.title = d.title;
      pictureInto(tile, d.image, store);
      tile.addEventListener("click", () => openDream(d.id));
      mini.append(tile);
    }
    card.append(mini);
  }

  const list = h("ul", "dbNext");
  const withSteps = dreams.filter((d) => d.nextStep);
  for (const d of withSteps.slice(0, 4)) {
    const li = h("li");
    li.append(h("span", "dbArrow", "\u2192"));
    const text = h("span", "dbStep");
    text.append(h("span", null, d.nextStep), h("small", null, d.title + (d.target ? " \u00b7 " + shortDate(d.target) : "")));
    li.append(text);
    li.addEventListener("click", () => openDream(d.id));
    list.append(li);
  }
  if (!withSteps.length) {
    const li = h("li", "empty", dreams.length ? "No next steps set" : "No active dreams");
    list.append(li);
  }
  card.append(list);

  const aff = todaysAffirmation();
  if (aff) card.append(h("p", "dbAffirmation", "\u201c" + aff + "\u201d"));
}

// ---------------------------------------------------------------------------
// Day panel: milestones due that day
// ---------------------------------------------------------------------------
export function renderDay(key) {
  openKey = key;
  if (!host) return;
  let section = document.getElementById("dbDaySection");
  const due = [];
  for (const d of store.data.dreams) {
    if (d.status === "released") continue;
    for (const m of d.milestones) if (m.date === key) due.push([d, m]);
    if (d.target === key) due.push([d, null]);
  }
  if (!due.length) {
    if (section) section.remove();
    return;
  }
  if (!section) {
    section = h("section", "card dbDaySection");
    section.id = "dbDaySection";
    const tasks = document.getElementById("tasksSection");
    if (tasks) tasks.before(section);
    else return;
  }
  section.innerHTML = "";
  const head = h("div", "cardHead");
  head.append(h("h3", null, "Dreams"));
  section.append(head);
  const list = h("ul", "checkList");
  for (const [d, m] of due) {
    const li = h("li");
    if (!m) {
      li.append(h("span", "dbTarget", "\u2691 Target day: " + d.title));
    } else {
      li.classList.toggle("on", m.done);
      const label = h("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "animatedCheckbox";
      box.checked = m.done;
      box.addEventListener("change", () => {
        store.update((data) => {
          const dream = data.dreams.find((x) => x.id === d.id);
          const ms = dream && dream.milestones.find((x) => x.id === m.id);
          if (ms) ms.done = box.checked;
        });
      });
      label.append(box, h("span", null, m.title), h("small", "dbOf", " \u00b7 " + d.title));
      li.append(label);
    }
    list.append(li);
  }
  section.append(list);
}

export function closeDay() {
  openKey = "";
  const section = document.getElementById("dbDaySection");
  if (section) section.remove();
}

// ---------------------------------------------------------------------------
// Tasks: a ◆ button links a task to a dream; ticking a linked task adds it to
// the dream's proof (unticking takes it away again).
// ---------------------------------------------------------------------------

/// decorateTask(li, task, key, save) : save() persists the day's task list
export function decorateTask(li, task, key, save) {
  if (!host || !store.exists) return;
  const dream = task.dream && store.dream(task.dream);
  const btn = h("button", "dbTaskLink" + (dream ? " linked" : ""), "\u25c6");
  btn.type = "button";
  btn.title = dream ? "For: " + dream.title + " (click to change)" : "Link to a dream";
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    pickDream(btn, task.dream, (id) => {
      if (id === task.dream) return;
      if (task.done && task.dream) removeProof(task.dream, key, task);
      task.dream = id || undefined;
      if (!id) delete task.dream;
      if (task.done && id) addProof(id, key, task);
      save();
    });
  });
  const del = li.querySelector(".btn_del");
  if (del) del.before(btn);
  else li.append(btn);
}

/// taskToggled(task, key) : Almanac calls this after a checkbox changes
export function taskToggled(task, key) {
  if (!host || !task.dream || !store.dream(task.dream)) return;
  if (task.done) addProof(task.dream, key, task);
  else removeProof(task.dream, key, task);
}

const proofRef = (key, task) => key + "/" + task.id;

function addProof(dreamId, key, task) {
  store.update((data) => {
    const d = data.dreams.find((x) => x.id === dreamId);
    if (!d || d.proof.some((p) => p.ref === proofRef(key, task))) return;
    d.proof.push({ kind: "task", ref: proofRef(key, task), text: task.task, date: key, at: new Date().toISOString() });
  });
}

function removeProof(dreamId, key, task) {
  store.update((data) => {
    const d = data.dreams.find((x) => x.id === dreamId);
    if (d) d.proof = d.proof.filter((p) => p.ref !== proofRef(key, task));
  });
}

function pickDream(anchor, current, done) {
  document.querySelectorAll(".dbPicker").forEach((p) => p.remove());
  const menu = h("div", "dbPicker");
  const add = (id, label) => {
    const b = h("button", id === current ? "on" : "", label);
    b.type = "button";
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.remove();
      done(id);
    });
    menu.append(b);
  };
  for (const d of active()) add(d.id, d.title);
  if (current) add("", "Not linked");
  if (!menu.children.length) menu.append(h("div", "railMuted", "No active dreams"));
  const r = anchor.getBoundingClientRect();
  menu.style.top = Math.min(r.bottom + 4, window.innerHeight - 220) + "px";
  menu.style.right = Math.max(8, window.innerWidth - r.right) + "px";
  document.body.append(menu);
  setTimeout(() => document.addEventListener("click", () => menu.remove(), { once: true }), 0);
}

// ---------------------------------------------------------------------------
// Board view (B or click the year): swaps the year grid for the full board.
// ---------------------------------------------------------------------------
export function isBoardShown() {
  return board != null;
}

export function toggleBoard(show = !board) {
  if (show) showBoard();
  else hideBoard();
}

function showBoard() {
  if (!host || board || !store.exists) {
    if (host && !store.exists) host.snackbar("Install Morrow to make a dream board");
    return;
  }
  const container = document.getElementById("appContainer");
  const view = h("div", "dbBoardView");
  view.id = "dbBoardView";
  const bar = h("div", "dbBoardBar");
  bar.append(h("span", "dbBoardTitle", "Dream board"), h("span", "railMuted", "Esc or B to go back to the calendar"));
  const add = h("button", "linkBtn", "\uff0b Dream");
  add.type = "button";
  add.addEventListener("click", () => board && board.addDream());
  bar.append(add);
  view.append(bar);
  container.append(view);
  document.body.classList.add("dbBoardOn");
  board = mountBoard(view, store, { onOpen: openDream, onError: (m) => host.snackbar(m) });
}

function hideBoard() {
  if (!board) return;
  board.destroy();
  board = null;
  const view = document.getElementById("dbBoardView");
  if (view) view.remove();
  document.body.classList.remove("dbBoardOn");
}

function openDream(id) {
  if (panel) panel.close();
  panel = openDreamPanel(store, id, { onClose: () => { panel = null; }, onError: (m) => host.snackbar(m) });
}

export function isPanelOpen() {
  return panel != null;
}
