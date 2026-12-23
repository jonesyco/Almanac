"use strict";

/// ---------------------------------------------------------------------------
/// Events, including recurring ones
///
/// Stored as one array under the "events" key:
///   { id, title, start: "YYYY-MM-DD", end: "YYYY-MM-DD", color,
///     repeat?: { freq: "weekly"|"biweekly"|"monthly"|"yearly",
///                until?: "YYYY-MM-DD", weekendShift?: true },
///     skip?: ["YYYY-MM-DD", ...],           // occurrence start dates left out
///     hidden?: true }                       // left out unless "Hidden events" is on
/// start/end are the first occurrence; later ones keep the same length.
/// Everything that draws events works on *occurrences* ({ ev, start, end }).
/// Each month is a row on the main screen, so an occurrence is drawn as one bar
/// per month it touches, stacked into lanes when they overlap.
/// ---------------------------------------------------------------------------
const EVENT_COLORS = ["#e4572e", "#f3a712", "#29a36a", "#2e86de", "#8e44ad", "#d6336c", "#16a2b8", "#5d6d7e"];
const REPEAT_FREQS = ["weekly", "biweekly", "monthly", "yearly"];

let events = [];
let editingEventId = null;
let dragAnchor = null;   // cell key where a drag-select started
let dragCurrent = null;

