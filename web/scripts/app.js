"use strict";

/// ---------------------------------------------------------------------------
/// Constants & state
/// ---------------------------------------------------------------------------
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DATE_KEY_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})-(tasks|journal|horoscope)$/;
const LONG_DATE = { weekday: "long", year: "numeric", month: "long", day: "numeric" };
const STYLES = ["glass", "paper", "heatmap"];

const el = (id) => document.getElementById(id);

const calendarBody = el("calendar-body");
const drawer = el("drawer");
const settingsPanel = el("settingsPanel");

/// User settings (persisted) and which API features have keys configured.
const settings = {
  style: "glass",
  transparency: 0,     // 0-100, how much of the desktop picture shows
  rail: true,
  zipCode: "97202",
  weather: true,
  sound: false,
  showHidden: false,
  fullMoons: true,
  horoscope: false,
  zodiacSign: "Scorpio",
  dreams: false,       // Dream board (data from Morrow)
  dreamMarkers: true,
  dreamCard: true,
};
const features = { weather: false, horoscope: false };

let today = new Date();
let displayYear = today.getFullYear();
let dateKey = "";          // day open in the day panel, e.g. "2026-12-19"
let tasks = [];            // tasks of the open day
let quill = null;
let journalDirty = false;
let journalSaveTimer = null;

/// ---------------------------------------------------------------------------
/// Date helpers. Keys are "YYYY-M-D" (no zero padding) and double as cell ids.
/// ---------------------------------------------------------------------------
function KeyFromDate(d) {
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}

function DateFromKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function LongDate(key) {
  return DateFromKey(key).toLocaleDateString(undefined, LONG_DATE);
}

function TodayKey() {
  return KeyFromDate(today);
}

function StartOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/// HtmlToText(html) : plain text of stored journal HTML (parsed inertly)
function HtmlToText(html) {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.body.textContent || "").trim();
}

function HtmlHasImage(html) {
  return Boolean(html) && /<img\b/i.test(html);
}

/// ---------------------------------------------------------------------------
/// Storage (IndexedDB via localforage)
/// ---------------------------------------------------------------------------
function SaveContent(key, value) {
  return localforage.setItem(key, value).catch((err) => console.error(err));
}

function RemoveContent(key) {
  return localforage.removeItem(key).catch((err) => console.error(err));
}

function LoadContent(key) {
  return localforage.getItem(key).catch((err) => {
    console.error(err);
    return null;
  });
}

/// CleanUpStorage() : removes empty task lists and empty journal entries
async function CleanUpStorage() {
  const keys = await localforage.keys();
  for (const key of keys) {
    const m = DATE_KEY_RE.exec(key);
    if (!m || m[4] === "horoscope") continue;
    const value = await LoadContent(key);
    const empty =
      value == null ||
      (Array.isArray(value) && value.length === 0) ||
      (typeof value === "string" && !HtmlToText(value) && !HtmlHasImage(value));
    if (empty) await RemoveContent(key);
  }
}

/// ---------------------------------------------------------------------------
/// Calendar
/// ---------------------------------------------------------------------------
function UpdateYear() {
  el("cornerYear").textContent = displayYear;
  DisplayYear(displayYear);
}

function Next() {
  displayYear++;
  UpdateYear();
}

function Previous() {
  displayYear--;
  UpdateYear();
}

/// DisplayYear(year) : builds one row per month, days aligned to weekday columns
function DisplayYear(year) {
  calendarBody.innerHTML = "";
  for (let m = 0; m < 12; m++) {
    calendarBody.appendChild(DisplayMonth(m, year));
  }
  if (dateKey && el(dateKey)) el(dateKey).classList.add("activeDate");
  HighlightDates();
  RenderFullMoons();
  RenderEventBarsSoon();
  if (Dreams()) Dreams().renderYear(year);
}

function DisplayMonth(month, year) {
  const row = document.createElement("tr");
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayKey = TodayKey();
  const todayStart = StartOfDay(today);

  const label = document.createElement("td");
  label.className = "month";
  label.textContent = MONTHS[month];
  row.appendChild(label);

  for (let j = 0; j < firstDay + daysInMonth; j++) {
    const cell = document.createElement("td");
    if (j < firstDay) {
      cell.className = "notCalendarDay";
    } else {
      const day = j - firstDay + 1;
      const key = year + "-" + (month + 1) + "-" + day;
      cell.id = key;
      const weekend = j % 7 === 0 || j % 7 === 6;
      cell.classList.add(weekend ? "weekend" : "weekday");
      if (key === todayKey) cell.classList.add("today");
      else if (new Date(year, month, day) < todayStart) cell.classList.add("past");
      const span = document.createElement("span");
      span.textContent = day;
      cell.appendChild(span);
    }
    row.appendChild(cell);
  }
  return row;
}

