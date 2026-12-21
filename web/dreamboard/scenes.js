// Built-in illustration library: 13 scenes drawn as small SVGs, each in four
// lights. A dream stores a reference such as "lib:peaks/dusk", never pixels.

const PALETTE = {
  peaks:   ["#f9a77a", "#fbd3a4", "#3c4a7a", "#25305a", "#151c3a", "#fff4d6"],
  sea:     ["#7cc6e8", "#cdeefa", "#2b88b5", "#1e6f97", "#0e4d6e", "#fff8e0"],
  home:    ["#f5c6a5", "#fde8d0", "#6d8a5f", "#4f6e46", "#33502f", "#fff2cc"],
  city:    ["#2c2f6b", "#e86f8a", "#1c1f4a", "#141738", "#0c0e26", "#ffd27a"],
  garden:  ["#a6d8c4", "#eef7e9", "#5aa57c", "#3e8862", "#2a6b4a", "#fff6d0"],
  desert:  ["#f2b179", "#fae0b8", "#d98a4e", "#bf6e37", "#8f4c22", "#fff3dc"],
  aurora:  ["#0f2a3f", "#3fd6a8", "#16324a", "#0e2538", "#081a28", "#c9f7e6"],
  forest:  ["#bfe3d0", "#eef6ea", "#3f7a5a", "#2d6046", "#1c4432", "#fff4d0"],
  road:    ["#f7b38a", "#fde3c4", "#8a6a55", "#5b4a42", "#3a302c", "#fff0cf"],
  flight:  ["#6fb7e8", "#d6efff", "#ffffff", "#e2eef8", "#9cc4e0", "#fff7d6"],
  study:   ["#e9dcc7", "#f6efe3", "#7a5537", "#5e3f28", "#3f2a1b", "#ffe9a8"],
  stage:   ["#241a3a", "#4a2a52", "#3a2540", "#2a1b30", "#170f1d", "#ffe28a"],
  savings: ["#cfe7dc", "#f3faf6", "#5aa07e", "#3d8063", "#295c46", "#fff2c4"],
};

/// [scene, display name, life area it suits]
export const LIBRARY = [
  ["peaks", "Mountains", "adventure"],
  ["sea", "Open water", "adventure"],
  ["flight", "Flight", "travel"],
  ["road", "Open road", "travel"],
  ["desert", "Desert", "travel"],
  ["aurora", "Northern lights", "wonder"],
  ["forest", "Forest", "health"],
  ["garden", "Garden", "home"],
  ["home", "Home", "home"],
  ["city", "City", "work"],
  ["study", "Study", "learning"],
  ["stage", "Stage", "craft"],
  ["savings", "Savings jar", "money"],
];

/// [sky top, sky bottom, foreground brightness]; "day" keeps the palette.
const LIGHTS = {
  dawn: ["#f6a6b2", "#fde2c8", 0.92],
  day: null,
  dusk: ["#3b3f7a", "#f08a5d", 0.8],
  night: ["#0b1230", "#2a3566", 0.55],
};
export const LIGHT_NAMES = Object.keys(LIGHTS);

let gradientId = 0;