/// ISO helpers: events use zero-padded ISO dates so they sort as strings.
function IsoFromDate(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function IsoFromKey(key) {
  return IsoFromDate(DateFromKey(key));
}
function DateFromIso(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function AddDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function DaysBetween(aIso, bIso) {
  return Math.round((DateFromIso(bIso) - DateFromIso(aIso)) / 864e5);
}
function ShortDate(iso) {
  return DateFromIso(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function Ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/// RangeText(occ) : "Dec 14 – Dec 31" for an occurrence (or an event)
function RangeText(occ) {
  if (occ.start === occ.end) return ShortDate(occ.start);
  const sameYear = occ.start.slice(0, 4) === occ.end.slice(0, 4);
  const end = sameYear ? ShortDate(occ.end) : DateFromIso(occ.end).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return ShortDate(occ.start) + " \u2013 " + end;
}

/// RepeatText(ev) : "Every other Friday", "Monthly on the 15th", ...
function RepeatText(ev) {
  const r = ev.repeat;
  if (!r) return "";
  const d = DateFromIso(ev.start);
  const weekday = d.toLocaleDateString(undefined, { weekday: "long" });
  let text = {
    weekly: "Every " + weekday,
    biweekly: "Every other " + weekday,
    monthly: "Monthly on the " + Ordinal(d.getDate()) + (d.getDate() > 28 ? " (or last day)" : ""),
    yearly: "Every year on " + ShortDate(ev.start),
  }[r.freq];
  if (r.weekendShift) text += ", Friday if on a weekend";
  if (r.until) text += ", until " + DateFromIso(r.until).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return text;
}

/// NthStart(base, freq, k) : nominal start of the k-th occurrence.
/// Monthly/yearly keep the day of month, using the last day in shorter months.
function NthStart(base, freq, k) {
  if (freq === "weekly") return AddDays(base, 7 * k);
  if (freq === "biweekly") return AddDays(base, 14 * k);
  const y = base.getFullYear() + (freq === "yearly" ? k : 0);
  const m = base.getMonth() + (freq === "monthly" ? k : 0);
  const lastDay = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(base.getDate(), lastDay));
}

/// Occurrences(ev, fromIso, toIso) : occurrences overlapping [fromIso, toIso]
function Occurrences(ev, fromIso, toIso) {
  if (!ev.repeat || !REPEAT_FREQS.includes(ev.repeat.freq)) {
    return ev.end >= fromIso && ev.start <= toIso ? [{ ev, start: ev.start, end: ev.end }] : [];
  }
  const { freq, until, weekendShift } = ev.repeat;
  const len = DaysBetween(ev.start, ev.end);
  const base = DateFromIso(ev.start);
  const from = DateFromIso(fromIso);
  const skip = new Set(ev.skip || []);

  // Jump close to the range instead of walking from the first occurrence.
  let k = 0;
  if (freq === "weekly" || freq === "biweekly") {
    const period = freq === "weekly" ? 7 : 14;
    k = Math.floor((DaysBetween(ev.start, fromIso) - len - 3) / period);
  } else if (freq === "monthly") {
    k = (from.getFullYear() - base.getFullYear()) * 12 + from.getMonth() - base.getMonth() - 1 - Math.ceil(len / 28);
  } else {
    k = from.getFullYear() - base.getFullYear() - 1 - Math.ceil(len / 365);
  }
  k = Math.max(0, k);

  const out = [];
  for (let guard = 0; guard < 2000; guard++, k++) {
    const nominal = NthStart(base, freq, k);
    if (until && IsoFromDate(nominal) > until) break;
    let start = nominal;
    if (weekendShift && start.getDay() === 6) start = AddDays(start, -1);
    if (weekendShift && start.getDay() === 0) start = AddDays(start, -2);
    const startIso = IsoFromDate(start);
    if (startIso > toIso) break;
    const endIso = IsoFromDate(AddDays(start, len));
    if (endIso >= fromIso && !skip.has(startIso)) out.push({ ev, start: startIso, end: endIso });
  }
  return out;
}

function CompareOccurrences(a, b) {
  return a.start.localeCompare(b.start) || b.end.localeCompare(a.end) || a.ev.title.localeCompare(b.ev.title);
}

function VisibleEvents() {
  return settings.showHidden ? events : events.filter((ev) => !ev.hidden);
}

function OccurrencesBetween(fromIso, toIso) {
  return VisibleEvents().flatMap((ev) => Occurrences(ev, fromIso, toIso)).sort(CompareOccurrences);
}

function EventsOn(iso) {
  return OccurrencesBetween(iso, iso);
}

/// UpcomingOccurrences(n) : the next occurrence of each event, soonest first
function UpcomingOccurrences(n) {
  const fromIso = IsoFromDate(today);
  const toIso = IsoFromDate(AddDays(today, 400));
  const seen = new Set();
  const out = [];
  for (const occ of OccurrencesBetween(fromIso, toIso)) {
    if (seen.has(occ.ev.id)) continue;
    seen.add(occ.ev.id);
    out.push(occ);
    if (out.length === n) break;
  }
  return out;
}

/// ---------------------------------------------------------------------------
/// Storage
/// ---------------------------------------------------------------------------
async function LoadEvents() {
  const value = await LoadContent("events");
  events = Array.isArray(value) ? value : [];
  RenderEventBarsSoon();
}

function SaveEvents() {
  RenderEventBars();
  HighlightDates();
  RenderRailEvents();
  return SaveContent("events", events);
}

/// ---------------------------------------------------------------------------
/// Bars on the main screen
/// ---------------------------------------------------------------------------
let barFrame = 0;
function RenderEventBarsSoon() {
  cancelAnimationFrame(barFrame);
  barFrame = requestAnimationFrame(RenderEventBars);
}

function RenderEventBars() {
  const layer = el("eventLayer");
  layer.innerHTML = "";
  if (!events.length) return;

  const origin = layer.getBoundingClientRect();
  const yearOccurrences = OccurrencesBetween(displayYear + "-01-01", displayYear + "-12-31");
  // Styles choose full bars with titles, or thin coloured lines (Heatmap).
  const thin = getComputedStyle(document.body).getPropertyValue("--event-bar-mode").trim() === "thin";

  for (let month = 0; month < 12; month++) {
    const monthStart = IsoFromDate(new Date(displayYear, month, 1));
    const monthEnd = IsoFromDate(new Date(displayYear, month + 1, 0));

    // Segments of occurrences that fall in this month, assigned to lanes.
    const lanes = []; // lanes[i] = last end ISO placed in that lane
    const segments = [];
    for (const occ of yearOccurrences) {
      if (occ.end < monthStart || occ.start > monthEnd) continue;
      const segStart = occ.start < monthStart ? monthStart : occ.start;
      const segEnd = occ.end > monthEnd ? monthEnd : occ.end;
      let lane = lanes.findIndex((lastEnd) => lastEnd < segStart);
      if (lane === -1) {
        lane = lanes.length;
        lanes.push(segEnd);
      } else {
        lanes[lane] = segEnd;
      }
      segments.push({ occ, segStart, segEnd, lane });
    }
    if (!segments.length) continue;

    const firstCell = el(KeyFromDate(DateFromIso(monthStart)));
    if (!firstCell) continue;
    const cellRect = firstCell.getBoundingClientRect();
    const numberHeight = firstCell.querySelector("span").getBoundingClientRect().height + 6;
    const gap = 2;
    const barHeight = thin ? 4 : Math.max(14, Math.min(24, Math.round(cellRect.height * 0.2)));
    const maxLanes = Math.max(1, Math.floor((cellRect.height - numberHeight) / (barHeight + gap)));
    const hidden = new Map(); // iso -> count of occurrences not drawn

    for (const seg of segments) {
      const { occ } = seg;
      if (seg.lane >= maxLanes) {
        for (let d = DateFromIso(seg.segStart); IsoFromDate(d) <= seg.segEnd; d.setDate(d.getDate() + 1)) {
          const iso = IsoFromDate(d);
          hidden.set(iso, (hidden.get(iso) || 0) + 1);
        }
        continue;
      }
      const startCell = el(KeyFromDate(DateFromIso(seg.segStart)));
      const endCell = el(KeyFromDate(DateFromIso(seg.segEnd)));
      if (!startCell || !endCell) continue;
      const a = startCell.getBoundingClientRect();
      const b = endCell.getBoundingClientRect();

      const bar = document.createElement("div");
      bar.className = "eventBar";
      if (occ.ev.repeat) bar.classList.add("recurring");
      if (occ.ev.hidden) bar.classList.add("isHidden");
      if (seg.segStart === occ.start) bar.classList.add("startsHere");
      if (seg.segEnd === occ.end) bar.classList.add("endsHere");
      bar.style.setProperty("--c", occ.ev.color);
      if (IsLightColor(occ.ev.color)) bar.classList.add("lightColor");
      bar.style.left = a.left - origin.left + 3 + "px";
      bar.style.width = b.right - a.left - 6 + "px";
      bar.style.height = barHeight + "px";
      bar.style.top = a.bottom - origin.top - (seg.lane + 1) * (barHeight + gap) - (thin ? 4 : 2) + "px";
      bar.textContent = occ.ev.title;
      bar.title = occ.ev.title + " (" + RangeText(occ) + ")" + (occ.ev.repeat ? "\n" + RepeatText(occ.ev) : "");
      bar.dataset.id = occ.ev.id;
      layer.appendChild(bar);
    }

    for (const [iso, count] of hidden) {
      const cell = el(KeyFromDate(DateFromIso(iso)));
      if (!cell) continue;
      const r = cell.getBoundingClientRect();
      const more = document.createElement("div");
      more.className = "eventMore";
      more.textContent = "+" + count;
      more.title = EventsOn(iso).map((o) => o.ev.title).join("\n");
      more.style.right = origin.right - r.right + 4 + "px";
      more.style.top = r.top - origin.top + 4 + "px";
      layer.appendChild(more);
    }
  }
}

/// ---------------------------------------------------------------------------
/// Events section of the day panel
/// ---------------------------------------------------------------------------
function BuildColorSwatches() {
  const box = el("eventColors");
  EVENT_COLORS.forEach((color, i) => {
    const label = document.createElement("label");
    label.style.setProperty("--c", color);
    label.title = color;
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "eventColor";
    input.value = color;
    if (i === 0) input.checked = true;
    label.appendChild(input);
    box.appendChild(label);
  });

  // Last swatch: any colour, from the colour picker.
  const label = document.createElement("label");
  label.id = "customColor";
  label.title = "Custom colour";
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "eventColor";
  const picker = document.createElement("input");
  picker.type = "color";
  picker.id = "eventColorPicker";
  picker.setAttribute("aria-label", "Custom colour");
  for (const type of ["click", "input"]) {
    picker.addEventListener(type, () => {
      SetCustomColor(picker.value);
      radio.checked = true;
    });
  }
  label.append(radio, picker);
  box.appendChild(label);
}

/// SetCustomColor(color) : what the custom swatch shows and starts from
function SetCustomColor(color) {
  const label = el("customColor");
  label.style.setProperty("--c", color);
  label.querySelector('input[type="radio"]').value = color;
  el("eventColorPicker").value = color;
}

/// IsLightColor(color) : "#rrggbb" too light for white text
function IsLightColor(color) {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
}

function SelectedColor() {
  const checked = document.querySelector('input[name="eventColor"]:checked');
  return checked ? checked.value : EVENT_COLORS[0];
}

function SetColor(color) {
  if (!EVENT_COLORS.includes(color)) SetCustomColor(color);
  document.querySelectorAll('input[name="eventColor"]').forEach((r) => {
    r.checked = r.value === color;
  });
}

/// UpdateRepeatFields() : repeat options only show when the event repeats
function UpdateRepeatFields() {
  el("repeatOptions").hidden = el("eventRepeat").value === "";
}

/// ResetEventForm(start, end, show) : empty "new event" form for the given range;
/// the form stays collapsed behind "+ Add" unless show is true.
function ResetEventForm(startIso, endIso, show = false) {
  editingEventId = null;
  el("eventForm").hidden = !show;
  el("eventAddBtn").hidden = show;
  el("eventTitle").value = "";
  el("eventStart").value = startIso;
  el("eventEnd").value = endIso || startIso;
  el("eventRepeat").value = "";
  el("eventUntil").value = "";
  el("eventWeekendShift").checked = false;
  el("eventHidden").checked = false;
  UpdateRepeatFields();
  el("eventFormHeading").textContent = "New event";
  el("eventSubmit").textContent = "Add event";
  // Offer the latest custom colour again, so it's easy to reuse.
  const lastCustom = events.findLast((ev) => !EVENT_COLORS.includes(ev.color));
  if (lastCustom) SetCustomColor(lastCustom.color);
  // Rotate through colours so neighbouring events differ.
  SetColor(EVENT_COLORS[events.length % EVENT_COLORS.length]);
}

function EditEvent(id) {
  const ev = events.find((e) => e.id === id);
  if (!ev) return;
  editingEventId = id;
  el("eventTitle").value = ev.title;
  el("eventStart").value = ev.start;
  el("eventEnd").value = ev.end;
  el("eventRepeat").value = ev.repeat ? ev.repeat.freq : "";
  el("eventUntil").value = (ev.repeat && ev.repeat.until) || "";
  el("eventWeekendShift").checked = Boolean(ev.repeat && ev.repeat.weekendShift);
  el("eventHidden").checked = Boolean(ev.hidden);
  UpdateRepeatFields();
  SetColor(ev.color);
  el("eventFormHeading").textContent = ev.repeat ? "Edit series (first occurrence)" : "Edit event";
  el("eventSubmit").textContent = "Save changes";
  el("eventForm").hidden = false;
  el("eventAddBtn").hidden = true;
  el("eventTitle").focus();
}

function DeleteEvent(id) {
  const ev = events.find((e) => e.id === id);
  if (!ev) return;
  const question = ev.repeat
    ? "Delete every occurrence of \u201c" + ev.title + "\u201d (" + RepeatText(ev) + ")?"
    : "Delete \u201c" + ev.title + "\u201d (" + RangeText(ev) + ")?";
  if (!confirm(question)) return;
  events = events.filter((e) => e.id !== id);
  if (editingEventId === id) ResetEventForm(IsoFromKey(dateKey));
  SaveEvents();
  RenderEventList();
  ShowSnackbar("Event deleted");
}

/// SkipOccurrence(id, startIso) : leaves one date out of a recurring series
function SkipOccurrence(id, startIso) {
  const ev = events.find((e) => e.id === id);
  if (!ev) return;
  ev.skip = [...new Set([...(ev.skip || []), startIso])];
  SaveEvents();
  RenderEventList();
  ShowSnackbar("Skipped \u201c" + ev.title + "\u201d on " + ShortDate(startIso));
}

function SubmitEvent(e) {
  e.preventDefault();
  const title = el("eventTitle").value.trim();
  let start = el("eventStart").value;
  let end = el("eventEnd").value || start;
  if (!title || !start) return;
  if (end < start) [start, end] = [end, start];
  const color = SelectedColor();
  const hidden = el("eventHidden").checked;

  const freq = el("eventRepeat").value;
  let repeat;
  if (REPEAT_FREQS.includes(freq)) {
    repeat = { freq };
    const until = el("eventUntil").value;
    if (until && until >= start) repeat.until = until;
    if (el("eventWeekendShift").checked) repeat.weekendShift = true;
  }

  if (editingEventId) {
    const ev = events.find((x) => x.id === editingEventId);
    if (ev) {
      Object.assign(ev, { title, start, end, color });
      if (hidden) ev.hidden = true;
      else delete ev.hidden;
      if (repeat) ev.repeat = repeat;
      else {
        delete ev.repeat;
        delete ev.skip;
      }
    }
    ShowSnackbar("Event updated");
  } else {
    const ev = { id: crypto.randomUUID(), title, start, end, color };
    if (repeat) ev.repeat = repeat;
    if (hidden) ev.hidden = true;
    events.push(ev);
    ShowSnackbar(repeat ? "Recurring event added" : "Event added");
  }
  SaveEvents();
  ResetEventForm(IsoFromKey(dateKey));
  RenderEventList();
  Clicker();
}

function IconButton(symbol, title, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.title = title;
  b.textContent = symbol;
  b.addEventListener("click", onClick);
  return b;
}

/// RenderEventList() : occurrences covering the open day, with edit/skip/delete
function RenderEventList() {
  const list = el("eventList");
  list.innerHTML = "";
  if (!dateKey) return;
  const todays = EventsOn(IsoFromKey(dateKey));
  if (!todays.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No events on this day.";
    list.appendChild(li);
    return;
  }
  for (const occ of todays) {
    const { ev } = occ;
    const li = document.createElement("li");
    if (ev.hidden) li.classList.add("isHidden");
    const dot = document.createElement("span");
    dot.className = "eventDot";
    dot.style.setProperty("--c", ev.color);

    const info = document.createElement("div");
    info.className = "eventInfo";
    const title = document.createElement("span");
    title.className = "eventTitle";
    title.textContent = (ev.repeat ? "\u21bb " : "") + ev.title;
    info.appendChild(title);
    if (ev.repeat) {
      const rep = document.createElement("span");
      rep.className = "eventRepeat";
      rep.textContent = RepeatText(ev);
      info.appendChild(rep);
    }

    const range = document.createElement("span");
    range.className = "eventRange";
    range.textContent = RangeText(occ);

    li.append(dot, info, range, IconButton("\u270e", ev.repeat ? "Edit series" : "Edit", () => EditEvent(ev.id)));
    if (ev.repeat) li.append(IconButton("\u2298", "Skip this date only", () => SkipOccurrence(ev.id, occ.start)));
    li.append(IconButton("\u2715", ev.repeat ? "Delete series" : "Delete", () => DeleteEvent(ev.id)));
    list.appendChild(li);
  }
}

/// PrepareEvents(range) : called when a day opens; a range opens the form pre-filled
function PrepareEvents(range) {
  if (range) ResetEventForm(range.start, range.end, true);
  else ResetEventForm(IsoFromKey(dateKey));
  RenderEventList();
}

/// ---------------------------------------------------------------------------
/// Drag across days to create an event
/// ---------------------------------------------------------------------------
function ClearSelection() {
  document.querySelectorAll("td.selecting").forEach((c) => c.classList.remove("selecting"));
}

function MarkSelection(aKey, bKey) {
  ClearSelection();
  let a = DateFromKey(aKey);
  let b = DateFromKey(bKey);
  if (a > b) [a, b] = [b, a];
  for (const d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) {
    const cell = el(KeyFromDate(d));
    if (cell) cell.classList.add("selecting");
  }
}

function BindEventControls() {
  BuildColorSwatches();
  el("eventForm").addEventListener("submit", SubmitEvent);
  el("eventCancel").addEventListener("click", () => ResetEventForm(IsoFromKey(dateKey)));
  el("eventAddBtn").addEventListener("click", () => {
    ResetEventForm(IsoFromKey(dateKey), null, true);
    el("eventTitle").focus();
  });
  el("eventRepeat").addEventListener("change", UpdateRepeatFields);
  el("eventStart").addEventListener("change", () => {
    if (el("eventEnd").value < el("eventStart").value) el("eventEnd").value = el("eventStart").value;
  });

  calendarBody.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    const cell = e.target.closest("td[id]");
    if (!cell) return;
    dragAnchor = cell.id;
    dragCurrent = cell.id;
  });
  calendarBody.addEventListener("mouseover", (e) => {
    if (!dragAnchor) return;
    const cell = e.target.closest("td[id]");
    if (!cell || cell.id === dragCurrent) return;
    dragCurrent = cell.id;
    MarkSelection(dragAnchor, dragCurrent);
  });
  document.addEventListener("mouseup", () => {
    if (!dragAnchor) return;
    const a = dragAnchor;
    const b = dragCurrent;
    dragAnchor = dragCurrent = null;
    ClearSelection();
    if (!b || a === b) return; // single click: nothing (double-click opens the day)
    let start = IsoFromKey(a);
    let end = IsoFromKey(b);
    if (end < start) [start, end] = [end, start];
    OpenDay(el(KeyFromDate(DateFromIso(start))), { focus: "events", range: { start, end } })
      .then(() => el("eventTitle").focus());
  });

  // Double-clicking a bar opens the day under the pointer with that event ready to edit.
  el("eventLayer").addEventListener("dblclick", (e) => {
    const bar = e.target.closest(".eventBar");
    if (!bar) return;
    const cell = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.matches && n.matches("td[id]"));
    const ev = events.find((x) => x.id === bar.dataset.id);
    const target = cell || (ev && el(KeyFromDate(DateFromIso(ev.start))));
    if (!target) return;
    OpenDay(target, { focus: "events" }).then(() => {
      if (ev) EditEvent(ev.id);
    });
  });

  window.addEventListener("resize", RenderEventBarsSoon);
  // The calendar's width changes when the today panel is shown or hidden.
  new ResizeObserver(RenderEventBarsSoon).observe(el("appContainer"));
}