/// HighlightDates() : marks days that have tasks or a journal entry, and gives
/// every day an activity level (0-4) used by the Heatmap style.
async function HighlightDates() {
  const score = new Map();
  const marked = new Set(); // days with tasks or a journal entry
  const add = (key, n) => score.set(key, (score.get(key) || 0) + n);
  try {
    for (const storeKey of await localforage.keys()) {
      const m = DATE_KEY_RE.exec(storeKey);
      if (!m || m[4] === "horoscope" || Number(m[1]) !== displayYear) continue;
      const key = m[1] + "-" + m[2] + "-" + m[3];
      if (m[4] === "journal") {
        add(key, 2);
      } else {
        const list = await LoadContent(storeKey);
        add(key, Array.isArray(list) ? list.length : 0);
      }
      marked.add(key);
    }
  } catch (err) {
    console.error(err);
  }
  for (const occ of OccurrencesBetween(displayYear + "-01-01", displayYear + "-12-31")) {
    for (let d = DateFromIso(occ.start); IsoFromDate(d) <= occ.end; d.setDate(d.getDate() + 1)) {
      if (d.getFullYear() === displayYear) add(KeyFromDate(d), 1);
    }
  }
  calendarBody.querySelectorAll("td[id]").forEach((cell) => {
    const s = score.get(cell.id) || 0;
    cell.dataset.level = s === 0 ? 0 : s === 1 ? 1 : s <= 3 ? 2 : s <= 5 ? 3 : 4;
    cell.classList.toggle("hasEvent", marked.has(cell.id));
  });
}

/// RenderFullMoons() : a small full moon icon on each full moon day (moons.js),
/// or none when "Full moons" is off in Options
function RenderFullMoons() {
  calendarBody.querySelectorAll("img.fullMoonIcon").forEach((img) => img.remove());
  if (!settings.fullMoons) return;
  for (const d of FullMoonsInYear(displayYear)) {
    const cell = el(KeyFromDate(d));
    if (!cell) continue;
    const img = document.createElement("img");
    img.className = "fullMoonIcon";
    img.src = "images/fullmoon.png";
    img.alt = "Full moon";
    img.title = "Full moon, " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    cell.appendChild(img);
  }
}

/// CheckForNewDay() : the page never reloads, so roll "today" over at midnight
function CheckForNewDay() {
  SetTimeTint();
  const now = new Date();
  if (KeyFromDate(now) === TodayKey()) return;
  const oldYear = today.getFullYear();
  today = now;
  if (displayYear === oldYear && displayYear !== today.getFullYear()) {
    displayYear = today.getFullYear();
    UpdateYear();
  } else {
    calendarBody.querySelectorAll("td.today").forEach((c) => {
      c.classList.remove("today");
      c.classList.add("past");
    });
    const cell = el(TodayKey());
    if (cell) cell.classList.add("today");
  }
  RenderRail();
}

/// UpdateClock() : the time in the today panel, redrawn on each new minute
function UpdateClock() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).formatToParts(now);
  const clock = el("railClock");
  clock.textContent = parts.filter((p) => p.type !== "dayPeriod").map((p) => p.value).join("").trim();
  const period = parts.find((p) => p.type === "dayPeriod");
  if (period) {
    const small = document.createElement("small");
    small.textContent = period.value;
    clock.append(small);
  }
  clock.title = now.toLocaleTimeString();
  setTimeout(UpdateClock, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
}

/// SetTimeTint() : Glass background hue follows the time of day, in 15-minute
/// steps (a CSS variable change, so nothing animates in between).
const TINT_STOPS = [
  [0, 235], [5, 250], [7, 285], [9, 205], [13, 195], [17, 215], [19, 300], [21, 255], [24, 235],
];
let lastTintStep = -1;
function SetTimeTint() {
  const now = new Date();
  const step = now.getHours() * 4 + Math.floor(now.getMinutes() / 15);
  if (step === lastTintStep) return;
  lastTintStep = step;
  const h = step / 4;
  let i = 0;
  while (TINT_STOPS[i + 1][0] <= h) i++;
  const [h0, hue0] = TINT_STOPS[i];
  const [h1, hue1] = TINT_STOPS[i + 1];
  const hue = hue0 + ((hue1 - hue0) * (h - h0)) / (h1 - h0);
  document.body.style.setProperty("--tint-h", Math.round(hue));
}

/// ---------------------------------------------------------------------------
/// Day panel
/// ---------------------------------------------------------------------------
function IsDayOpen() {
  return drawer.classList.contains("open");
}

/// OpenDay(cell, options) : shows the day panel for a calendar cell (or switches
/// to it if the panel is already open). options.focus scrolls to "events",
/// "tasks" or "journal"; options.range pre-fills a new event.
async function OpenDay(cell, options = {}) {
  if (!cell) return;
  if (IsDayOpen() && dateKey !== cell.id && journalDirty) await SaveJournal();
  document.querySelectorAll(".activeDate").forEach((c) => c.classList.remove("activeDate"));
  dateKey = cell.id;
  cell.classList.add("activeDate");

  const d = DateFromKey(dateKey);
  el("dayWeekday").textContent = d.toLocaleDateString(undefined, { weekday: "long" });
  el("dayTitle").textContent = d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });

  PrepareEvents(options.range);
  LoadJournal(dateKey);
  LoadTasks(dateKey);
  LoadCarriedOver(dateKey);
  RenderHoroscope(dateKey);
  RenderWeather(dateKey);
  if (Dreams()) Dreams().renderDay(dateKey);

  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  RequestKeyboard(true);
  Clicker();

  const target = { events: "eventsSection", tasks: "tasksSection", journal: "journalSection" }[options.focus];
  if (target) {
    el(target).scrollIntoView({ block: "start" });
    if (options.focus === "tasks") el("taskInput").focus();
    if (options.focus === "journal") setTimeout(() => quill.focus(), 50);
  } else {
    drawer.querySelector(".drawerBody").scrollTop = 0;
  }
}

