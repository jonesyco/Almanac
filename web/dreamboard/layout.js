// Snap-grid layout: each item has tile {x, y, w, h} in grid cells.
// Pure functions, so they can be tested without a page.

export function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/// firstFree(tiles, w, h, columns) : top-most, then left-most spot with room
export function firstFree(tiles, w, h, columns) {
  w = Math.min(w, columns);
  for (let y = 0; y < 1000; y++) {
    for (let x = 0; x + w <= columns; x++) {
      const spot = { x, y, w, h };
      if (!tiles.some((t) => overlaps(spot, t))) return spot;
    }
  }
  return { x: 0, y: 1000, w, h };
}

/// settle(items, fixedId) : pushes any tile that overlaps another straight
/// down until nothing overlaps. The fixed item (the one just moved) stays put.
/// Then closes vertical gaps. Changes tiles in place.
export function settle(items, fixedId) {
  const order = items.slice().sort((a, b) =>
    (a.id === fixedId ? -1 : b.id === fixedId ? 1 : 0) || a.tile.y - b.tile.y || a.tile.x - b.tile.x);
  const placed = [];
  for (const item of order) {
    const t = item.tile;
    if (item.id !== fixedId) {
      while (placed.some((p) => overlaps(p, t))) t.y++;
    }
    placed.push(t);
  }
  compact(items, fixedId);
  return items;
}

/// compact(items, fixedId) : moves tiles up while there is room
export function compact(items, fixedId) {
  const order = items.slice().sort((a, b) => a.tile.y - b.tile.y || a.tile.x - b.tile.x);
  for (const item of order) {
    if (item.id === fixedId) continue;
    const t = item.tile;
    while (t.y > 0) {
      const up = { ...t, y: t.y - 1 };
      if (items.some((o) => o !== item && overlaps(up, o.tile))) break;
      t.y--;
    }
  }
  return items;
}

/// Templates rearrange every tile at once.
export const TEMPLATES = {
  mosaic: { name: "Mosaic", sizes: [[2, 2], [2, 2], [2, 1], [1, 1], [1, 1], [2, 1], [2, 1]] },
  even: { name: "Even grid", sizes: [[2, 1]] },
  focus: { name: "One big dream", sizes: [[3, 2], [1, 1]] },
};

/// applyTemplate(items, name, columns) : resizes (cycling the template's sizes;
/// the last size repeats) and re-packs every tile, keeping the current order.
export function applyTemplate(items, name, columns) {
  const tpl = TEMPLATES[name];
  if (!tpl) return items;
  const order = items.slice().sort((a, b) => a.tile.y - b.tile.y || a.tile.x - b.tile.x);
  const placed = [];
  order.forEach((item, i) => {
    const [w, h] = tpl.sizes[Math.min(i, tpl.sizes.length - 1)];
    item.tile = firstFree(placed, Math.min(w, columns), h, columns);
    placed.push(item.tile);
  });
  return items;
}

/// rows(items) : how many grid rows the board needs
export function rows(items) {
  return items.reduce((n, i) => Math.max(n, i.tile.y + i.tile.h), 0);
}
