/* Saeulendiagramm als SVG. Antippen einer Saeule waehlt sie aus; die Werte stehen dann darueber. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function s(tag, attr, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attr) e.setAttribute(k, attr[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function schritt(max) {
    const roh = max / 4, p = Math.pow(10, Math.floor(Math.log10(roh)));
    return [1, 2, 2.5, 5, 10].map((f) => f * p).find((x) => x >= roh && (x >= 1 ? Number.isInteger(x) : true));
  }
  // Saeule mit runden Ecken oben und gerader Grundlinie
  function saeule(x, y, b, h, r) {
    r = Math.min(r, b / 2, h);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + b - r}Q${x + b},${y} ${x + b},${y + r}V${y + h}Z`;
  }

  /* daten: [{ marke, wert, vergleich, prognose, beschriftung, text }], null-Werte bleiben leer */
  function zeichne(ziel, opt) {
    const B = Math.max(260, ziel.clientWidth), H = 250;
    const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
    const max = Math.max(1, ...opt.daten.flatMap((d) => [d.wert || 0, d.vergleich || 0, d.prognose || 0]));
    const st = schritt(max), oben = Math.ceil(max / st) * st;
    const links = fmt.format(oben).length * 7.5 + 10, kopf = 20, fuss = 26;
    const hoehe = H - kopf - fuss, y = (v) => kopf + hoehe - v / oben * hoehe;
    const n = opt.daten.length, band = (B - links) / n;
    const zwei = opt.daten.some((d) => d.vergleich != null);
    const breite = Math.max(3, Math.min(24, zwei ? (band * 0.78 - 2) / 2 : Math.min(band - 2, band * 0.72)));

    const svg = s('svg', { class: 'diagramm', viewBox: `0 0 ${B} ${H}`, height: H, role: 'group', 'aria-label': opt.titel });
    for (let v = 0; v <= oben + st / 100; v += st) {
      svg.append(s('line', { class: 'gitter', x1: links, x2: B, y1: y(v), y2: y(v) }));
      svg.append(s('text', { x: links - 8, y: y(v) + 4, 'text-anchor': 'end' }, fmt.format(v)));
    }
    opt.daten.forEach((d, i) => {
      const x = links + i * band, mitte = x + band / 2, an = i === opt.gewaehlt;
      const treffer = s('rect', { class: 'treffer' + (an ? ' an' : ''), x: x + 0.5, y: 0, width: band - 1, height: H, rx: 6,
        role: 'button', tabindex: 0, 'aria-pressed': an, 'aria-label': d.text });
      const waehle = () => opt.beiWahl(i);
      treffer.addEventListener('click', waehle);
      treffer.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); waehle(); } });
      svg.append(treffer);
      const g = s('g', { 'pointer-events': 'none' });
      const malen = (wert, xx, klasse) => {
        if (!(wert > 0)) return;
        const hh = Math.max(1, wert / oben * hoehe);
        g.append(s('path', { class: klasse, d: saeule(xx, kopf + hoehe - hh, breite, hh, 4) }));
      };
      const x1 = zwei ? mitte - breite - 1 : mitte - breite / 2;
      if (zwei) malen(d.vergleich, x1, 's-vergleich');
      const xw = zwei ? mitte + 1 : x1;
      if (d.prognose > d.wert) malen(d.prognose, xw, 's-' + opt.farbe + ' prognose');
      malen(d.wert, xw, 's-' + opt.farbe);
      if (d.beschriftung) g.append(s('text', { class: 'wert', x: mitte, y: y(Math.max(d.wert, d.prognose || 0)) - 7, 'text-anchor': 'middle' }, d.beschriftung));
      if (d.marke) g.append(s('text', { x: mitte, y: H - 7, 'text-anchor': 'middle', class: an ? 'an' : '' }, d.marke));
      svg.append(g);
    });
    ziel.replaceChildren(svg);
  }
  window.Diagramm = { zeichne, schritt };
})();
