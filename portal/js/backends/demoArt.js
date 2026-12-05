// Sample art for the demo's design documents, drawn as small SVGs so the demo needs no image files.
const svg = (w, h, body) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;

const COLORS = { coat: '#e9b949', coatDark: '#c99a2e', hair: '#5b3a29', skin: '#f1c9a5', jeans: '#4a5d7a', boots: '#3b3b48', paper: '#f6f1e7', line: '#2b2b33' };

// Emily, 7 heads tall, in four views. `view` changes the face, hair, and coat.
function emily(view) {
  const c = COLORS;
  const guides = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<line x1="20" x2="280" y1="${40 + i * 64}" y2="${40 + i * 64}" stroke="#d9d0c0" stroke-dasharray="4 6"/>`).join('');
  const side = view === 'side';
  const back = view === 'back';
  const tq = view === 'tq';
  const cx = 150;
  const bodyW = side ? 52 : tq ? 70 : 78;
  const face = back ? '' : side
    ? `<circle cx="${cx + 18}" cy="66" r="3" fill="${c.line}"/><path d="M${cx + 30} 74 l8 6 l-8 2" fill="${c.skin}" stroke="${c.line}" stroke-width="2"/>`
    : `<circle cx="${cx - (tq ? 4 : 12)}" cy="68" r="3.5" fill="${c.line}"/><circle cx="${cx + (tq ? 16 : 12)}" cy="68" r="3.5" fill="${c.line}"/><path d="M${cx - 6 + (tq ? 6 : 0)} 86 q6 4 12 0" stroke="${c.line}" stroke-width="2.5" fill="none"/>`;
  const hair = back
    ? `<path d="M${cx - 34} 70 q0 -44 34 -44 q34 0 34 44 l-6 18 q-28 10 -56 0z" fill="${c.hair}"/><circle cx="${cx}" cy="40" r="13" fill="${c.hair}"/>`
    : side ? `<path d="M${cx - 30} 82 q-6 -56 34 -56 q30 2 32 30 q-24 -6 -40 6 l-6 22z" fill="${c.hair}"/><circle cx="${cx - 28}" cy="54" r="11" fill="${c.hair}"/>`
      : `<path d="M${cx - 34} 80 q-4 -54 34 -54 q38 0 34 54 q-6 -26 -34 -30 q-28 4 -34 30z" fill="${c.hair}"/>`;
  const pocket = view === 'front' || tq ? `<path d="M${cx - bodyW / 2 + 10} 250 h22 v20 l-8 -5 l-6 6 l-8 -4z" fill="${c.coatDark}" stroke="${c.line}" stroke-width="2"/>` : '';
  const opening = back ? `<line x1="${cx}" y1="150" x2="${cx}" y2="300" stroke="${c.coatDark}" stroke-width="3"/>` : side ? '' : `<path d="M${cx - 4} 140 l-8 160 h24 l-8 -160z" fill="#7a6a8a"/>`;
  return svg(300, 520, `<rect width="300" height="520" fill="${c.paper}"/>${guides}
    <rect x="${cx - (side ? 16 : 22)}" y="300" width="${side ? 30 : 18}" height="150" rx="6" fill="${c.jeans}" stroke="${c.line}" stroke-width="2.5"/>
    ${side ? '' : `<rect x="${cx + 4}" y="300" width="18" height="150" rx="6" fill="${c.jeans}" stroke="${c.line}" stroke-width="2.5"/>`}
    <path d="M${cx - (side ? 20 : 28)} 440 h${side ? 52 : 26} v28 h-${side ? 52 : 26}z M${cx + (side ? 0 : 2)} 440 h${side ? 0 : 26} v28 h-${side ? 0 : 26}z" fill="${c.boots}" stroke="${c.line}" stroke-width="2.5"/>
    <path d="M${cx - bodyW / 2} 128 q${bodyW / 2} -18 ${bodyW} 0 l${side ? 10 : 14} 186 h-${bodyW + (side ? 20 : 28)}z" fill="${c.coat}" stroke="${c.line}" stroke-width="2.5"/>
    ${opening}${pocket}
    <rect x="${cx - bodyW / 2 - 14}" y="140" width="16" height="130" rx="8" fill="${c.coat}" stroke="${c.line}" stroke-width="2.5" ${side ? 'opacity="0"' : ''}/>
    <rect x="${cx + bodyW / 2 - 2}" y="140" width="16" height="130" rx="8" fill="${c.coat}" stroke="${c.line}" stroke-width="2.5"/>
    <circle cx="${cx + bodyW / 2 + 6}" cy="276" r="9" fill="${c.skin}" stroke="${c.line}" stroke-width="2"/>
    <rect x="${cx - 9}" y="104" width="18" height="24" fill="${c.skin}"/>
    <ellipse cx="${cx + (side ? 4 : 0)}" cy="72" rx="32" ry="36" fill="${c.skin}" stroke="${c.line}" stroke-width="2.5"/>
    ${hair}${face}`);
}

const expressions = () => {
  const c = COLORS;
  const head = (x, eyes, mouth, label) => `<g transform="translate(${x} 0)">
    <path d="M26 96 q-4 -60 54 -60 q58 0 54 60 q-8 -30 -54 -34 q-46 4 -54 34z" fill="${c.hair}"/>
    <ellipse cx="80" cy="104" rx="50" ry="56" fill="${c.skin}" stroke="${c.line}" stroke-width="3"/>
    <path d="M32 96 q-2 -46 48 -48 q50 2 48 48 q-10 -26 -48 -28 q-38 2 -48 28z" fill="${c.hair}"/>${eyes}${mouth}
    <text x="80" y="200" font-family="sans-serif" font-size="18" text-anchor="middle" fill="${c.line}">${label}</text></g>`;
  const dots = '<circle cx="60" cy="108" r="5" fill="#2b2b33"/><circle cx="100" cy="108" r="5" fill="#2b2b33"/>';
  return svg(600, 220, `<rect width="600" height="220" fill="${c.paper}"/>
    ${head(10, dots, '<path d="M66 132 q14 12 28 0" stroke="#2b2b33" stroke-width="3" fill="none"/>', 'Curious')}
    ${head(210, '<path d="M52 110 q8 -6 16 0 M92 110 q8 -6 16 0" stroke="#2b2b33" stroke-width="3" fill="none"/>', '<path d="M68 138 q12 -8 24 0" stroke="#2b2b33" stroke-width="3" fill="none"/>', 'Remembering')}
    ${head(410, '<circle cx="60" cy="108" r="6" fill="#2b2b33"/><circle cx="100" cy="108" r="6" fill="#2b2b33"/><path d="M50 92 l18 6 M110 92 l-18 6" stroke="#2b2b33" stroke-width="3"/>', '<ellipse cx="80" cy="138" rx="9" ry="11" fill="#2b2b33"/>', 'Startled')}`);
};

const house = () => svg(800, 480, `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1d33"/><stop offset="1" stop-color="#1f3a5f"/></linearGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#ffd79a" stop-opacity=".9"/><stop offset="1" stop-color="#e8a33d" stop-opacity="0"/></radialGradient></defs>
  <rect width="800" height="480" fill="url(#sky)"/><circle cx="640" cy="90" r="38" fill="#f3ece0"/><circle cx="626" cy="82" r="38" fill="#14243e"/>
  <path d="M0 400 q200 -40 400 -10 t400 -20 v110 h-800z" fill="#14243e"/>
  <path d="M230 400 v-170 l130 -110 l130 110 v170z" fill="#2a2f3d"/><path d="M210 236 l150 -128 l150 128" fill="none" stroke="#3b4256" stroke-width="16"/>
  <rect x="410" y="130" width="28" height="70" fill="#2a2f3d"/>
  <circle cx="300" cy="290" r="70" fill="url(#glow)"/><rect x="272" y="262" width="56" height="58" fill="#e8a33d"/><path d="M300 262 v58 M272 291 h56" stroke="#2a2f3d" stroke-width="5"/>
  <rect x="392" y="262" width="56" height="58" fill="#33405a"/><path d="M420 262 v58 M392 291 h56" stroke="#2a2f3d" stroke-width="5"/>
  <circle cx="360" cy="190" r="60" fill="url(#glow)"/><circle cx="360" cy="190" r="24" fill="#f6c46a"/>
  <rect x="338" y="340" width="44" height="60" fill="#c25b3f"/>
  <g transform="translate(520 300)"><circle r="40" fill="url(#glow)"/><path d="M0 0 q-22 -20 -30 2 q14 10 30 -2 q22 -20 30 2 q-14 10 -30 -2" fill="#f3ece0"/></g>`);

const attic = () => svg(800, 480, `<defs><radialGradient id="lamp" cx=".35" cy=".62" r=".5"><stop offset="0" stop-color="#ffd79a"/><stop offset=".5" stop-color="#e8a33d" stop-opacity=".55"/><stop offset="1" stop-color="#5a3a2e" stop-opacity="0"/></radialGradient>
  <linearGradient id="moon" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fb7d6" stop-opacity=".7"/><stop offset="1" stop-color="#1f3a5f" stop-opacity="0"/></linearGradient></defs>
  <rect width="800" height="480" fill="#2b2028"/><path d="M0 480 l400 -430 l400 430z" fill="#3a2b31"/>
  <path d="M0 480 l400 -430 l400 430" fill="none" stroke="#5a4048" stroke-width="18"/>
  <path d="M560 160 h90 v90 h-90z" fill="#9fb7d6"/><path d="M605 160 v90 M560 205 h90" stroke="#3a2b31" stroke-width="6"/>
  <path d="M560 250 l-160 230 h330 l-80 -230z" fill="url(#moon)"/>
  <rect width="800" height="480" fill="url(#lamp)"/>
  <rect x="250" y="300" width="14" height="80" fill="#5a3a2e"/><path d="M220 300 h74 l-14 -40 h-46z" fill="#e8a33d"/>
  <rect x="120" y="360" width="160" height="90" rx="8" fill="#6f8f3e"/><rect x="132" y="372" width="136" height="20" fill="#5d7a33"/>
  <rect x="430" y="380" width="120" height="70" fill="#d98ca0"/><path d="M430 380 l60 -30 l60 30" fill="#c27a8d"/>`);

/** The demo's sample images: { id: { name, preview, w, h } }. */
export function demoArt() {
  return {
    'img-house': { name: 'house-at-night.png', preview: house(), w: 800, h: 480 },
    'img-attic': { name: 'attic-lamplight.png', preview: attic(), w: 800, h: 480 },
    'img-emily-front': { name: 'emily-front.png', preview: emily('front'), w: 300, h: 520 },
    'img-emily-tq': { name: 'emily-three-quarter.png', preview: emily('tq'), w: 300, h: 520 },
    'img-emily-side': { name: 'emily-side.png', preview: emily('side'), w: 300, h: 520 },
    'img-emily-back': { name: 'emily-back.png', preview: emily('back'), w: 300, h: 520 },
    'img-emily-faces': { name: 'emily-expressions.png', preview: expressions(), w: 600, h: 220 },
  };
}