/// CloseDay() : saves pending journal edits, tidies storage, refreshes markers
async function CloseDay() {
  if (!IsDayOpen()) return;
  drawer.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  RequestKeyboard(false);
  document.querySelectorAll(".activeDate").forEach((c) => c.classList.remove("activeDate"));
  if (journalDirty) await SaveJournal();
  dateKey = "";
  if (Dreams()) Dreams().closeDay();
  el("taskList").innerHTML = "";
  el("carriedOverList").innerHTML = "";
  await CleanUpStorage();
  HighlightDates();
  RenderRail();
}

/// ---------------------------------------------------------------------------
/// Tasks
/// ---------------------------------------------------------------------------
async function LoadTasks(key) {
  const value = await LoadContent(key + "-tasks");
  if (key !== dateKey) return; // another day was opened meanwhile
  tasks = Array.isArray(value) ? value : [];
  RenderTaskList(el("taskList"), tasks, key);
}

function SaveTasks(key, list) {
  const done = list.length ? SaveContent(key + "-tasks", list) : RemoveContent(key + "-tasks");
  return done.then(() => {
    if (key === TodayKey() || DateFromKey(key) < StartOfDay(today)) RenderRail();
  });
}

/// CollectCarriedOver(key) : every unfinished task from days before key, oldest first
async function CollectCarriedOver(key) {
  const cutoff = DateFromKey(key);
  const found = [];
  for (const storeKey of await localforage.keys()) {
    const m = DATE_KEY_RE.exec(storeKey);
    if (!m || m[4] !== "tasks") continue;
    const dayKey = m[1] + "-" + m[2] + "-" + m[3];
    const day = DateFromKey(dayKey);
    if (day >= cutoff) continue;
    const list = await LoadContent(storeKey);
    if (!Array.isArray(list)) continue;
    for (const obj of list) {
      if (!obj.done) found.push({ obj, list, dayKey, day });
    }
  }
  return found.sort((a, b) => a.day - b.day);
}

async function LoadCarriedOver(key) {
  const items = await CollectCarriedOver(key);
  if (key !== dateKey) return;
  RenderCarriedOver(items);
}

/// RenderCarriedOver(items) : ticking one off saves it back to the day it came from
function RenderCarriedOver(items) {
  const listEl = el("carriedOverList");
  listEl.innerHTML = "";
  el("carriedOver").hidden = items.length === 0;
  el("carriedOverCount").textContent = items.length;
  for (const { obj, list, dayKey, day } of items) {
    const li = document.createElement("li");
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "animatedCheckbox";
    checkbox.addEventListener("change", () => {
      obj.done = checkbox.checked;
      li.classList.toggle("on", obj.done);
      SaveTasks(dayKey, list);
      if (Dreams()) Dreams().taskToggled(obj, dayKey);
      Clicker();
      el("carriedOverCount").textContent = listEl.querySelectorAll("li:not(.on)").length;
    });
    const text = document.createElement("span");
    text.textContent = obj.task;
    const when = document.createElement("span");
    when.className = "carriedFrom";
    when.textContent = ShortDayLabel(day);
    label.append(checkbox, text);
    li.append(label, when);
    listEl.appendChild(li);
  }
}

function ShortDayLabel(day) {
  return day.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
    (day.getFullYear() !== today.getFullYear() ? ", " + day.getFullYear() : "");
}

/// RenderTaskList(listEl, list, key, options) : checkbox list bound to the task objects
function RenderTaskList(listEl, list, key, options = {}) {
  listEl.innerHTML = "";
  if (!list.length && options.emptyText) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = options.emptyText;
    listEl.appendChild(li);
  }
  list.forEach((obj) => {
    const li = document.createElement("li");
    li.classList.toggle("on", Boolean(obj.done));

    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(obj.done);
    checkbox.className = "animatedCheckbox";
    checkbox.addEventListener("change", () => {
      obj.done = checkbox.checked;
      li.classList.toggle("on", obj.done);
      SaveTasks(key, list).then(() => SyncOpenDay(key));
      if (Dreams()) Dreams().taskToggled(obj, key);
      Clicker();
    });
    const text = document.createElement("span");
    text.textContent = obj.task;
    label.append(checkbox, text);
    li.appendChild(label);

    const btnDel = document.createElement("button");
    btnDel.className = "btn_del";
    btnDel.title = "Delete task";
    btnDel.addEventListener("click", () => {
      const i = list.indexOf(obj);
      if (i !== -1) list.splice(i, 1);
      SaveTasks(key, list).then(() => SyncOpenDay(key));
      RenderTaskList(listEl, list, key, options);
    });
    li.appendChild(btnDel);
    // Dream board: a ◆ button links the task to a dream.
    if (Dreams()) {
      Dreams().decorateTask(li, obj, key, () => {
        SaveTasks(key, list).then(() => SyncOpenDay(key));
        RenderTaskList(listEl, list, key, options);
      });
    }
    listEl.appendChild(li);
  });
}

