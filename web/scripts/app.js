"use strict";

/// ---------------------------------------------------------------------------
/// Constants & state
/// ---------------------------------------------------------------------------
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DATE_KEY_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})-(tasks|journal|horoscope)$/;
const LONG_DATE = { weekday: "long", year: "numeric", month: "long", day: "numeric" };

const el = (id) => document.getElementById(id);

const displayYearContainer = el("displayYear");
const calendarBody = el("calendar-body");
const modal = el("modal");
const settingsPanel = el("settingsPanel");
const gradientLight = el("gradient-rotate");
const gradientDark = el("gradient-rotate-dark");

/// User settings (persisted) and which API features have keys configured.
const settings = {
  zipCode: "97202",
  weather: true,
  sound: false,
  theme: "light",
  horoscope: false,
  zodiacSign: "Scorpio",
};
const features = { weather: false, horoscope: false };

let today = new Date();
let displayYear = today.getFullYear();
let dateKey = "";          // date currently open in the modal, e.g. "2026-12-19"
let tasks = [];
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
  displayYearContainer.textContent = displayYear;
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
  HighlightDates();
  RenderEventBarsSoon();
}

function DisplayMonth(month, year) {
  const row = document.createElement("tr");
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayKey = KeyFromDate(today);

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
      const span = document.createElement("span");
      span.textContent = day;
      cell.appendChild(span);
    }
    row.appendChild(cell);
  }
  return row;
}

/// HighlightDates() : marks the corner of each day that has tasks or a journal entry
async function HighlightDates() {
  document.querySelectorAll("td.hasEvent").forEach((c) => c.classList.remove("hasEvent"));
  try {
    const keys = await localforage.keys();
    for (const key of keys) {
      const m = DATE_KEY_RE.exec(key);
      if (!m || m[4] === "horoscope" || Number(m[1]) !== displayYear) continue;
      const cell = el(m[1] + "-" + m[2] + "-" + m[3]);
      if (cell) cell.classList.add("hasEvent");
    }
  } catch (err) {
    console.error(err);
  }
}

/// CheckForNewDay() : moves the "today" highlight after midnight (the page never reloads)
function CheckForNewDay() {
  const now = new Date();
  if (KeyFromDate(now) === KeyFromDate(today)) return;
  const oldYear = today.getFullYear();
  today = now;
  if (displayYear === oldYear && displayYear !== today.getFullYear() && !IsModalOpen()) {
    displayYear = today.getFullYear();
    UpdateYear();
    return;
  }
  document.querySelectorAll("td.today").forEach((c) => c.classList.remove("today"));
  const cell = el(KeyFromDate(today));
  if (cell) cell.classList.add("today");
}

/// ---------------------------------------------------------------------------
/// Modal
/// ---------------------------------------------------------------------------
function IsModalOpen() {
  return modal.classList.contains("visible");
}

function ShowObject(object) {
  object.classList.add("visible");
  object.classList.remove("invisible");
}

function HideObject(object) {
  object.classList.add("invisible");
  object.classList.remove("visible");
}

/// OpenModal(cell, options) : opens the day view for a calendar cell.
/// options.tab picks the starting tab; options.range pre-fills a new event.
function OpenModal(cell, options = {}) {
  if (IsModalOpen()) return;
  dateKey = cell.id;
  cell.classList.add("activeDate");

  const heading = LongDate(dateKey);
  el("modalDate").textContent = heading;
  el("journalDate").textContent = heading;
  el("tasksDate").textContent = heading;

  PrepareEventsTab(options.range);
  SelectTab(options.tab || "summary");
  LoadPanels(dateKey);
  RenderWeather(dateKey);
  ShowObject(modal);
  Clicker();
}

/// CloseModal() : saves pending journal edits, tidies storage, refreshes markers
async function CloseModal() {
  if (!IsModalOpen()) return;
  HideObject(modal);
  document.querySelectorAll(".activeDate").forEach((c) => c.classList.remove("activeDate"));
  if (journalDirty) await SaveJournal();
  dateKey = "";
  el("taskList").innerHTML = "";
  el("carriedOverList").innerHTML = "";
  await CleanUpStorage();
  HighlightDates();
}

