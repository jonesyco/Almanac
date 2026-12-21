// The dream panel: a dialog for one dream's why, next step, milestones,
// progress measure, affirmation and picture.

import { LIBRARY, LIGHT_NAMES, sceneSvg, parseLibRef, libRef, suggestScene } from "./scenes.js";
import { AREAS, STATUSES, METRIC_KINDS, isoFromKey, keyFromIso, newId } from "./schema.js";
import { pictureInto, subtitle } from "./board.js";
import { compact } from "./layout.js";

const AREA_LABEL = {
  adventure: "Adventure", travel: "Travel", wonder: "Wonder", health: "Health", home: "Home",
  work: "Work", learning: "Learning", craft: "Craft", money: "Money", other: "Other",
};
const STATUS_LABEL = { active: "Active", achieved: "Achieved", released: "Let go (hidden from the board)" };
const METRIC_LABEL = { "": "None", money: "Money", count: "Count", percent: "Percent" };

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.filter((c) => c != null));
  return el;
}

function field(label, control, hint) {
  return h("label", { class: "db-field" }, h("span", { class: "db-label" }, label), control, hint ? h("small", { class: "db-hint" }, hint) : null);
}

function select(options, value, labels, onchange) {
  const s = h("select", { onchange });
  for (const o of options) s.append(h("option", { value: o, selected: o === value }, labels[o] || o));
  return s;
}