function foreground(kind, c) {
  switch (kind) {
    case "peaks":
      return `<path d="M0 70 L22 34 L34 50 L52 22 L74 58 L88 40 L100 62 L100 100 L0 100Z" fill="${c[2]}"/><path d="M52 22 L60 36 L54 33 L48 38Z" fill="#fff" opacity=".85"/><path d="M0 82 Q30 66 55 80 T100 76 L100 100 L0 100Z" fill="${c[3]}"/><path d="M0 92 Q40 84 100 90 L100 100 L0 100Z" fill="${c[4]}"/>`;
    case "sea":
      return `<rect y="58" width="100" height="42" fill="${c[2]}"/><path d="M0 66 Q12 63 25 66 T50 66 T75 66 T100 66" stroke="#fff" stroke-opacity=".35" fill="none"/><path d="M0 78 Q12 75 25 78 T50 78 T75 78 T100 78" stroke="#fff" stroke-opacity=".25" fill="none"/><path d="M58 58 L66 44 L67 58Z" fill="#fff"/><path d="M0 100 L0 88 Q30 80 46 100Z" fill="#f3dcae"/>`;
    case "home":
      return `<path d="M0 72 Q50 60 100 70 L100 100 L0 100Z" fill="${c[2]}"/><rect x="36" y="50" width="30" height="24" fill="#f7efe3"/><path d="M32 52 L51 36 L70 52Z" fill="#b5523b"/><rect x="47" y="61" width="8" height="13" fill="#7a4a2e"/><rect x="39" y="55" width="6" height="6" fill="#ffd98a"/><circle cx="82" cy="58" r="10" fill="${c[3]}"/><rect x="81" y="64" width="2" height="12" fill="#5c3b25"/><path d="M0 88 Q50 80 100 90 L100 100 L0 100Z" fill="${c[4]}"/>`;
    case "city": {
      const windows = [...Array(14)].map((_, i) =>
        `<rect x="${8 + ((i * 13) % 84)}" y="${50 + ((i * 17) % 40)}" width="2.4" height="2.4" fill="${c[5]}" opacity=".8"/>`).join("");
      return `<rect x="6" y="46" width="12" height="54" fill="${c[2]}"/><rect x="20" y="30" width="14" height="70" fill="${c[3]}"/><rect x="36" y="52" width="10" height="48" fill="${c[2]}"/><rect x="48" y="22" width="10" height="78" fill="${c[3]}"/><path d="M53 12 L53 22" stroke="${c[3]}" stroke-width="2"/><rect x="60" y="40" width="16" height="60" fill="${c[2]}"/><rect x="78" y="56" width="16" height="44" fill="${c[3]}"/>${windows}<rect y="94" width="100" height="6" fill="${c[4]}"/>`;
    }
    case "garden": {
      const flowers = [14, 30, 46, 62, 78, 92].map((x, i) =>
        `<path d="M${x} 90 L${x} ${74 - (i % 3) * 4}" stroke="${c[4]}" stroke-width="1.6"/><circle cx="${x}" cy="${72 - (i % 3) * 4}" r="4" fill="${["#f472b6", "#facc15", "#fb923c"][i % 3]}"/>`).join("");
      return `<path d="M0 64 Q50 54 100 64 L100 100 L0 100Z" fill="${c[2]}"/>${flowers}<path d="M0 90 Q50 84 100 92 L100 100 L0 100Z" fill="${c[4]}"/>`;
    }
    case "desert":
      return `<path d="M0 74 Q30 58 60 70 T100 66 L100 100 L0 100Z" fill="${c[2]}"/><path d="M0 86 Q40 74 100 84 L100 100 L0 100Z" fill="${c[3]}"/><path d="M24 84 L24 64 M24 72 Q18 72 18 66 M24 70 Q30 70 30 62" stroke="#3f6b3a" stroke-width="3" stroke-linecap="round" fill="none"/>`;
    case "aurora": {
      const stars = [...Array(12)].map((_, i) => `<circle cx="${(i * 37) % 100}" cy="${((i * 23) % 36) + 4}" r=".6" fill="#fff"/>`).join("");
      return `<path d="M-5 40 Q25 10 50 34 T105 22" stroke="${c[1]}" stroke-width="9" stroke-opacity=".35" fill="none"/><path d="M-5 50 Q30 26 55 44 T105 34" stroke="${c[5]}" stroke-width="4" stroke-opacity=".4" fill="none"/>${stars}<path d="M0 78 L14 62 L22 72 L36 56 L52 76 L66 60 L80 74 L100 64 L100 100 L0 100Z" fill="${c[3]}"/><path d="M0 92 Q50 84 100 92 L100 100 L0 100Z" fill="${c[4]}"/>`;
    }
    case "forest": {
      const trees = [8, 24, 40, 56, 72, 88].map((x, i) =>
        `<path d="M${x} ${40 + (i % 2) * 8} L${x + 10} 84 L${x - 10} 84Z" fill="${c[2 + (i % 2)]}"/><rect x="${x - 1.2}" y="84" width="2.4" height="5" fill="#5c3b25"/>`).join("");
      return `${trees}<path d="M0 88 Q50 82 100 88 L100 100 L0 100Z" fill="${c[4]}"/>`;
    }
    case "road":
      return `<path d="M0 66 Q50 56 100 66 L100 100 L0 100Z" fill="#c99b6d"/><path d="M44 60 L56 60 L80 100 L20 100Z" fill="${c[3]}"/><path d="M50 62 L50 66 M50 72 L50 78 M50 84 L50 92" stroke="#fde68a" stroke-width="1.6"/>`;
    case "flight":
      return `<ellipse cx="22" cy="70" rx="22" ry="9" fill="${c[2]}"/><ellipse cx="38" cy="66" rx="16" ry="10" fill="${c[3]}"/><ellipse cx="78" cy="80" rx="26" ry="10" fill="${c[2]}"/><path d="M46 38 L74 30 L76 33 L50 42Z" fill="#fff"/><path d="M60 34 L54 24 L58 23 L66 33Z M62 36 L58 46 L62 46 L68 35Z" fill="#e5edf5"/><path d="M0 34 Q24 36 46 40" stroke="#fff" stroke-opacity=".6" stroke-dasharray="2 3" fill="none"/>`;
    case "study":
      return `<rect y="70" width="100" height="30" fill="${c[2]}"/><rect x="18" y="52" width="10" height="18" fill="#3b6ea5"/><rect x="28" y="48" width="8" height="22" fill="#c2410c"/><rect x="36" y="54" width="11" height="16" fill="#3f7a5a"/><rect x="47" y="50" width="7" height="20" fill="#d4a017"/><rect x="66" y="58" width="16" height="12" rx="1" fill="#f7efe3"/><path d="M74 58 L74 70" stroke="#c9bfae"/><path d="M84 70 L84 44 M84 44 L92 48" stroke="#3f2a1b" stroke-width="2"/><circle cx="92" cy="50" r="4" fill="${c[5]}"/>`;
    case "stage":
      return `<path d="M20 0 L36 0 L52 82 L4 82Z" fill="${c[5]}" opacity=".18"/><path d="M64 0 L80 0 L96 82 L48 82Z" fill="${c[5]}" opacity=".14"/><rect y="82" width="100" height="18" fill="${c[3]}"/><ellipse cx="50" cy="83" rx="30" ry="4" fill="${c[5]}" opacity=".35"/><circle cx="50" cy="56" r="5" fill="#1a1222"/><path d="M42 82 Q42 64 50 62 Q58 64 58 82Z" fill="#1a1222"/><path d="M58 68 L70 58" stroke="#a16207" stroke-width="3" stroke-linecap="round"/><path d="M0 0 L12 0 Q8 40 14 82 L0 82Z M100 0 L88 0 Q92 40 86 82 L100 82Z" fill="#7f1d1d"/>`;
    case "savings": {
      const coins = [0, 1, 2, 3, 4].map((i) =>
        `<ellipse cx="${42 + (i % 3) * 8}" cy="${80 - Math.floor(i / 3) * 6 - (i % 2) * 2}" rx="5" ry="2.4" fill="#e0b43a" stroke="#a67c12" stroke-width=".5"/>`).join("");
      return `<path d="M0 82 Q50 76 100 82 L100 100 L0 100Z" fill="${c[2]}"/><path d="M34 46 Q34 40 40 40 L60 40 Q66 40 66 46 L68 80 Q68 86 60 86 L40 86 Q32 86 32 80Z" fill="#e8f3f8" fill-opacity=".75" stroke="#9cc4d6"/><rect x="38" y="34" width="24" height="7" rx="2" fill="#9cc4d6"/>${coins}<path d="M70 82 L70 64 Q70 56 76 54 Q78 62 72 66" fill="${c[3]}"/>`;
    }
    default:
      return "";
  }
}