/// SyncOpenDay(key) : the rail and the day panel can show the same day's tasks
function SyncOpenDay(key) {
  if (IsDayOpen() && key === dateKey) LoadTasks(dateKey);
}

/// AddTask(e) : adds a task from the day panel
function AddTask(e) {
  e.preventDefault();
  const input = el("taskInput");
  const text = input.value.trim();
  if (!text || !dateKey) return;
  tasks.push({ id: crypto.randomUUID(), task: text, done: false });
  input.value = "";
  SaveTasks(dateKey, tasks);
  RenderTaskList(el("taskList"), tasks, dateKey);
  Clicker();
}

/// ---------------------------------------------------------------------------
/// Journal (Quill)
/// ---------------------------------------------------------------------------
function JournalInit() {
  const options = {
    theme: "snow",
    placeholder: "How was the day?",
    modules: { toolbar: "#toolbar", imageResize: { displaySize: true } },
  };
  try {
    quill = new Quill("#journalEditor", options);
  } catch (err) {
    console.warn("Image resize unavailable, starting editor without it", err);
    delete options.modules.imageResize;
    quill = new Quill("#journalEditor", options);
  }
  quill.on("text-change", (_delta, _old, source) => {
    if (source !== "user") return;
    journalDirty = true;
    clearTimeout(journalSaveTimer);
    journalSaveTimer = setTimeout(SaveJournal, 1500);
  });
}

async function LoadJournal(key) {
  const value = await LoadContent(key + "-journal");
  if (key !== dateKey) return;
  clearTimeout(journalSaveTimer);
  quill.setContents(quill.clipboard.convert({ html: value || "" }), "silent");
  quill.history.clear();
  journalDirty = false;
}

/// SaveJournal() : saves the open day's journal (removes it if empty)
async function SaveJournal() {
  clearTimeout(journalSaveTimer);
  if (!dateKey) return;
  journalDirty = false;
  const key = dateKey;
  const empty = !quill.getText().trim() && !quill.root.querySelector("img");
  if (empty) await RemoveContent(key + "-journal");
  else await SaveContent(key + "-journal", quill.root.innerHTML);
  if (key === TodayKey()) RenderRail();
}

async function DeleteJournal() {
  if (!dateKey) return;
  if (!confirm("Delete the journal entry for " + LongDate(dateKey) + "?")) return;
  clearTimeout(journalSaveTimer);
  quill.setText("", "silent");
  quill.history.clear();
  journalDirty = false;
  await RemoveContent(dateKey + "-journal");
  if (dateKey === TodayKey()) RenderRail();
  ShowSnackbar("Journal entry deleted");
}

/// ---------------------------------------------------------------------------
/// Weather & moon phase (fetched by the main process)
/// ---------------------------------------------------------------------------
const MOON_PHASES = [
  ["newmoon.png", "New Moon"],
  ["waxingcrescent.png", "Waxing Crescent"],
  ["firstquarter.png", "First Quarter"],
  ["waxinggibbous.png", "Waxing Gibbous"],
  ["fullmoon.png", "Full Moon"],
  ["waninggibbous.png", "Waning Gibbous"],
  ["lastquarter.png", "Last Quarter"],
  ["waningcrescent.png", "Waning Crescent"],
];

/// MoonPhase(p) : p is 0..1 (0 = new, 0.5 = full); splits the cycle into 8 equal parts
function MoonPhase(p) {
  const index = Math.floor((((Number(p) || 0) + 1 / 16) % 1) * 8);
  return MOON_PHASES[index];
}

function WeatherEnabled() {
  return settings.weather && features.weather && window.almanac;
}

function MoonImage(phase) {
  const [icon, name] = MoonPhase(phase);
  const img = document.createElement("img");
  img.className = "moonphase";
  img.src = "images/" + icon;
  img.alt = name;
  img.title = name;
  return [img, name];
}

async function RenderWeather(key) {
  const container = document.querySelector(".weatherContainer");
  container.innerHTML = "";
  if (!WeatherEnabled()) return;
  container.textContent = "Loading weather\u2026";
  const result = await window.almanac.weather(settings.zipCode, key);
  if (key !== dateKey) return;
  container.innerHTML = "";
  if (!result || result.error) {
    container.textContent = "Weather unavailable";
    container.title = result && result.error ? result.error : "";
    return;
  }
  const temps = document.createElement("div");
  temps.textContent =
    Math.round(result.tempmin) + "\u00b0 \u2013 " + Math.round(result.tempmax) + "\u00b0F" +
    (result.conditions ? " \u00b7 " + result.conditions : "");
  const moon = document.createElement("div");
  moon.className = "weatherMoon";
  const [img, name] = MoonImage(result.moonphase);
  moon.append(img, document.createTextNode(name));
  container.append(temps, moon);
}

