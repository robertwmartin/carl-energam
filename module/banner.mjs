/**
 * The on-screen announcement banners: a comic-book starburst with big slanted lettering, the way the
 * System AI shouts at crawlers. Plain DOM with no Foundry calls, so it can be previewed outside Foundry.
 */

const STYLES = {
  achievement: { word: "New Achievement!", burst: "#ffd400", burst2: "#ff7a00", ink: "#e3170a", size: 1, hold: 4200, wide: 2.35 },
  boss: { word: "Boss Battle!", burst: "#e3170a", burst2: "#ffd400", ink: "#ffd400", size: 1.35, hold: 5200, wide: 1.85 },
  reel: { word: "Highlight Reel!", burst: "#c026d3", burst2: "#22d3ee", ink: "#fff36b", size: 0.9, hold: 3600, wide: 2.3 }
};

/** A spiky starburst as an SVG polygon. Deterministic, so every client draws the same shape. */
function burstPoints(cx, cy, rOut, rIn, spikes, seed, wide = 1.55) {
  let s = seed;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (Math.PI * i) / spikes;
    const r = (i % 2 ? rIn : rOut) * (0.86 + rand() * 0.28);
    pts.push(`${(cx + Math.cos(a) * r * wide).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(" ");
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * @param {object} d
 * @param {"achievement"|"boss"|"reel"} d.kind
 * @param {string} [d.title]    a line under the burst: the achievement's name, the boss's name, who rolled the 1
 * @param {string} [d.subtitle] a smaller second line
 * @returns {{element: HTMLElement, hold: number}}
 */
export function buildBanner({ kind = "achievement", title = "", subtitle = "" } = {}) {
  const st = STYLES[kind] ?? STYLES.achievement;
  const el = document.createElement("div");
  el.className = `carl-announce carl-announce-${kind}`;
  el.style.setProperty("--carl-scale", st.size);
  el.innerHTML = `
    <div class="carl-announce-stage">
      <svg class="carl-announce-burst" viewBox="0 0 1000 400" aria-hidden="true">
        <polygon points="${burstPoints(500, 200, 190, 120, 20, 7, st.wide)}" fill="${st.burst2}" stroke="#111" stroke-width="10" stroke-linejoin="round"/>
        <polygon points="${burstPoints(500, 200, 160, 108, 16, 3, st.wide)}" fill="${st.burst}" stroke="#111" stroke-width="10" stroke-linejoin="round"/>
      </svg>
      <div class="carl-announce-word" style="color:${st.ink}">${esc(st.word)}</div>
    </div>
    ${title ? `<div class="carl-announce-title">${esc(title)}</div>` : ""}
    ${subtitle ? `<div class="carl-announce-sub">${esc(subtitle)}</div>` : ""}`;
  return { element: el, hold: st.hold };
}

/** Put a banner on screen, then fade and remove it. Returns a promise that settles when it's gone. */
export function showBanner(data, parent = document.body) {
  const { element, hold } = buildBanner(data);
  parent.querySelectorAll(".carl-announce").forEach(old => old.remove());
  parent.appendChild(element);
  return new Promise(resolve => {
    setTimeout(() => element.classList.add("carl-announce-out"), hold);
    setTimeout(() => { element.remove(); resolve(); }, hold + 700);
  });
}