function sun(kind, c) {
  if (kind === "study" || kind === "stage") return "";
  if (kind === "city" || kind === "aurora") return `<circle cx="78" cy="20" r="6" fill="${c[5]}"/>`;
  return `<circle cx="${kind === "sea" ? 30 : 72}" cy="${kind === "sea" ? 44 : 26}" r="9" fill="${c[5]}"/>`;
}

/// sceneSvg(kind, light) : the SVG markup for one scene, filling its box
export function sceneSvg(kind, light = "day") {
  const base = PALETTE[kind] || PALETTE.peaks;
  const L = LIGHTS[light] || null;
  const c = L ? [L[0], L[1], ...base.slice(2)] : base;
  const id = "dbg" + gradientId++;
  const dim = L && L[2] < 1 ? ` style="filter:brightness(${L[2]})"` : "";
  return `<svg class="db-scene" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">` +
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs>` +
    `<rect width="100" height="100" fill="url(#${id})"/>${sun(kind, c)}<g${dim}>${foreground(kind, c)}</g></svg>`;
}

/// parseLibRef("lib:peaks/dusk") -> { kind: "peaks", light: "dusk" } or null
export function parseLibRef(ref) {
  const m = /^lib:([a-z]+)(?:\/([a-z]+))?$/.exec(String(ref || ""));
  if (!m || !PALETTE[m[1]]) return null;
  return { kind: m[1], light: LIGHTS[m[2]] !== undefined ? m[2] : "day" };
}

export function libRef(kind, light = "day") {
  return "lib:" + kind + (light && light !== "day" ? "/" + light : "");
}

/// suggestScene(area) : the first library scene tagged with that life area
export function suggestScene(area) {
  const hit = LIBRARY.find((s) => s[0] === area) || LIBRARY.find((s) => s[2] === area);
  return libRef(hit ? hit[0] : "peaks");
}