/// ---------------------------------------------------------------------------
/// Horoscope (API Ninjas). A free key only gets today's reading, so it is fetched for today and
/// saved; earlier days show whatever was saved on that day.
/// ---------------------------------------------------------------------------
async function RenderHoroscope(key) {
  const section = el("horoscopeSection");
  const container = el("horoscopeContainer");
  container.innerHTML = "";
  section.hidden = !settings.horoscope;
  if (!settings.horoscope) return;

  const storeKey = key + "-horoscope";
  let saved = await LoadContent(storeKey);
  if (key !== dateKey) return;

  const isToday = key === TodayKey();
  const stale = !saved || saved.sign !== settings.zodiacSign || !saved.data || typeof saved.data.horoscope !== "string";
  if (stale && isToday && features.horoscope) {
    container.textContent = "Consulting the stars\u2026";
    const result = await window.almanac.horoscope(settings.zodiacSign);
    if (key !== dateKey) return;
    if (result && !result.error) {
      saved = { sign: settings.zodiacSign, data: result.data };
      SaveContent(storeKey, saved);
    } else {
      container.textContent = "Horoscope unavailable" + (result && result.error ? ": " + result.error : "");
      return;
    }
  }

  container.innerHTML = "";
  if (!saved) {
    container.textContent = isToday ? "No horoscope available." : "No horoscope was saved for this day.";
    return;
  }
  const data = saved.data;
  if (data && typeof data.horoscope === "string") {
    // API Ninjas: one paragraph. Their free plan asks for a credit.
    const p = document.createElement("p");
    p.textContent = data.horoscope;
    const credit = document.createElement("a");
    credit.className = "horoscopeCredit";
    credit.href = "https://api-ninjas.com/api/horoscope";
    credit.target = "_blank";
    credit.rel = "noopener";
    credit.textContent = "Horoscope by API Ninjas";
    container.append(p, credit);
  } else if (data && typeof data === "object") {
    // Readings saved from the old RapidAPI service: a set of named fields.
    for (const [name, value] of Object.entries(data)) {
      if (value == null || value === "" || name === "status") continue;
      const p = document.createElement("p");
      const strong = document.createElement("strong");
      strong.textContent = name.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2") + ": ";
      p.append(strong, typeof value === "object" ? JSON.stringify(value) : String(value));
      container.appendChild(p);
    }
  } else {
    const p = document.createElement("p");
    p.textContent = String(data);
    container.appendChild(p);
  }
}

/// ---------------------------------------------------------------------------
/// Today panel (rail)
/// ---------------------------------------------------------------------------
let railTasks = [];

async function RenderRail() {
  if (!settings.rail) return;
  const key = TodayKey();
  const d = StartOfDay(today);

  el("railWeekday").textContent = d.toLocaleDateString(undefined, { weekday: "long" });
  el("railDate").textContent = d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const daysInYear = (new Date(d.getFullYear() + 1, 0, 1) - yearStart) / 864e5;
  const dayOfYear = Math.round((d - yearStart) / 864e5) + 1;
  el("yearProgressBar").style.width = ((dayOfYear / daysInYear) * 100).toFixed(1) + "%";
  el("yearProgressText").textContent =
    "Day " + dayOfYear + " of " + daysInYear + " \u00b7 " + (daysInYear - dayOfYear) + " days left";

  // Today's tasks
  const value = await LoadContent(key + "-tasks");
  railTasks = Array.isArray(value) ? value : [];
  RenderTaskList(el("railTasks"), railTasks, key, { emptyText: "Nothing yet" });

  // Carried-over count
  const carried = await CollectCarriedOver(key);
  const chip = el("railCarried");
  chip.hidden = carried.length === 0;
  chip.textContent = carried.length + " carried over";

  // Upcoming events
  RenderRailEvents();

  // Journal preview
  const journal = HtmlToText(await LoadContent(key + "-journal"));
  el("railJournal").textContent = journal
    ? journal.length > 220 ? journal.slice(0, 220) + "\u2026" : journal
    : "Nothing written today.";
  el("railJournalBtn").textContent = journal ? "Open \u2192" : "Write \u2192";

  if (Dreams()) Dreams().renderRail();
}

function RenderRailEvents() {
  const list = el("railEvents");
  list.innerHTML = "";
  const todayIso = IsoFromDate(today);
  const upcoming = UpcomingOccurrences(8);
  if (!upcoming.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No upcoming events";
    list.appendChild(li);
    return;
  }
  for (const occ of upcoming) {
    const { ev } = occ;
    const li = document.createElement("li");
    const dot = document.createElement("span");
    dot.className = "eventDot";
    dot.style.setProperty("--c", ev.color);
    const title = document.createElement("span");
    title.className = "evTitle";
    title.textContent = (ev.repeat ? "\u21bb " : "") + ev.title;
    const when = document.createElement("span");
    when.className = "when";
    when.textContent = WhenText(occ, todayIso);
    li.title = ev.title + " (" + RangeText(occ) + ")" + (ev.repeat ? "\n" + RepeatText(ev) : "");
    li.append(dot, title, when);
    li.addEventListener("click", () => {
      const start = occ.start < todayIso ? todayIso : occ.start;
      const d = DateFromIso(start);
      if (d.getFullYear() !== displayYear) {
        displayYear = d.getFullYear();
        UpdateYear();
      }
      OpenDay(el(KeyFromDate(d)), { focus: "events" });
    });
    list.appendChild(li);
  }
}