/// SelectTab(name) : tab control of the modal
function SelectTab(name) {
  document.querySelectorAll(".tabcontent").forEach((t) => {
    t.style.display = t.id === name ? "block" : "none";
  });
  document.querySelectorAll(".tablinks").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === name);
  });
  if (name === "summary") {
    RenderSummary();
    RenderSummaryEvents();
  }
  if (name === "events") el("eventTitle").focus();
  if (name === "tasks") el("taskInput").focus();
  if (name === "journal" && quill) quill.focus();
}

/// LoadPanels(key) : loads tab content for the open day
function LoadPanels(key) {
  LoadJournal(key);
  LoadTasks(key);
  LoadCarriedOver(key);
  RenderHoroscope(key);
}

/// ---------------------------------------------------------------------------
/// Tasks
/// ---------------------------------------------------------------------------
async function LoadTasks(key) {
  const value = await LoadContent(key + "-tasks");
  if (key !== dateKey) return; // another day was opened meanwhile
  tasks = Array.isArray(value) ? value : [];
  RenderTaskList(el("taskList"), tasks, key, true);
  RenderSummary();
}

/// LoadCarriedOver(key) : every unfinished task from days before key, oldest first.
/// Ticking one off saves it back to the day it came from.
async function LoadCarriedOver(key) {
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
  if (key !== dateKey) return;
  found.sort((a, b) => a.day - b.day);
  RenderCarriedOver(found);
}

function RenderCarriedOver(items) {
  const section = el("carriedOver");
  const listEl = el("carriedOverList");
  listEl.innerHTML = "";
  section.hidden = items.length === 0;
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
      Clicker();
      el("carriedOverCount").textContent = listEl.querySelectorAll("li:not(.on)").length;
    });
    const text = document.createElement("span");
    text.textContent = obj.task;
    const when = document.createElement("span");
    when.className = "carriedFrom";
    when.textContent = day.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
      (day.getFullYear() !== today.getFullYear() ? ", " + day.getFullYear() : "");
    label.append(checkbox, text);
    li.append(label, when);
    listEl.appendChild(li);
  }
}

function SaveTasks(key, list) {
  return list.length ? SaveContent(key + "-tasks", list) : RemoveContent(key + "-tasks");
}

/// RenderTaskList(listEl, list, key, deletable) : checkbox list bound to the task objects
function RenderTaskList(listEl, list, key, deletable) {
  listEl.innerHTML = "";
  if (!list.length) {
    if (!deletable) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "None listed";
      listEl.appendChild(li);
    }
    return;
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
      SaveTasks(key, list);
      Clicker();
      RenderSummary();
    });
    const text = document.createElement("span");
    text.textContent = obj.task;
    label.append(checkbox, text);
    li.appendChild(label);

    if (deletable) {
      const btnDel = document.createElement("button");
      btnDel.className = "btn_del";
      btnDel.title = "Delete task";
      btnDel.addEventListener("click", () => {
        const i = list.indexOf(obj);
        if (i !== -1) list.splice(i, 1);
        SaveTasks(key, list);
        RenderTaskList(listEl, list, key, deletable);
        RenderSummary();
      });
      li.appendChild(btnDel);
    }
    listEl.appendChild(li);
  });
}

/// AddTask(e) : adds a task from the input box
function AddTask(e) {
  e.preventDefault();
  const input = el("taskInput");
  const text = input.value.trim();
  if (!text || !dateKey) return;
  tasks.push({ id: crypto.randomUUID(), task: text, done: false });
  input.value = "";
  SaveTasks(dateKey, tasks);
  RenderTaskList(el("taskList"), tasks, dateKey, true);
  RenderSummary();
  Clicker();
}

/// RenderSummary() : today's tasks and a journal preview on the summary tab
function RenderSummary() {
  const list = el("summaryTasks");
  list.innerHTML = "";
  if (!tasks.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No tasks";
    list.appendChild(li);
  }
  tasks.forEach((t) => {
    const li = document.createElement("li");
    li.className = t.done ? "done" : "";
    li.textContent = (t.done ? "\u2713 " : "\u2022 ") + t.task;
    list.appendChild(li);
  });

  const preview = el("journalPreview");
  const text = quill ? quill.getText().trim() : "";
  preview.textContent = text
    ? text.length > 600 ? text.slice(0, 600) + "\u2026" : text
    : "No journal entry for this day.";
  preview.classList.toggle("empty", !text);
}

