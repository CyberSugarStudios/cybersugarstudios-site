// Color math for palettes: how a color looks with each kind of colorblindness, how far apart two colors
// look, and the main colors in an image.
//
// Colorblindness is simulated with Machado, Oliveira, and Fernandes (2009) at full strength, applied in
// linear RGB. Distances are measured in OKLab, where equal distances look about equally different.

/** The kinds of color vision a palette can be checked against. */
export const VISION = [
  { id: 'typical', label: 'Typical' },
  { id: 'protan', label: 'Red-blind', long: 'protanopia', who: 'about 1 in 50 men' },
  { id: 'deutan', label: 'Green-blind', long: 'deuteranopia', who: 'about 1 in 16 men' },
  { id: 'tritan', label: 'Blue-blind', long: 'tritanopia', who: 'rare' },
  { id: 'gray', label: 'No color', long: 'no color at all', who: 'very rare, and anyone printing in black and white' },
];
export const visionOf = (id) => VISION.find((x) => x.id === id) ?? VISION[0];

// Rows of a 3×3 matrix, applied to linear RGB.
export const MATRICES = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
  gray: [[0.2126, 0.7152, 0.0722], [0.2126, 0.7152, 0.0722], [0.2126, 0.7152, 0.0722]],
};

/** "#abc", "abc", "#aabbcc", or "aabbcc" → "#aabbcc", or '' if it isn't a color. */
export function normalizeHex(value) {
  let h = String(value ?? '').trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(h)) h = h.split('').map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/.test(h) ? `#${h}` : '';
}

export const hexToRgb = (hex) => {
  const h = normalizeHex(hex).slice(1) || '000000';
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
export const rgbToHex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

const toLinear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toSrgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);

/** How a color looks with a kind of colorblindness (`typical` returns it unchanged). */
export function simulate(hex, vision) {
  const m = MATRICES[vision];
  if (!m) return normalizeHex(hex) || '#000000';
  const lin = hexToRgb(hex).map(toLinear);
  const out = m.map((row) => Math.min(1, Math.max(0, row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2])));
  return rgbToHex(out.map(toSrgb));
}

/** sRGB (0-255) → OKLab [L, a, b]. */
export function oklab(rgb) {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

/** How different two colors look, roughly 0 (the same) to 100 (black and white). */
export function distance(a, b) {
  const [x, y] = [oklab(hexToRgb(a)), oklab(hexToRgb(b))];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

// Two colors that look clearly different to most people, but nearly the same with a kind of colorblindness.
const DIFFERENT = 12;
const ALIKE = 6;

/** Pairs of palette colors that look alike with this kind of vision: [[colorA, colorB], ...]. */
export function lookAlikes(colors, vision) {
  if (!MATRICES[vision]) return [];
  const list = colors.filter((c) => normalizeHex(c.hex));
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      if (distance(a.hex, b.hex) >= DIFFERENT && distance(simulate(a.hex, vision), simulate(b.hex, vision)) < ALIKE) out.push([a, b]);
    }
  }
  return out;
}

/** Text that reads on top of a color: near-black or white. */
export function inkOn(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.22 ? '#171717' : '#ffffff';
}

/**
 * The main colors in an image: `pixels` is RGBA data (from a canvas). Groups similar colors (k-means in
 * OKLab), then returns up to `count` hex colors, most common first.
 */
export function dominantColors(pixels, count = 6) {
  const pts = [];
  const step = Math.max(1, Math.floor(pixels.length / 4 / 4000));
  for (let i = 0; i < pixels.length; i += 4 * step) {
    if (pixels[i + 3] < 128) continue;
    pts.push({ rgb: [pixels[i], pixels[i + 1], pixels[i + 2]], lab: oklab([pixels[i], pixels[i + 1], pixels[i + 2]]) });
  }
  if (!pts.length) return [];
  const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  // Start from spread-out colors: the first point, then repeatedly the point farthest from every center.
  const centers = [pts[0].lab];
  while (centers.length < Math.min(count, pts.length)) {
    let best = null;
    let far = -1;
    for (const p of pts) {
      const near = Math.min(...centers.map((c) => d2(p.lab, c)));
      if (near > far) { far = near; best = p.lab; }
    }
    if (far < 1e-6) break;
    centers.push(best);
  }
  let groups = [];
  for (let round = 0; round < 12; round++) {
    groups = centers.map(() => ({ n: 0, sum: [0, 0, 0], rgb: [0, 0, 0] }));
    for (const p of pts) {
      let k = 0;
      let bestD = Infinity;
      centers.forEach((c, i) => { const dd = d2(p.lab, c); if (dd < bestD) { bestD = dd; k = i; } });
      const g = groups[k];
      g.n++;
      g.sum = g.sum.map((v, i) => v + p.lab[i]);
      g.rgb = g.rgb.map((v, i) => v + p.rgb[i]);
    }
    groups.forEach((g, i) => { if (g.n) centers[i] = g.sum.map((v) => v / g.n); });
  }
  return groups.filter((g) => g.n).sort((a, b) => b.n - a.n).map((g) => rgbToHex(g.rgb.map((v) => v / g.n)));
}