/// WhenText(occ, todayIso) : "today", "tomorrow", "Thursday", "now · to Dec 31", ...
function WhenText(ev, todayIso) {
  if (ev.start === todayIso && ev.end === todayIso) return "today";
  if (ev.start <= todayIso) return ev.end === todayIso ? "ends today" : "now \u00b7 to " + ShortDate(ev.end);
  const days = Math.round((DateFromIso(ev.start) - DateFromIso(todayIso)) / 864e5);
  if (days === 1) return "tomorrow";
  if (days < 7) return DateFromIso(ev.start).toLocaleDateString(undefined, { weekday: "long" });
  return ShortDate(ev.start);
}

/// RenderRailWeather() : today's weather, refreshed hourly
async function RenderRailWeather() {
  const box = el("railWeather");
  if (!WeatherEnabled() || !settings.rail) {
    box.hidden = true;
    return;
  }
  const result = await window.almanac.weather(settings.zipCode, TodayKey());
  if (!result || result.error) {
    box.hidden = true;
    return;
  }
  box.innerHTML = "";
  const [img, name] = MoonImage(result.moonphase);
  const text = document.createElement("div");
  const temp = document.createElement("div");
  temp.className = "railTemp";
  temp.textContent = Math.round(result.tempmin) + "\u00b0 / " + Math.round(result.tempmax) + "\u00b0";
  const sub = document.createElement("div");
  sub.className = "railMuted";
  sub.textContent = (result.conditions || "") + " \u00b7 " + name;
  text.append(temp, sub);
  box.append(img, text);
  box.hidden = false;
}

function OpenToday(focus) {
  if (displayYear !== today.getFullYear()) {
    displayYear = today.getFullYear();
    UpdateYear();
  }
  OpenDay(el(TodayKey()), { focus });
}

function AddRailTask(e) {
  e.preventDefault();
  const input = el("railTaskInput");
  const text = input.value.trim();
  if (!text) return;
  railTasks.push({ id: crypto.randomUUID(), task: text, done: false });
  input.value = "";
  const key = TodayKey();
  SaveTasks(key, railTasks).then(() => {
    SyncOpenDay(key);
    HighlightDates();
  });
  Clicker();
}

/// ---------------------------------------------------------------------------
/// Settings
/// ---------------------------------------------------------------------------
function CheckZip(value) {
  return /^\d{5}(-\d{4})?$/.test(String(value));
}

function ApplyStyle(style) {
  document.body.dataset.style = style;
  RenderEventBarsSoon();
}

/// ApplyTransparency(percent) : resolves to false if there is no picture to show
function ApplyTransparency(percent) {
  el("transparencyValue").textContent = percent + "%";
  return Backdrop.Set(percent);
}

function ApplyRail(show) {
  document.body.classList.toggle("no-rail", !show);
  if (show) {
    RenderRail();
    RenderRailWeather();
  }
  RenderEventBarsSoon();
}

/// LoadGlobalSettings() : reads saved settings and syncs the settings panel
async function LoadGlobalSettings() {
  if (window.almanac) {
    Object.assign(features, await window.almanac.features());
  }

  const names = ["style", "showRail", "zipCode", "showWeather", "enableSounds", "enableHoroscope", "zodiacSign", "showHiddenEvents",
    "enableDreams", "dreamMarkers", "dreamCard", "showFullMoons", "transparency"];
  const [style, rail, zip, weather, sound, horoscope, sign, showHidden, dreams, dreamMarkers, dreamCard, fullMoons, transparency] =
    await Promise.all(names.map(LoadContent));
  if (STYLES.includes(style)) settings.style = style;
  if (typeof rail === "boolean") settings.rail = rail;
  if (CheckZip(zip)) settings.zipCode = zip;
  if (typeof weather === "boolean") settings.weather = weather;
  if (typeof sound === "boolean") settings.sound = sound;
  if (typeof horoscope === "boolean") settings.horoscope = horoscope;
  if (typeof sign === "string") settings.zodiacSign = sign;
  if (typeof showHidden === "boolean") settings.showHidden = showHidden;
  if (typeof dreams === "boolean") settings.dreams = dreams;
  if (typeof dreamMarkers === "boolean") settings.dreamMarkers = dreamMarkers;
  if (typeof dreamCard === "boolean") settings.dreamCard = dreamCard;
  if (typeof fullMoons === "boolean") settings.fullMoons = fullMoons;
  if (transparency >= 0 && transparency <= 100) settings.transparency = Number(transparency);

  document.querySelectorAll('input[name="style"]').forEach((r) => {
    r.checked = r.value === settings.style;
  });
  el("transparency").value = settings.transparency;
  el("showRail").checked = settings.rail;
  el("zipCode").value = settings.zipCode;
  el("showWeather").checked = settings.weather;
  el("enableSounds").checked = settings.sound;
  el("showHiddenEvents").checked = settings.showHidden;
  el("showFullMoons").checked = settings.fullMoons;
  el("enableHoroscope").checked = settings.horoscope;
  el("zodiacSign").value = settings.zodiacSign;
  el("enableDreams").checked = settings.dreams;
  el("dreamMarkers").checked = settings.dreamMarkers;
  el("dreamCard").checked = settings.dreamCard;

  if (!features.weather) {
    el("showWeather").disabled = true;
    el("showWeather").parentElement.title = "Add visualCrossingKey to config.json to enable";
  }
  if (!features.horoscope) {
    el("enableHoroscope").parentElement.title = "Add apiNinjasKey to config.json to fetch new horoscopes";
  }
  ApplyStyle(settings.style);
  ApplyTransparency(settings.transparency);
  ApplyRail(settings.rail);
  RenderFullMoons();
  await ApplyDreams();
}

