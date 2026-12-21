// Data access for the page. In Morrow and Almanac, window.dreams (from the
// preload script) reaches dreams.json through the main process. In a plain
// browser (for trying the module out) it falls back to localStorage.

import { normalize, emptyData } from "./schema.js";

const LOCAL_KEY = "morrow-dreams";

function localBackend() {
  return {
    async load() {
      try {
        return JSON.parse(localStorage.getItem(LOCAL_KEY));
      } catch {
        return null;
      }
    },
    async save(data) {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
    },
    async image() {
      return null;
    },
    // Without a main process, photos are kept inline as data: URLs.
    async addImage(bytes, ext) {
      const blob = new Blob([bytes], { type: "image/" + (ext === "jpg" ? "jpeg" : ext) });
      return await new Promise((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.readAsDataURL(blob);
      });
    },
    onChange() {},
  };
}

/// createStore() : { ready, data, exists, update, subscribe, imageUrl, addImage }
export function createStore(backend = window.dreams || localBackend()) {
  const listeners = new Set();
  const images = new Map(); // ref -> Promise<url|null>
  let saveTimer = 0;
  let pending = false;

  const store = {
    data: emptyData(),
    exists: false, // false until dreams.json exists (Almanac shows "Get Morrow")

    ready: null,

    /// update(fn) : change store.data in fn, then redraw and save
    update(fn) {
      fn(store.data);
      store.exists = true;
      emit("local");
      clearTimeout(saveTimer);
      pending = true;
      saveTimer = setTimeout(() => {
        backend.save(store.data)
          .catch((err) => console.error("Could not save dreams:", err))
          .finally(() => { pending = false; });
      }, 150);
    },

    /// subscribe(fn) : fn(store, reason) after every change; returns unsubscribe
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /// imageUrl(ref) : something an <img> can show, for a photo ref
    imageUrl(ref) {
      if (/^data:image\//.test(ref)) return Promise.resolve(ref);
      if (!images.has(ref)) images.set(ref, backend.image(ref).catch(() => null));
      return images.get(ref);
    },

    /// addImage(file) : saves a dropped or pasted image file; returns its ref
    async addImage(file) {
      const ext = (file.type.split("/")[1] || "").replace("jpeg", "jpg");
      if (!["png", "jpg", "webp", "gif"].includes(ext)) throw new Error("Only PNG, JPEG, WebP or GIF images can be used");
      const bytes = new Uint8Array(await file.arrayBuffer());
      return backend.addImage(bytes, ext);
    },

    dream(id) {
      return store.data.dreams.find((d) => d.id === id) || null;
    },
  };

  function emit(reason) {
    for (const fn of listeners) {
      try {
        fn(store, reason);
      } catch (err) {
        console.error(err);
      }
    }
  }

  store.ready = backend.load().then((raw) => {
    store.exists = raw != null;
    store.data = normalize(raw);
    emit("load");
    return store;
  });

  // The other app (or the user, by hand) changed dreams.json.
  // If our own save is still pending, it wins: it is written right after and
  // the other app picks it up the same way.
  backend.onChange((raw) => {
    if (pending) return;
    store.exists = raw != null;
    store.data = normalize(raw);
    emit("external");
  });

  return store;
}
