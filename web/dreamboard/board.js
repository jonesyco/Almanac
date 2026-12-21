// The board: dreams and quote/text cards on a snap grid. Tiles can be dragged,
// resized, given a photo (drop or paste) and opened.

import { sceneSvg, parseLibRef } from "./scenes.js";
import { newId, normalizeDream, normalizeCard, progress, daysUntil, dateFromKey } from "./schema.js";
import { firstFree, settle, compact, applyTemplate, rows } from "./layout.js";

const DRAG_THRESHOLD = 5;

/// pictureInto(el, ref, store) : fills el with a library scene or a photo
export function pictureInto(el, ref, store) {
  const lib = parseLibRef(ref);
  if (lib || !ref) {
    const { kind, light } = lib || { kind: "peaks", light: "day" };
    el.innerHTML = sceneSvg(kind, light);
    return;
  }
  el.innerHTML = "";
  const img = document.createElement("img");
  img.className = "db-photo";
  img.alt = "";
  el.appendChild(img);
  store.imageUrl(ref).then((url) => {
    if (url) img.src = url;
    else el.innerHTML = sceneSvg("peaks");
  });
}

export function shortDate(key) {
  const d = dateFromKey(key);
  const opts = { month: "short", day: "numeric" };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString(undefined, opts);
}

/// subtitle(dream) : one line under a tile's title
export function subtitle(dream) {
  if (dream.status === "achieved") return "Achieved \u2713";
  const parts = [];
  if (dream.target) {
    const days = daysUntil(dream.target);
    parts.push(shortDate(dream.target) + (days >= 0 ? " \u00b7 " + days + (days === 1 ? " day" : " days") : " \u00b7 past"));
  }
  const ms = dream.milestones;
  if (ms.length) parts.push(ms.filter((m) => m.done).length + " of " + ms.length);
  else if (dream.metric && dream.metric.target) parts.push(Math.round(progress(dream) * 100) + "%");
  return parts.join(" \u00b7 ") || "No target date yet";
}

/// boardItems(data) : what the board shows (released dreams are put away)
function boardItems(data) {
  return [...data.dreams.filter((d) => d.status !== "released"), ...data.cards];
}