function BindSettings() {
  document.querySelectorAll('input[name="style"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      settings.style = e.target.value;
      SaveContent("style", settings.style);
      ApplyStyle(settings.style);
    });
  });

  el("transparency").addEventListener("input", (e) => {
    settings.transparency = Number(e.target.value);
    ApplyTransparency(settings.transparency);
  });
  el("transparency").addEventListener("change", async () => {
    SaveContent("transparency", settings.transparency);
    if (!await ApplyTransparency(settings.transparency)) ShowSnackbar("Could not read your desktop picture");
  });

  el("showRail").addEventListener("change", (e) => {
    settings.rail = e.target.checked;
    SaveContent("showRail", settings.rail);
    ApplyRail(settings.rail);
  });

  el("showWeather").addEventListener("change", (e) => {
    settings.weather = e.target.checked;
    SaveContent("showWeather", settings.weather);
    RenderRailWeather();
    ShowSnackbar(settings.weather ? "Weather enabled" : "Weather disabled");
  });

  el("enableSounds").addEventListener("change", (e) => {
    settings.sound = e.target.checked;
    SaveContent("enableSounds", settings.sound);
    ShowSnackbar(settings.sound ? "Sounds enabled" : "Sounds disabled");
    Clicker();
  });

  el("showHiddenEvents").addEventListener("change", (e) => {
    settings.showHidden = e.target.checked;
    SaveContent("showHiddenEvents", settings.showHidden);
    RenderEventBars();
    HighlightDates();
    RenderRailEvents();
    if (dateKey) RenderEventList();
    ShowSnackbar(settings.showHidden ? "Showing hidden events" : "Hiding hidden events");
  });

  el("showFullMoons").addEventListener("change", (e) => {
    settings.fullMoons = e.target.checked;
    SaveContent("showFullMoons", settings.fullMoons);
    RenderFullMoons();
    ShowSnackbar(settings.fullMoons ? "Showing full moons" : "Hiding full moons");
  });

  el("enableHoroscope").addEventListener("change", (e) => {
    settings.horoscope = e.target.checked;
    SaveContent("enableHoroscope", settings.horoscope);
    if (dateKey) RenderHoroscope(dateKey);
    ShowSnackbar(settings.horoscope ? "Horoscope enabled" : "Horoscope disabled");
  });

  el("zodiacSign").addEventListener("change", (e) => {
    settings.zodiacSign = e.target.value;
    SaveContent("zodiacSign", settings.zodiacSign);
    if (dateKey) RenderHoroscope(dateKey);
  });

  el("zipCode").addEventListener("change", (e) => {
    const value = e.target.value.trim();
    if (CheckZip(value)) {
      settings.zipCode = value;
      SaveContent("zipCode", value);
      RenderRailWeather();
      ShowSnackbar("ZIP code updated");
    } else {
      ShowSnackbar("\u201c" + value + "\u201d is not a valid ZIP code");
      e.target.value = settings.zipCode;
    }
  });

  el("enableDreams").addEventListener("change", async (e) => {
    settings.dreams = e.target.checked;
    SaveContent("enableDreams", settings.dreams);
    await ApplyDreams();
    ShowSnackbar(settings.dreams ? "Dream board on" : "Dream board off");
  });
  for (const [id, name] of [["dreamMarkers", "dreamMarkers"], ["dreamCard", "dreamCard"]]) {
    el(id).addEventListener("change", (e) => {
      settings[name] = e.target.checked;
      SaveContent(id, settings[name]);
      if (Dreams()) Dreams().setOptions(DreamOptions());
    });
  }

  // Hover slides the panel up.
  settingsPanel.addEventListener("mouseenter", () => settingsPanel.classList.add("open"));
  settingsPanel.addEventListener("mouseleave", () => settingsPanel.classList.remove("open"));
}

/// ---------------------------------------------------------------------------
/// Wallpaper mode: the window sits behind the desktop icons and only gets
/// mouse input. Typing needs "edit mode", where the window comes to the front.
/// The page asks for it while a day is open or a text box
/// has focus, and gives it back when none of those is true.
/// ---------------------------------------------------------------------------
function IsTextTarget(node) {
  // A slider needs no keyboard, and edit mode would interrupt the drag.
  if (node && node.type === "range") return false;
  return Boolean(node && node.closest && node.closest("input, select, textarea, .ql-editor"));
}

function RequestKeyboard(wanted) {
  if (window.almanac && window.almanac.setInteractive) window.almanac.setInteractive(wanted);
}

function BindWallpaperMode() {
  if (!window.almanac || !window.almanac.onMode) return;
  document.addEventListener("focusin", (e) => {
    if (IsTextTarget(e.target)) RequestKeyboard(true);
  });
  document.addEventListener("focusout", () => {
    setTimeout(() => {
      const stillTyping = IsTextTarget(document.activeElement);
      if (!stillTyping && !IsDayOpen()) RequestKeyboard(false);
    }, 0);
  });
  window.almanac.onMode((mode) => {
    document.body.dataset.mode = mode;
  });
}

