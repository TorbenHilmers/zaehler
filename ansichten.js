/* Besondere Ansichten als SVG: Jahresrad, Farbkalender und Jahresrennen.
   Die genauen Werte stehen immer im Text darueber; Antippen waehlt aus. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function s(tag, attr, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attr) if (attr[k] != null) e.setAttribute(k, attr[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  const flaeche = (B, H, titel) => s('svg', { class: 'diagramm', viewBox: `0 0 ${B} ${H}`, role: 'group', 'aria-label': titel });
  const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
  function alsKnopf(e, waehle) {
    e.addEventListener('click', waehle);
    e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); waehle(); } });
    return e;
  }

  /* Zwoelf Blaetter rund ums Jahr, Januar oben. Die Laenge vom inneren Ring aus zeigt den Verbrauch.
     daten: [{ marke, wert, schnitt, text, mitte }], max: gemeinsamer Massstab fuer alle Jahre */
  function rad(ziel, opt) {
    const B = 320, H = 312, cx = 160, cy = 156, innen = 48, aussen = 130, W = Math.PI / 6, l = 0.022;
    const r = (v) => innen + (aussen - innen) * v / opt.max;
    const p = (w, q) => (cx + q * Math.sin(w)).toFixed(2) + ' ' + (cy - q * Math.cos(w)).toFixed(2);
    const blatt = (i, q0, q1, rand) => {
      const a = i * W - W / 2, b = i * W + W / 2, ri = rand * aussen / q0 * 0.6, ra = rand * aussen / q1;
      return `M${p(a + ri, q0)}L${p(a + ra, q1)}A${q1} ${q1} 0 0 1 ${p(b - ra, q1)}L${p(b - ri, q0)}A${q0} ${q0} 0 0 0 ${p(a + ri, q0)}Z`;
    };
    const svg = flaeche(B, H, opt.titel);
    svg.classList.add('rad');
    for (const a of [0.5, 1]) svg.append(s('circle', { class: 'gitter', cx, cy, r: innen + (aussen - innen) * a, fill: 'none' }));
    opt.daten.forEach((d, i) => {
      const an = i === opt.gewaehlt;
      if (d.wert > 0) svg.append(s('path', { class: `s-${opt.farbe} blatt${an ? ' an' : ''}`, d: blatt(i, innen, Math.max(innen + 1, r(d.wert)), l) }));
      if (d.schnitt != null) {
        const q = r(d.schnitt), rand = l * aussen / q;
        svg.append(s('path', { class: 'strich', d: `M${p(i * W - W / 2 + rand, q)}A${q} ${q} 0 0 1 ${p(i * W + W / 2 - rand, q)}` }));
      }
      const [tx, ty] = p(i * W, aussen + 14).split(' ').map(Number);
      svg.append(s('text', { x: tx, y: ty + 4.5, 'text-anchor': 'middle', class: an ? 'an' : null }, d.marke));
    });
    const m = opt.daten[opt.gewaehlt];
    svg.append(s('text', { x: cx, y: cy + 1, 'text-anchor': 'middle', class: 'mitte' }, m.mitte), s('text', { x: cx, y: cy + 19, 'text-anchor': 'middle' }, opt.einheit));
    opt.daten.forEach((d, i) => svg.append(alsKnopf(s('path', { class: 'treffer', d: blatt(i, innen, aussen + 25, 0), role: 'button', tabindex: 0,
      'aria-pressed': i === opt.gewaehlt, 'aria-label': d.text }), () => opt.beiWahl(i))));
    ziel.replaceChildren(svg);
  }

  /* Ein Feld je Monat, eine Zeile je Jahr; kraeftiger heisst mehr.
     zeilen: [{ jahr, monate: [{ wert, ganz, text } | null] }], gewaehlt: { z, m } */
  function kalender(ziel, opt) {
    const B = Math.max(260, ziel.clientWidth), links = 42, kopf = 22, band = (B - links) / 12, hoehe = 36, fuss = 34;
    const H = kopf + opt.zeilen.length * hoehe + fuss;
    const ganze = opt.zeilen.flatMap((z) => z.monate).filter((x) => x && x.ganz).map((x) => x.wert);
    const min = Math.min(...ganze), max = Math.max(...ganze);
    const staerke = (v) => (0.14 + 0.86 * (max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 1)).toFixed(3);
    const svg = flaeche(B, H, opt.titel);
    svg.classList.add('kalender');
    opt.marken.forEach((t, i) => svg.append(s('text', { x: links + (i + 0.5) * band, y: 13, 'text-anchor': 'middle', class: opt.gewaehlt.m === i ? 'an' : null }, t)));
    opt.zeilen.forEach((z, j) => {
      const y = kopf + j * hoehe;
      svg.append(s('text', { x: 0, y: y + hoehe / 2 + 4, class: opt.gewaehlt.z === j ? 'an' : null }, z.jahr));
      z.monate.forEach((x, i) => {
        const an = opt.gewaehlt.z === j && opt.gewaehlt.m === i, xx = links + i * band;
        const form = { x: xx + 1.5, y: y + 1.5, width: band - 3, height: hoehe - 3, rx: 5 };
        if (x && x.ganz) svg.append(s('rect', { ...form, class: 's-' + opt.farbe, 'fill-opacity': staerke(x.wert) }));
        else svg.append(s('rect', { ...form, x: xx + 2, y: y + 2, width: band - 4, height: hoehe - 4, class: 'offen' }));
        if (an) svg.append(s('rect', { ...form, class: 'rahmen' }));
        if (!x) return;
        // Nur das gewaehlte Feld liegt in der Tab-Reihenfolge, die Pfeiltasten wandern durch den Kalender
        const t = alsKnopf(s('rect', { class: 'treffer', x: xx, y, width: band, height: hoehe, role: 'button', tabindex: an ? 0 : -1, 'aria-pressed': an, 'aria-label': x.text }), () => opt.beiWahl({ z: j, m: i }));
        t.addEventListener('keydown', (ev) => {
          const w = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[ev.key];
          if (!w) return;
          ev.preventDefault();
          const nz = opt.zeilen[j + w[0]];
          if (nz && nz.monate[i + w[1]]) opt.beiWahl({ z: j + w[0], m: i + w[1] });
        });
        svg.append(t);
      });
    });
    const y = H - 18, feld = 24, text = 46;
    svg.append(s('text', { x: links, y: y + 11 }, 'wenig'));
    [0, 0.25, 0.5, 0.75, 1].forEach((a, i) => svg.append(s('rect', { class: 's-' + opt.farbe, 'fill-opacity': 0.14 + 0.86 * a, x: links + text + i * (feld + 3), y, width: feld, height: 13, rx: 3 })));
    svg.append(s('text', { x: links + text + 5 * (feld + 3) + 4, y: y + 11 }, 'viel'));
    ziel.replaceChildren(svg);
  }

  /* Aufaddierter Verbrauch ab Neujahr: das juengste Jahr farbig, alle anderen grau.
     jahre: [{ jahr, linie: [{ t, wert }] }], t: gewaehlter Tag, beiWahl(t) beim Ziehen mit Finger oder Maus */
  function rennen(ziel, opt) {
    const B = Math.max(260, ziel.clientWidth), H = 260, kopf = 12, fuss = 26;
    const roh = Math.max(1, ...opt.jahre.map((j) => j.linie[j.linie.length - 1].wert));
    const st = window.Diagramm.schritt(roh), oben = Math.ceil(roh / st) * st;
    const links = fmt.format(oben).length * 7.5 + 10, rechts = 8, u = H - fuss;
    const x = (t) => links + (B - links - rechts) * t / 366, y = (v) => u - (u - kopf) * v / oben;
    const svg = flaeche(B, H, opt.titel);
    svg.classList.add('rennen');
    for (let v = 0; v <= oben + st / 100; v += st) {
      svg.append(s('line', { class: 'gitter', x1: links, x2: B, y1: y(v), y2: y(v) }), s('text', { x: links - 8, y: y(v) + 4, 'text-anchor': 'end' }, fmt.format(v)));
    }
    opt.marken.forEach((m) => svg.append(s('text', { x: x(m.t), y: H - 7 }, m.text)));
    const letzte = opt.jahre.length - 1;
    opt.jahre.forEach((j, i) => svg.append(s('polyline', { class: i === letzte ? 'l-' + opt.farbe : 'l-vergleich', points: j.linie.map((q) => x(q.t).toFixed(1) + ',' + y(q.wert).toFixed(1)).join(' ') })));
    const zeiger = s('line', { class: 'zeiger', y1: kopf, y2: u }), punkt = s('circle', { class: 'punkt s-' + opt.farbe, r: 6 });
    const griff = s('rect', { class: 'treffer', x: links, y: 0, width: B - links, height: H, role: 'slider', tabindex: 0, 'aria-label': 'Tag im Jahr', 'aria-valuemin': 1, 'aria-valuemax': 366 });
    svg.append(zeiger, punkt, griff);
    let t = opt.t;
    function setze(neu) {
      t = Math.max(0, Math.min(365, Math.round(neu)));
      const { wert, text } = opt.beiWahl(t);
      zeiger.setAttribute('x1', x(t)); zeiger.setAttribute('x2', x(t));
      punkt.setAttribute('visibility', wert == null ? 'hidden' : 'visible');
      if (wert != null) { punkt.setAttribute('cx', x(t)); punkt.setAttribute('cy', y(wert)); }
      griff.setAttribute('aria-valuenow', t + 1); griff.setAttribute('aria-valuetext', text);
    }
    const ausPunkt = (e) => { const k = svg.getBoundingClientRect(); setze(((e.clientX - k.left) * B / k.width - links) / (B - links - rechts) * 366); };
    griff.addEventListener('pointerdown', (e) => { griff.setPointerCapture(e.pointerId); ausPunkt(e); });
    griff.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) ausPunkt(e); });
    griff.addEventListener('keydown', (e) => {
      const w = { ArrowLeft: -7, ArrowDown: -7, ArrowRight: 7, ArrowUp: 7, Home: -366, End: 366 }[e.key];
      if (w) { e.preventDefault(); setze(t + w); }
    });
    ziel.replaceChildren(svg);
    setze(t);
  }
  window.Ansichten = { rad, kalender, rennen };
})();