/// mountBoard(host, store, options) : draws the board into host and keeps it
/// in step with the store. options.onOpen(dreamId) opens a dream.
export function mountBoard(host, store, options = {}) {
  const board = document.createElement("div");
  board.className = "db-board";
  board.tabIndex = -1;
  host.appendChild(board);

  let drag = null; // { item, el, mode: "move"|"resize", startX, startY, moved, ghost, target }

  function columns() {
    return store.data.layout.columns;
  }

  function render() {
    if (drag && drag.moved) return; // redraw after the drag ends
    const items = boardItems(store.data);
    board.style.setProperty("--db-cols", columns());
    board.innerHTML = "";
    for (const item of items) board.appendChild(item.kind ? cardEl(item) : dreamEl(item));
    // The "add" tile goes in the first free spot.
    const spot = firstFree(items.map((i) => i.tile), 2, 1, columns());
    const add = document.createElement("button");
    add.type = "button";
    add.className = "db-tile db-add";
    add.innerHTML = "<b>\uff0b Add a dream</b><span>or drop a photo, or paste one</span>";
    placeEl(add, spot);
    add.addEventListener("click", () => addDream());
    board.appendChild(add);
    board.style.setProperty("--db-rows", Math.max(rows(items), spot.y + 1));
    sizeRows();
  }

  function placeEl(el, t) {
    el.style.gridColumn = t.x + 1 + " / span " + t.w;
    el.style.gridRow = t.y + 1 + " / span " + t.h;
  }

  function dreamEl(dream) {
    const el = document.createElement("div");
    el.className = "db-tile db-dream";
    el.dataset.id = dream.id;
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", dream.title);
    el.classList.toggle("db-achieved", dream.status === "achieved");
    placeEl(el, dream.tile);

    const pic = document.createElement("div");
    pic.className = "db-pic";
    pictureInto(pic, dream.image, store);

    const cap = document.createElement("div");
    cap.className = "db-cap";
    const title = document.createElement("span");
    title.textContent = dream.title;
    const sub = document.createElement("small");
    sub.textContent = subtitle(dream);
    cap.append(title, sub);

    el.append(pic, cap, resizeHandle());
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open(dream.id);
      }
    });
    return el;
  }

  function cardEl(card) {
    const el = document.createElement("div");
    el.className = "db-tile db-card db-" + card.kind;
    el.dataset.id = card.id;
    placeEl(el, card.tile);

    const text = document.createElement("div");
    text.className = "db-cardText";
    text.textContent = card.text || (card.kind === "quote" ? "Double-click to write a quote" : "Double-click to write");
    text.classList.toggle("db-placeholder", !card.text);
    el.addEventListener("dblclick", () => editCard(card, text));

    const del = document.createElement("button");
    del.type = "button";
    del.className = "db-del";
    del.title = "Remove";
    del.textContent = "\u00d7";
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      store.update((data) => {
        data.cards = data.cards.filter((c) => c.id !== card.id);
        compact(boardItems(data));
      });
    });
    el.append(text, del, resizeHandle());
    return el;
  }

  function resizeHandle() {
    const h = document.createElement("span");
    h.className = "db-resize";
    h.title = "Drag to resize";
    return h;
  }

  function editCard(card, textEl) {
    textEl.contentEditable = "plaintext-only";
    textEl.classList.remove("db-placeholder");
    if (!card.text) textEl.textContent = "";
    textEl.focus();
    const finish = () => {
      textEl.contentEditable = "false";
      const value = textEl.innerText.trim();
      store.update((data) => {
        const c = data.cards.find((x) => x.id === card.id);
        if (c) c.text = value;
      });
    };
    textEl.addEventListener("blur", finish, { once: true });
    textEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        textEl.blur();
      }
    });
  }

  function open(id) {
    if (options.onOpen) options.onOpen(id);
  }

  // ---- adding -------------------------------------------------------------
  function addDream(input = {}, at) {
    const { noOpen, ...fields } = input;
    const id = newId("d");
    store.update((data) => {
      const items = boardItems(data);
      const tile = at ? { ...at, w: 2, h: 2 } : firstFree(items.map((i) => i.tile), 2, 2, columns());
      data.dreams.push(normalizeDream({ id, title: "New dream", area: "adventure", ...fields, tile }, columns()));
      settle(boardItems(data), id);
    });
    if (!noOpen) open(id);
    return id;
  }

  function addCard(kind, text = "") {
    const id = newId("c");
    store.update((data) => {
      const tile = firstFree(boardItems(data).map((i) => i.tile), 2, 1, columns());
      data.cards.push(normalizeCard({ id, kind, text, tile }, columns()));
    });
    return id;
  }

  async function addPhoto(file, onDreamId, at) {
    let ref;
    try {
      ref = await store.addImage(file);
    } catch (err) {
      if (options.onError) options.onError(err.message);
      return;
    }
    if (onDreamId) {
      store.update((data) => {
        const d = data.dreams.find((x) => x.id === onDreamId);
        if (d) d.image = ref;
      });
    } else {
      addDream({ image: ref }, at);
    }
  }

  // ---- grid geometry ------------------------------------------------------
  function cellAt(clientX, clientY) {
    const r = board.getBoundingClientRect();
    const cs = getComputedStyle(board);
    const gap = parseFloat(cs.columnGap) || 0;
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padT = parseFloat(cs.paddingTop) || 0;
    const cols = columns();
    const colW = (board.clientWidth - padL - (parseFloat(cs.paddingRight) || 0) - gap * (cols - 1)) / cols;
    const rowH = parseFloat(cs.gridAutoRows) || colW * 0.6;
    const x = Math.floor((clientX - r.left - padL + gap / 2) / (colW + gap));
    const y = Math.floor((clientY - r.top - padT + board.scrollTop + gap / 2) / (rowH + gap));
    return { x: Math.max(0, Math.min(cols - 1, x)), y: Math.max(0, y) };
  }

  // ---- dragging and resizing ---------------------------------------------
  function findItem(id) {
    return boardItems(store.data).find((i) => i.id === id);
  }

  board.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const el = e.target.closest(".db-tile[data-id]");
    if (!el || e.target.closest(".db-del") || e.target.isContentEditable) return;
    const item = findItem(el.dataset.id);
    if (!item) return;
    const mode = e.target.closest(".db-resize") ? "resize" : "move";
    const startCell = cellAt(e.clientX, e.clientY);
    drag = { item, el, mode, startX: e.clientX, startY: e.clientY, moved: false, ghost: null,
      target: { ...item.tile }, grabDx: startCell.x - item.tile.x, grabDy: startCell.y - item.tile.y };
    el.setPointerCapture(e.pointerId);
  });

  board.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.el.classList.add("db-dragging");
      drag.ghost = document.createElement("div");
      drag.ghost.className = "db-ghost";
      board.appendChild(drag.ghost);
    }
    const cell = cellAt(e.clientX, e.clientY);
    const t = drag.item.tile;
    const cols = columns();
    if (drag.mode === "move") {
      drag.el.style.transform = "translate(" + dx + "px," + dy + "px)";
      const x = Math.max(0, Math.min(cols - t.w, cell.x - drag.grabDx));
      drag.target = { ...t, x, y: Math.max(0, cell.y - drag.grabDy) };
    } else {
      const w = Math.max(1, Math.min(cols - t.x, cell.x - t.x + 1));
      const h = Math.max(1, Math.min(6, cell.y - t.y + 1));
      drag.target = { ...t, w, h };
      placeEl(drag.el, drag.target);
    }
    placeEl(drag.ghost, drag.target);
  });

  function endDrag(e, cancelled) {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) {
      if (!cancelled && d.mode === "move" && !d.item.kind) open(d.item.id);
      return;
    }
    if (cancelled) return render();
    store.update((data) => {
      const items = boardItems(data);
      const item = items.find((i) => i.id === d.item.id);
      if (!item) return;
      item.tile = { ...d.target };
      settle(items, item.id);
    });
  }
  board.addEventListener("pointerup", (e) => endDrag(e, false));
  board.addEventListener("pointercancel", (e) => endDrag(e, true));

  // ---- photos: drop and paste --------------------------------------------
  const imageFile = (list) => [...(list || [])].find((f) => f.type && f.type.startsWith("image/"));

  board.addEventListener("dragover", (e) => {
    if (![...e.dataTransfer.types].includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    board.classList.add("db-dropping");
  });
  board.addEventListener("dragleave", (e) => {
    if (e.target === board) board.classList.remove("db-dropping");
  });
  board.addEventListener("drop", (e) => {
    board.classList.remove("db-dropping");
    const file = imageFile(e.dataTransfer.files);
    if (!file) return;
    e.preventDefault();
    const onTile = e.target.closest(".db-dream[data-id]");
    const cell = cellAt(e.clientX, e.clientY);
    addPhoto(file, onTile && onTile.dataset.id, onTile ? null : cell);
  });

  function onPaste(e) {
    if (!board.isConnected || board.offsetParent === null) return; // board hidden
    const t = e.target;
    if (t && t.closest && t.closest("input, textarea, select, [contenteditable=true], [contenteditable=plaintext-only], .ql-editor")) return;
    const file = imageFile(e.clipboardData && e.clipboardData.files);
    if (file) {
      e.preventDefault();
      addPhoto(file);
      return;
    }
    const text = e.clipboardData && e.clipboardData.getData("text/plain").trim();
    if (text) {
      e.preventDefault();
      addCard("text", text.slice(0, 1000));
    }
  }
  document.addEventListener("paste", onPaste);

  // Row height follows column width (tiles keep a photo-like shape), but a
  // wide wallpaper still shows about four rows without scrolling.
  function sizeRows() {
    const cols = columns();
    const gap = parseFloat(getComputedStyle(board).columnGap) || 0;
    const colW = (board.clientWidth - 28 - gap * (cols - 1)) / cols;
    if (colW <= 0) return;
    const rowH = Math.max(60, Math.min(colW * 0.62, window.innerHeight / 4.6));
    board.style.gridAutoRows = Math.round(rowH) + "px";
  }
  const resizeObserver = new ResizeObserver(sizeRows);
  resizeObserver.observe(board);

  const unsubscribe = store.subscribe(render);
  render();

  return {
    el: board,
    render,
    addDream: (fields) => addDream(fields),
    addCard,
    applyTemplate(name) {
      store.update((data) => applyTemplate(boardItems(data), name, data.layout.columns));
    },
    destroy() {
      unsubscribe();
      resizeObserver.disconnect();
      document.removeEventListener("paste", onPaste);
      board.remove();
    },
  };
}