/// ---------------------------------------------------------------------------
/// Dream board. The module (web/dreamboard, copied from Morrow) is only
/// loaded once "Dream board" is ticked; unticking hides it all and deletes
/// nothing. Its data is Morrow's dreams.json, reached through window.dreams.
/// ---------------------------------------------------------------------------
let dreamAdapter = null;

/// Dreams() : the adapter while the dream board is on, else null
function Dreams() {
  return dreamAdapter && dreamAdapter.isEnabled() ? dreamAdapter : null;
}

function DreamOptions() {
  return { markers: settings.dreamMarkers, card: settings.dreamCard };
}

/// RefreshDreamTasks() : dreams changed elsewhere; redraw the task lists
function RefreshDreamTasks() {
  RenderRail();
  if (IsDayOpen()) LoadTasks(dateKey);
}

async function ApplyDreams() {
  el("dreamOptions").classList.toggle("off", !settings.dreams);
  el("cornerYear").classList.toggle("dbClickable", settings.dreams);
  el("cornerYear").title = settings.dreams ? "Dream board (B)" : "";
  if (settings.dreams && window.dreams) {
    try {
      if (!dreamAdapter) dreamAdapter = await import("../dreamboard/almanac-adapter.js");
      await dreamAdapter.enable({ options: DreamOptions(), todayKey: TodayKey, snackbar: ShowSnackbar, refresh: RefreshDreamTasks });
    } catch (err) {
      console.error("Dream board failed to load", err);
      ShowSnackbar("Dream board could not load");
      return;
    }
    dreamAdapter.renderYear(displayYear);
  } else if (dreamAdapter) {
    dreamAdapter.disable();
  }
  // Redraw the task lists so the ◆ buttons appear or go.
  RenderRail();
  if (IsDayOpen()) {
    LoadTasks(dateKey);
    if (Dreams()) Dreams().renderDay(dateKey);
  }
}

/// ---------------------------------------------------------------------------
/// Feedback
/// ---------------------------------------------------------------------------
function Clicker() {
  if (!settings.sound) return;
  const tone = el("clickTone");
  tone.currentTime = 0;
  tone.play().catch(() => {});
}

function ShowSnackbar(msg) {
  const bar = document.createElement("div");
  bar.className = "snackbar";
  bar.textContent = msg;
  el("snackbar-container").append(bar);
  setTimeout(() => bar.remove(), 3100);
}

/// ---------------------------------------------------------------------------
/// Events
/// ---------------------------------------------------------------------------
function BindEvents() {
  document.querySelector(".arrows.previous").addEventListener("click", () => {
    Clicker();
    Previous();
  });
  document.querySelector(".arrows.next").addEventListener("click", () => {
    Clicker();
    Next();
  });

  el("drawerClose").addEventListener("click", CloseDay);
  el("taskForm").addEventListener("submit", AddTask);
  el("railTaskForm").addEventListener("submit", AddRailTask);
  el("railCarried").addEventListener("click", () => OpenToday("tasks"));
  el("railJournalBtn").addEventListener("click", () => OpenToday("journal"));

  el("saveJournalBtn").addEventListener("click", async () => {
    await SaveJournal();
    ShowSnackbar("Journal saved");
  });
  el("deleteDailyJournal").addEventListener("click", DeleteJournal);

  // Double-click a day (or its number) to open it.
  calendarBody.addEventListener("dblclick", (e) => {
    const cell = e.target.closest("td[id]");
    if (cell) OpenDay(cell);
  });

  el("cornerYear").addEventListener("click", () => {
    if (Dreams()) Dreams().toggleBoard();
  });

  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest && e.target.closest("input, select, textarea, .ql-editor, [contenteditable]");
    if (e.key === "Escape" && IsDayOpen()) {
      CloseDay();
    } else if (e.key === "Escape" && Dreams() && Dreams().isBoardShown()) {
      Dreams().toggleBoard(false);
    } else if ((e.key === "b" || e.key === "B") && !typing && !e.ctrlKey && !e.altKey && !e.metaKey && Dreams()) {
      Dreams().toggleBoard();
    } else if (e.key === "Escape") {
      if (document.activeElement) document.activeElement.blur();
      RequestKeyboard(false);
    } else if (!e.target.closest("input, select, textarea, .ql-editor")) {
      if (e.key === "ArrowLeft") Previous();
      if (e.key === "ArrowRight") Next();
    }
  });

  UpdateClock();
  window.addEventListener("focus", CheckForNewDay);
  setInterval(CheckForNewDay, 60 * 1000);
  setInterval(RenderRailWeather, 60 * 60 * 1000);
}

/// ---------------------------------------------------------------------------
/// Start up
/// ---------------------------------------------------------------------------
async function Init() {
  SetTimeTint();
  JournalInit();
  BindEvents();
  BindEventControls();
  BindSettings();
  BindWallpaperMode();
  UpdateYear();
  await LoadEvents();
  await LoadGlobalSettings();
  HighlightDates();
}

Init();