/// openDreamPanel(store, id, options) : shows the dialog; returns { close }.
/// options.host (default document.body), options.onClose, options.onError.
export function openDreamPanel(store, id, options = {}) {
  const host = options.host || document.body;
  const overlay = h("div", { class: "db-overlay" });
  const dialog = h("div", { class: "db-dialog", role: "dialog", "aria-modal": "true", "aria-label": "Dream" });
  overlay.append(dialog);
  host.append(overlay);

  const edit = (fn) => store.update((data) => {
    const d = data.dreams.find((x) => x.id === id);
    if (d) fn(d, data);
  });

  function close() {
    unsubscribe();
    document.removeEventListener("keydown", onKey, true);
    overlay.remove();
    if (options.onClose) options.onClose();
  }
  function onKey(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      close();
    }
  }
  document.addEventListener("keydown", onKey, true);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });

  let pickerOpen = false;

  function render() {
    const dream = store.dream(id);
    if (!dream) return close();
    dialog.innerHTML = "";

    // ---- picture ----
    const pic = h("div", { class: "db-panelPic" });
    pictureInto(pic, dream.image, store);
    const changePic = h("button", { type: "button", class: "db-btn db-onPic", onclick: () => { pickerOpen = !pickerOpen; render(); } },
      pickerOpen ? "Hide pictures" : "Change picture");
    pic.append(changePic);

    // ---- text fields ----
    const title = h("input", { type: "text", class: "db-title", value: dream.title, maxLength: 200, placeholder: "What's the dream?",
      oninput: (e) => edit((d) => { d.title = e.target.value; }) });
    const area = select(AREAS, dream.area, AREA_LABEL, (e) => edit((d) => {
      // A dream still showing its suggested scene follows the new area.
      if (d.image === suggestScene(d.area)) d.image = suggestScene(e.target.value);
      d.area = e.target.value;
      render();
    }));
    const target = h("input", { type: "date", value: isoFromKey(dream.target),
      onchange: (e) => edit((d) => { d.target = keyFromIso(e.target.value); }) });
    const status = select(STATUSES, dream.status, STATUS_LABEL, (e) => edit((d, data) => {
      d.status = e.target.value;
      compact([...data.dreams.filter((x) => x.status !== "released"), ...data.cards]);
    }));
    const why = h("textarea", { rows: 2, placeholder: "Why does this matter to you?", value: dream.why,
      oninput: (e) => edit((d) => { d.why = e.target.value; }) });
    const next = h("input", { type: "text", value: dream.nextStep, maxLength: 300, placeholder: "The one next thing to do",
      oninput: (e) => edit((d) => { d.nextStep = e.target.value; }) });
    const affirmation = h("input", { type: "text", value: dream.affirmation, maxLength: 300, placeholder: "e.g. I am strong on long climbs.",
      oninput: (e) => edit((d) => { d.affirmation = e.target.value; }) });

    const body = h("div", { class: "db-panelBody" },
      title,
      h("div", { class: "db-sub" }, subtitle(dream)),
      h("div", { class: "db-row" }, field("Area", area), field("Target date", target), field("Status", status)),
      field("Why", why),
      h("div", { class: "db-next" }, field("Next step", next, "Shows in Almanac's today panel")),
      milestonesEl(dream),
      metricEl(dream),
      field("Affirmation", affirmation),
      proofEl(dream),
      h("div", { class: "db-panelFoot" },
        h("button", { type: "button", class: "db-btn db-danger", onclick: () => {
          if (!confirm("Delete \u201c" + dream.title + "\u201d? This can't be undone.")) return;
          store.update((data) => {
            data.dreams = data.dreams.filter((d) => d.id !== id);
            compact([...data.dreams, ...data.cards]);
          });
          close();
        } }, "Delete dream"),
        h("button", { type: "button", class: "db-btn db-primary", onclick: close }, "Done")));

    dialog.append(h("div", { class: "db-panelSide" }, pic, pickerOpen ? pickerEl(dream) : null), body);
  }

  function milestonesEl(dream) {
    const done = dream.milestones.filter((m) => m.done).length;
    const list = h("ul", { class: "db-milestones" });
    dream.milestones.forEach((m) => {
      list.append(h("li", { class: m.done ? "db-done" : "" },
        h("input", { type: "checkbox", checked: m.done, "aria-label": "Done", onchange: (e) => edit((d) => {
          const x = d.milestones.find((y) => y.id === m.id);
          if (x) x.done = e.target.checked;
          render();
        }) }),
        h("input", { type: "text", value: m.title, class: "db-msTitle", oninput: (e) => edit((d) => {
          const x = d.milestones.find((y) => y.id === m.id);
          if (x) x.title = e.target.value;
        }) }),
        h("input", { type: "date", value: isoFromKey(m.date), onchange: (e) => edit((d) => {
          const x = d.milestones.find((y) => y.id === m.id);
          if (x) x.date = keyFromIso(e.target.value);
        }) }),
        h("button", { type: "button", class: "db-x", title: "Remove milestone", onclick: () => edit((d) => {
          d.milestones = d.milestones.filter((y) => y.id !== m.id);
          render();
        }) }, "\u00d7")));
    });
    const input = h("input", { type: "text", placeholder: "Add a milestone\u2026" });
    const date = h("input", { type: "date" });
    const form = h("form", { class: "db-addMs", autocomplete: "off", onsubmit: (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      edit((d) => {
        d.milestones.push({ id: newId("m"), title: text, date: keyFromIso(date.value), done: false });
        d.milestones.sort((a, b) => (a.date && b.date ? isoFromKey(a.date).localeCompare(isoFromKey(b.date)) : 0));
      });
      render();
      dialog.querySelector(".db-addMs input").focus();
    } }, input, date, h("button", { type: "submit", class: "db-btn" }, "Add"));
    return h("section", { class: "db-section" },
      h("div", { class: "db-label" }, "Milestones" + (dream.milestones.length ? " \u00b7 " + done + " of " + dream.milestones.length : "")),
      list, form);
  }

  function metricEl(dream) {
    const m = dream.metric;
    const kind = select(["", ...METRIC_KINDS], m ? m.kind : "", METRIC_LABEL, (e) => edit((d) => {
      d.metric = e.target.value ? { kind: e.target.value, target: d.metric ? d.metric.target : 0, current: d.metric ? d.metric.current : 0 } : null;
      render();
    }));
    const row = h("div", { class: "db-row" }, field("Measure progress by", kind));
    if (m) {
      const num = (key) => h("input", { type: "number", min: 0, step: "any", value: m[key], onchange: (e) => edit((d) => {
        d.metric[key] = Math.max(0, Number(e.target.value) || 0);
        render();
      }) });
      row.append(field("So far", num("current")), field("Goal", num("target")));
    }
    const section = h("section", { class: "db-section" }, row);
    if (m && m.target > 0) {
      const p = Math.min(1, m.current / m.target);
      section.append(h("div", { class: "db-meter", title: Math.round(p * 100) + "%" }, h("i", { style: "width:" + (p * 100).toFixed(1) + "%" })));
    }
    if (dream.milestones.length && m) section.append(h("small", { class: "db-hint" }, "The board's progress comes from milestones while the dream has any."));
    return section;
  }

  function proofEl(dream) {
    if (!dream.proof.length) return null;
    const list = h("ul", { class: "db-proof" });
    for (const p of dream.proof.slice(-8).reverse()) {
      list.append(h("li", {}, "\u2713 " + (p.text || p.kind) + (p.date ? " \u00b7 " + p.date : "")));
    }
    return h("section", { class: "db-section" }, h("div", { class: "db-label" }, "Proof \u00b7 " + dream.proof.length), list);
  }

  function pickerEl(dream) {
    const current = parseLibRef(dream.image);
    const light = current ? current.light : "day";
    const lights = h("div", { class: "db-lights" }, ...LIGHT_NAMES.map((l) =>
      h("button", { type: "button", class: "db-chip" + (l === light ? " db-on" : ""), onclick: () => edit((d) => {
        d.image = libRef(current ? current.kind : "peaks", l);
        render();
      }) }, l[0].toUpperCase() + l.slice(1))));
    const grid = h("div", { class: "db-library" });
    for (const [kind, name, area] of LIBRARY) {
      const btn = h("button", { type: "button", class: "db-libItem" + (current && current.kind === kind ? " db-on" : ""), title: name + " \u00b7 " + area,
        onclick: () => edit((d) => { d.image = libRef(kind, light); render(); }) });
      btn.innerHTML = sceneSvg(kind, light);
      btn.append(h("span", {}, name));
      grid.append(btn);
    }
    const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", hidden: true, onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const ref = await store.addImage(f);
        edit((d) => { d.image = ref; });
        render();
      } catch (err) {
        if (options.onError) options.onError(err.message);
      }
    } });
    return h("div", { class: "db-picker" },
      h("div", { class: "db-label" }, "Light"), lights,
      h("div", { class: "db-label" }, "Library"), grid,
      file, h("button", { type: "button", class: "db-btn", onclick: () => file.click() }, "Use my own photo\u2026"));
  }

  // Re-draw only for changes made elsewhere; typing here must keep its focus.
  const unsubscribe = store.subscribe((_s, reason) => { if (reason !== "local") render(); });
  render();
  const titleInput = dialog.querySelector(".db-title");
  if (titleInput) {
    titleInput.focus();
    if (titleInput.value === "New dream") titleInput.select();
  }
  return { close, el: overlay };
}