/// ---------------------------------------------------------------------------
/// Journal (Quill)
/// ---------------------------------------------------------------------------
function JournalInit() {
  const options = {
    theme: "snow",
    placeholder: "type something...",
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
  RenderSummary();
}

/// SaveJournal() : saves the open day's journal (removes it if empty)
function SaveJournal() {
  clearTimeout(journalSaveTimer);
  if (!dateKey) return Promise.resolve();
  journalDirty = false;
  const key = dateKey + "-journal";
  const empty = !quill.getText().trim() && !quill.root.querySelector("img");
  return empty ? RemoveContent(key) : SaveContent(key, quill.root.innerHTML);
}

async function DeleteJournal() {
  if (!dateKey) return;
  if (!confirm("Delete the journal entry for " + LongDate(dateKey) + "?")) return;
  clearTimeout(journalSaveTimer);
  quill.setText("", "silent");
  quill.history.clear();
  journalDirty = false;
  await RemoveContent(dateKey + "-journal");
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

async function RenderWeather(key) {
  const container = document.querySelector(".weatherContainer");
  container.innerHTML = "";
  if (!settings.weather || !features.weather) return;
  container.textContent = "Loading weather\u2026";
  const result = await window.playcal.weather(settings.zipCode, key);
  if (key !== dateKey) return;
  container.innerHTML = "";
  if (!result || result.error) {
    container.textContent = "Weather unavailable" + (result && result.error ? ": " + result.error : "");
    return;
  }
  const [icon, phaseName] = MoonPhase(result.moonphase);
  const temps = document.createElement("div");
  temps.className = "weatherTemps";
  temps.textContent =
    Math.round(result.tempmin) + "\u00b0 \u2013 " + Math.round(result.tempmax) + "\u00b0F" +
    (result.conditions ? " \u00b7 " + result.conditions : "");
  const moon = document.createElement("div");
  moon.className = "weatherMoon";
  const img = document.createElement("img");
  img.className = "moonphase";
  img.src = "images/" + icon;
  img.alt = phaseName;
  img.title = phaseName;
  moon.append(img, document.createTextNode(phaseName));
  container.append(temps, moon);
}

/// ---------------------------------------------------------------------------
/// Horoscope. The API only gives today's reading, so it is fetched for today and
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

  const isToday = key === KeyFromDate(today);
  if ((!saved || saved.sign !== settings.zodiacSign) && isToday && features.horoscope) {
    container.textContent = "Consulting the stars\u2026";
    const result = await window.playcal.horoscope(settings.zodiacSign);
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
  if (data && typeof data === "object") {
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
/// Settings
/// ---------------------------------------------------------------------------
function CheckZip(value) {
  return /^\d{5}(-\d{4})?$/.test(String(value));
}

function ApplyTheme(theme) {
  gradientLight.style.display = theme === "light" ? "block" : "none";
  gradientDark.style.display = theme === "dark" ? "block" : "none";
  document.body.dataset.theme = theme;
}

/// LoadGlobalSettings() : reads saved settings and syncs the settings panel
async function LoadGlobalSettings() {
  if (window.playcal) {
    Object.assign(features, await window.playcal.features());
  }

  const [zip, weather, sound, theme, horoscope, sign] = await Promise.all(
    ["zipCode", "showWeather", "enableSounds", "theme", "enableHoroscope", "zodiacSign"].map(LoadContent)
  );
  if (CheckZip(zip)) settings.zipCode = zip;
  if (typeof weather === "boolean") settings.weather = weather;
  if (typeof sound === "boolean") settings.sound = sound;
  if (["light", "dark", "none"].includes(theme)) settings.theme = theme;
  if (typeof horoscope === "boolean") settings.horoscope = horoscope;
  if (typeof sign === "string") settings.zodiacSign = sign;

  el("zipCode").value = settings.zipCode;
  el("showWeather").checked = settings.weather;
  el("enableSounds").checked = settings.sound;
  el("enableHoroscope").checked = settings.horoscope;
  el("zodiacSign").value = settings.zodiacSign;
  document.querySelectorAll('input[name="theme"]').forEach((r) => {
    r.checked = r.value === settings.theme;
  });
  ApplyTheme(settings.theme);

  if (!features.weather) {
    el("showWeather").disabled = true;
    el("showWeather").parentElement.title = "Add visualCrossingKey to config.json to enable";
  }
  if (!features.horoscope) {
    el("enableHoroscope").parentElement.title =
      "Add rapidApiKey to config.json to fetch new horoscopes";
  }
}

function BindSettings() {
  el("showWeather").addEventListener("change", (e) => {
    settings.weather = e.target.checked;
    SaveContent("showWeather", settings.weather);
    ShowSnackbar(settings.weather ? "Weather/moon phase enabled" : "Weather/moon phase disabled");
  });

  el("enableSounds").addEventListener("change", (e) => {
    settings.sound = e.target.checked;
    SaveContent("enableSounds", settings.sound);
    ShowSnackbar(settings.sound ? "Sounds enabled" : "Sounds disabled");
    Clicker();
  });

  el("enableHoroscope").addEventListener("change", (e) => {
    settings.horoscope = e.target.checked;
    SaveContent("enableHoroscope", settings.horoscope);
    ShowSnackbar(settings.horoscope ? "Horoscope enabled" : "Horoscope disabled");
  });

  el("zodiacSign").addEventListener("change", (e) => {
    settings.zodiacSign = e.target.value;
    SaveContent("zodiacSign", settings.zodiacSign);
    ShowSnackbar("Sign set to " + settings.zodiacSign);
  });

  el("zipCode").addEventListener("change", (e) => {
    const value = e.target.value.trim();
    if (CheckZip(value)) {
      settings.zipCode = value;
      SaveContent("zipCode", value);
      ShowSnackbar("ZIP code updated");
    } else {
      ShowSnackbar("\u201c" + value + "\u201d is not a valid ZIP code");
      e.target.value = settings.zipCode;
    }
  });

  document.querySelectorAll('input[name="theme"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      settings.theme = e.target.value;
      SaveContent("theme", settings.theme);
      ApplyTheme(settings.theme);
    });
  });

  // Hover slides the panel up; the star button pins it open.
  settingsPanel.addEventListener("mouseenter", () => settingsPanel.classList.add("open"));
  settingsPanel.addEventListener("mouseleave", () => settingsPanel.classList.remove("open"));
}

function ToggleSettingsPinned() {
  const pinned = settingsPanel.classList.toggle("pinned");
  el("optionsBtn").textContent = pinned ? "\u2605" : "\u2606";
  Clicker();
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
  bar.className = "snackbar show";
  bar.textContent = msg;
  el("snackbar-container").append(bar);
  setTimeout(() => bar.remove(), 3000);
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
  el("optionsBtn").addEventListener("click", ToggleSettingsPinned);

  document.querySelectorAll(".tablinks").forEach((b) => {
    b.addEventListener("click", () => SelectTab(b.dataset.tab));
  });
  el("modalClose").addEventListener("click", CloseModal);
  el("taskForm").addEventListener("submit", AddTask);

  el("saveJournalBtn").addEventListener("click", async () => {
    await SaveJournal();
    ShowSnackbar("Journal saved");
  });
  el("deleteDailyJournal").addEventListener("click", DeleteJournal);

  // Clicking the dimmed area around the dialog closes it.
  modal.addEventListener("click", (e) => {
    if (e.target === modal) CloseModal();
  });

  // Double-click a day (or its number) to open it.
  calendarBody.addEventListener("dblclick", (e) => {
    const cell = e.target.closest("td[id]");
    if (cell) OpenModal(cell);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && IsModalOpen()) {
      CloseModal();
    } else if (!IsModalOpen() && !e.target.closest("input, select, textarea")) {
      if (e.key === "ArrowLeft") Previous();
      if (e.key === "ArrowRight") Next();
    }
  });

  window.addEventListener("focus", CheckForNewDay);
  setInterval(CheckForNewDay, 60 * 1000);
}

/// ---------------------------------------------------------------------------
/// Start up
/// ---------------------------------------------------------------------------
async function Init() {
  displayYearContainer.textContent = displayYear;
  window.fitText(displayYearContainer, 0.27);
  JournalInit();
  BindEvents();
  BindEventControls();
  BindSettings();
  DisplayYear(displayYear);
  await Promise.all([LoadGlobalSettings(), LoadEvents()]);
}

Init();
