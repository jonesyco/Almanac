"use strict";

/// ---------------------------------------------------------------------------
/// See-through calendar: draws the Windows desktop picture under the page's own
/// background and fades that background. Text, event bars and panels don't fade.
/// ---------------------------------------------------------------------------
const Backdrop = (() => {
  const layer = document.getElementById("desktopPicture");
  let transparency = 0;   // 0-100
  let picture = null;     // { url, width, height, fit, color, box }
  let stale = true;       // the picture has to be (re)read before it's shown
  let loading = null;

  /// Place() : position the picture the way Windows does. box is the monitor
  /// (all monitors for "span") relative to the page; null means fill the window.
  function Place() {
    if (!picture) return;
    const { url, width, height, fit, color, box } = picture;
    const px = (n) => n / window.devicePixelRatio + "px";
    const actualSize = px(width) + " " + px(height);
    const size = { center: actualSize, tile: actualSize, stretch: "100% 100%", fit: "contain" }[fit] || "cover";
    Object.assign(layer.style, {
      left: box ? box.x + "px" : "0",
      top: box ? box.y + "px" : "0",
      width: box ? box.width + "px" : "100%",
      height: box ? box.height + "px" : "100%",
      backgroundColor: color,
      backgroundImage: 'url("' + url + '")',
      backgroundSize: size,
      backgroundPosition: fit === "tile" ? "0 0" : "center",
      backgroundRepeat: fit === "tile" ? "repeat" : "no-repeat",
    });
  }

  function Render() {
    const on = transparency > 0 && picture !== null;
    layer.hidden = !on;
    document.body.style.setProperty("--solid", (on ? 100 - transparency : 100) + "%");
  }

  async function Read() {
    const found = await window.almanac.desktopPicture();
    let next = null;
    if (found) {
      const { bytes, type, ...placement } = found;
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
        next = { ...placement, url, width: img.naturalWidth, height: img.naturalHeight };
      } catch {
        URL.revokeObjectURL(url);
      }
    }
    if (picture) URL.revokeObjectURL(picture.url);
    picture = next;
    Place();
  }

  async function Load() {
    while (stale) {
      stale = false;
      try {
        await Read();
      } catch (err) {
        console.error("Desktop picture failed to load", err);
      }
    }
    loading = null;
  }

  /// Set(percent) : returns false if there is no picture to show
  async function Set(percent) {
    transparency = percent;
    Render();
    if (!transparency || !window.almanac) return !transparency;
    if (stale && !loading) loading = Load();
    if (loading) await loading;
    Render();
    return picture !== null;
  }

  if (window.almanac) {
    window.almanac.onDesktopPictureChange(() => {
      stale = true;
      Set(transparency);
    });
  }
  window.addEventListener("resize", Place); // also fires when the scaling changes

  return { Set };
})();
