// A line in the middle of the picture, like a quotation in the cinema: every word fades in as it is spoken, a metallic
// light runs over the line once, it fades out. Used by the Archon's opening (opening.js) and his last words
// (archonscenes.js). The words only change opacity and background position (ADR 0119).
const cl = (v) => Math.max(0, Math.min(1, v)), sm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };
export const setNum = (el, k, v) => { v = v.toFixed(3); if (el['_' + k] !== v) { el['_' + k] = v; el.style.setProperty(k, v); } };
/** words: [[text, second], ...]; at: { voice, shine: [start, length], out: [start, length] } on the caller's clock. */
export function quoteOf(el, words, at) {
  el.innerHTML = words.map(([w]) => `<span>${w}</span>`).join(' ');
  document.fonts?.load?.('40px "IM Fell English"').catch(() => {});
  const W = [...el.querySelectorAll('span')]; let m = null;
  const plain = () => { if (!m) return; m = null; el.classList.remove('shine'); for (const w of W) w.style.backgroundPosition = ''; };
  return {
    update(t) {
      const out = 1 - sm((t - at.out[0]) / at.out[1]), k = (t - at.shine[0]) / at.shine[1];
      W.forEach((w, i) => setNum(w, 'opacity', sm((t - at.voice - words[i][1]) / 0.55) * out));
      if (!(k > 0 && k < 1)) { plain(); return; }
      if (!m) { const x = W.map((w) => w.offsetLeft); m = { x, x0: x[0], x1: x.at(-1) + W.at(-1).offsetWidth, band: el.clientWidth * 0.18 }; el.classList.add('shine'); }
      const x = m.x0 - m.band / 2 + (m.x1 - m.x0 + m.band) * sm(k); // the middle of the light
      W.forEach((w, i) => { w.style.backgroundPosition = `${(x - m.band / 2 - m.x[i]).toFixed(1)}px 0,0 0`; });
    },
    end() { plain(); el.innerHTML = ''; },
  };
}
