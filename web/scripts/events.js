"use strict";

/// ---------------------------------------------------------------------------
/// Multi-day events
///
/// Stored as one array under the "events" key:
///   { id, title, start: "YYYY-MM-DD", end: "YYYY-MM-DD", color }
/// Each month is a row on the main screen, so an event is drawn as one bar per
/// month it touches, stacked into lanes when events overlap.
/// Loaded after app.js's helpers are defined; used by app.js at runtime.
/// ---------------------------------------------------------------------------
const EVENT_COLORS = ["#e4572e", "#f3a712", "#29a36a", "#2e86de", "#8e44ad", "#d6336c", "#16a2b8", "#5d6d7e"];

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
function ShortDate(iso) {
  return DateFromIso(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function RangeText(ev) {
  if (ev.start === ev.end) return ShortDate(ev.start);
  const sameYear = ev.start.slice(0, 4) === ev.end.slice(0, 4);
  const end = sameYear ? ShortDate(ev.end) : DateFromIso(ev.end).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return ShortDate(ev.start) + " \u2013 " + end;
}

function EventsOn(iso) {
  return events.filter((ev) => ev.start <= iso && iso <= ev.end).sort(CompareEvents);
}

function CompareEvents(a, b) {
  return a.start.localeCompare(b.start) || b.end.localeCompare(a.end) || a.title.localeCompare(b.title);
}

/// ---------------------------------------------------------------------------
/// Storage
/// ---------------------------------------------------------------------------
async function LoadEvents() {
  const value = await LoadContent("events");
  events = Array.isArray(value) ? value : [];
  RenderEventBars();
}

function SaveEvents() {
  RenderEventBars();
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
  const sorted = [...events].sort(CompareEvents);

  for (let month = 0; month < 12; month++) {
    const monthStart = IsoFromDate(new Date(displayYear, month, 1));
    const monthEnd = IsoFromDate(new Date(displayYear, month + 1, 0));

    // Segments of events that fall in this month, assigned to lanes.
    const lanes = []; // lanes[i] = last end ISO placed in that lane
    const segments = [];
    for (const ev of sorted) {
      if (ev.end < monthStart || ev.start > monthEnd) continue;
      const segStart = ev.start < monthStart ? monthStart : ev.start;
      const segEnd = ev.end > monthEnd ? monthEnd : ev.end;
      let lane = lanes.findIndex((lastEnd) => lastEnd < segStart);
      if (lane === -1) {
        lane = lanes.length;
        lanes.push(segEnd);
      } else {
        lanes[lane] = segEnd;
      }
      segments.push({ ev, segStart, segEnd, lane });
    }
    if (!segments.length) continue;

    const firstCell = el(KeyFromDate(DateFromIso(monthStart)));
    if (!firstCell) continue;
    const cellRect = firstCell.getBoundingClientRect();
    const numberHeight = firstCell.querySelector("span").getBoundingClientRect().height + 6;
    const gap = 2;
    const barHeight = Math.max(14, Math.min(24, Math.round(cellRect.height * 0.2)));
    const maxLanes = Math.max(1, Math.floor((cellRect.height - numberHeight) / (barHeight + gap)));
    const hidden = new Map(); // iso -> count of events not drawn

    for (const seg of segments) {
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
      if (seg.segStart === seg.ev.start) bar.classList.add("startsHere");
      if (seg.segEnd === seg.ev.end) bar.classList.add("endsHere");
      bar.style.background = seg.ev.color;
      bar.style.left = a.left - origin.left + 3 + "px";
      bar.style.width = b.right - a.left - 6 + "px";
      bar.style.height = barHeight + "px";
      bar.style.top = a.bottom - origin.top - (seg.lane + 1) * (barHeight + gap) - 2 + "px";
      bar.textContent = seg.ev.title;
      bar.title = seg.ev.title + " (" + RangeText(seg.ev) + ")";
      bar.dataset.id = seg.ev.id;
      layer.appendChild(bar);
    }

    for (const [iso, count] of hidden) {
      const cell = el(KeyFromDate(DateFromIso(iso)));
      if (!cell) continue;
      const r = cell.getBoundingClientRect();
      const more = document.createElement("div");
      more.className = "eventMore";
      more.textContent = "+" + count;
      more.title = EventsOn(iso).map((ev) => ev.title).join("\n");
      more.style.right = origin.right - r.right + 4 + "px";
      more.style.top = r.top - origin.top + 4 + "px";
      layer.appendChild(more);
    }
  }
}

/// ---------------------------------------------------------------------------
/// Events tab in the day view
/// ---------------------------------------------------------------------------
function BuildColorSwatches() {
  const box = el("eventColors");
  EVENT_COLORS.forEach((color, i) => {
    const label = document.createElement("label");
    label.style.background = color;
    label.title = color;
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "eventColor";
    input.value = color;
    if (i === 0) input.checked = true;
    label.appendChild(input);
    box.appendChild(label);
  });
}

function SelectedColor() {
  const checked = document.querySelector('input[name="eventColor"]:checked');
  return checked ? checked.value : EVENT_COLORS[0];
}

function SetColor(color) {
  document.querySelectorAll('input[name="eventColor"]').forEach((r) => {
    r.checked = r.value === color;
  });
}

/// ResetEventForm(start, end) : empty "new event" form for the given range
function ResetEventForm(startIso, endIso) {
  editingEventId = null;
  el("eventTitle").value = "";
  el("eventStart").value = startIso;
  el("eventEnd").value = endIso || startIso;
  el("eventFormHeading").textContent = "New event";
  el("eventSubmit").textContent = "Add event";
  el("eventCancel").hidden = true;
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
  SetColor(ev.color);
  el("eventFormHeading").textContent = "Edit event";
  el("eventSubmit").textContent = "Save changes";
  el("eventCancel").hidden = false;
  el("eventTitle").focus();
}

function DeleteEvent(id) {
  const ev = events.find((e) => e.id === id);
  if (!ev || !confirm("Delete \u201c" + ev.title + "\u201d (" + RangeText(ev) + ")?")) return;
  events = events.filter((e) => e.id !== id);
  if (editingEventId === id) ResetEventForm(IsoFromKey(dateKey));
  SaveEvents();
  RenderEventList();
  RenderSummaryEvents();
  ShowSnackbar("Event deleted");
}

function SubmitEvent(e) {
  e.preventDefault();
  const title = el("eventTitle").value.trim();
  let start = el("eventStart").value;
  let end = el("eventEnd").value || start;
  if (!title || !start) return;
  if (end < start) [start, end] = [end, start];
  const color = SelectedColor();

  if (editingEventId) {
    const ev = events.find((x) => x.id === editingEventId);
    if (ev) Object.assign(ev, { title, start, end, color });
    ShowSnackbar("Event updated");
  } else {
    events.push({ id: crypto.randomUUID(), title, start, end, color });
    ShowSnackbar("Event added");
  }
  SaveEvents();
  ResetEventForm(IsoFromKey(dateKey));
  RenderEventList();
  RenderSummaryEvents();
  Clicker();
}

/// RenderEventList() : events covering the open day, with edit/delete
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
  for (const ev of todays) {
    const li = document.createElement("li");
    const dot = document.createElement("span");
    dot.className = "eventDot";
    dot.style.background = ev.color;
    const title = document.createElement("span");
    title.className = "eventTitle";
    title.textContent = ev.title;
    const range = document.createElement("span");
    range.className = "eventRange";
    range.textContent = RangeText(ev);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.title = "Edit";
    edit.textContent = "\u270e";
    edit.addEventListener("click", () => EditEvent(ev.id));
    const del = document.createElement("button");
    del.type = "button";
    del.title = "Delete";
    del.textContent = "\u2715";
    del.addEventListener("click", () => DeleteEvent(ev.id));
    li.append(dot, title, range, edit, del);
    list.appendChild(li);
  }
}

/// RenderSummaryEvents() : events list on the summary tab
function RenderSummaryEvents() {
  const list = el("summaryEvents");
  list.innerHTML = "";
  if (!dateKey) return;
  const todays = EventsOn(IsoFromKey(dateKey));
  if (!todays.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No events";
    list.appendChild(li);
  }
  for (const ev of todays) {
    const li = document.createElement("li");
    const dot = document.createElement("span");
    dot.className = "eventDot";
    dot.style.background = ev.color;
    li.append(dot, document.createTextNode(ev.title + " \u00b7 " + RangeText(ev)));
    list.appendChild(li);
  }
}

/// PrepareEventsTab(range) : called when the day view opens
function PrepareEventsTab(range) {
  el("eventsDate").textContent = LongDate(dateKey);
  if (range) ResetEventForm(range.start, range.end);
  else ResetEventForm(IsoFromKey(dateKey));
  RenderEventList();
  RenderSummaryEvents();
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
  el("eventStart").addEventListener("change", () => {
    if (el("eventEnd").value < el("eventStart").value) el("eventEnd").value = el("eventStart").value;
  });

  calendarBody.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || IsModalOpen()) return;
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
    OpenModal(el(KeyFromDate(DateFromIso(start))), { tab: "events", range: { start, end } });
    el("eventTitle").focus();
  });

  // Double-clicking a bar opens the day under the pointer with that event ready to edit.
  el("eventLayer").addEventListener("dblclick", (e) => {
    const bar = e.target.closest(".eventBar");
    if (!bar) return;
    const cell = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.matches && n.matches("td[id]"));
    const ev = events.find((x) => x.id === bar.dataset.id);
    const target = cell || (ev && el(KeyFromDate(DateFromIso(ev.start))));
    if (!target) return;
    OpenModal(target, { tab: "events" });
    if (ev) EditEvent(ev.id);
  });

  window.addEventListener("resize", RenderEventBarsSoon);
}
