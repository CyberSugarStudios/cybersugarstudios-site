// Compares two versions of a text: line by line, then word by word inside changed lines.
// Returns segments: { type: 'same' | 'add' | 'del', text }.

function lcs(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 4_000_000) return null;               // too big to compare in the browser
  const w = m + 1;
  const t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
  }
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push(['same', a[i]]); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push(['del', a[i++]]);
    else out.push(['add', b[j++]]);
  }
  while (i < n) out.push(['del', a[i++]]);
  while (j < m) out.push(['add', b[j++]]);
  return out;
}

const words = (s) => s.split(/(\s+)/).filter((x) => x !== '');

function push(out, type, text) {
  const last = out[out.length - 1];
  if (last && last.type === type) last.text += text;
  else out.push({ type, text });
}

export function diffText(before = '', after = '') {
  const a = before.split('\n');
  const b = after.split('\n');
  const lines = lcs(a, b);
  const out = [];
  if (!lines) {
    if (before) push(out, 'del', before);
    if (after) push(out, 'add', after);
    return out;
  }
  // Pair runs of removed and added lines, and compare those word by word.
  for (let k = 0; k < lines.length;) {
    if (lines[k][0] === 'same') { push(out, 'same', `${lines[k][1]}\n`); k++; continue; }
    const dels = [], adds = [];
    while (k < lines.length && lines[k][0] !== 'same') { (lines[k][0] === 'del' ? dels : adds).push(lines[k][1]); k++; }
    const wa = words(dels.join('\n')), wb = words(adds.join('\n'));
    const ws = dels.length && adds.length ? lcs(wa, wb) : null;
    if (ws) for (const [type, t] of ws) push(out, type, t);
    else {
      if (dels.length) push(out, 'del', dels.join('\n'));
      if (adds.length) push(out, 'add', adds.join('\n'));
    }
    push(out, 'same', '\n');
  }
  return out;
}

export const hasChanges = (segments) => segments.some((s) => s.type !== 'same');
