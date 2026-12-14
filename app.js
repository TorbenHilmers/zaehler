/* Oberflaeche: Eintragen, Auswertung, Verlauf. */
(function () {
  'use strict';
  const L = window.Logik, S = window.Speicher;
  const wurzel = document.getElementById('app');

  // ---------- Umgebung ----------
  const istIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const alsApp = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  let installieren = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installieren = e; zeichne(); });
  window.addEventListener('appinstalled', () => { installieren = null; zeichne(); });

  // ---------- Kleine Helfer ----------
  const zahl = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
  const zahl1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
  const dt = (opt) => new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...opt });
  const FMT = { kurz: dt({ day: '2-digit', month: '2-digit' }), lang: dt({ day: 'numeric', month: 'long', year: 'numeric' }),
    tag: dt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), monat: dt({ month: 'long' }), mini: dt({ month: 'short' }) };
  const dat = (tag, f) => FMT[f].format(new Date(tag * 864e5));
  const datIso = (iso, f) => dat(L.tagVon(iso), f);
  const tageText = (n) => (n === 1 ? '1 Tag' : n + ' Tagen');
  const Z = Object.fromEntries(L.ZAEHLER.map((z) => [z.id, z]));

  function el(tag, attr, ...kinder) {
    const e = document.createElement(tag);
    for (const k in attr || {}) {
      const w = attr[k];
      if (w == null || w === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), w);
      else if (k === 'value') e.value = w;
      else e.setAttribute(k, w === true ? '' : w);
    }
    e.append(...kinder.flat().filter((x) => x != null && x !== false));
    return e;
  }
  const PFADE = {
    strom: ['M13.5 2 4.5 13.5h6L9.5 22l10-12.5h-6.5z'],
    gas: ['M12 2c.8 3.6 6.5 6.400 6.500 12A6.500 6.500 0 0 1 5.500 14c0-2.600 1.300-4.300 2.700-5.700.2 1.600.9 2.600 1.900 3C9.800 8 10.300 4.600 12 2z'],
    wasser: ['M12 2.500c3.600 4.400 6.500 8 6.500 11.800a6.500 6.500 0 0 1-13 0C5.500 10.500 8.400 6.900 12 2.500z'],
    stift: ['M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z', 'M13.500 7l3.500 3.500'],
    balken: ['M5 20v-7', 'M12 20V5', 'M19 20v-10'],
    liste: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  };
  function symbol(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of PFADE[name]) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      if (Z[name]) p.style.fill = `var(--${name})`;
      else { p.style.fill = 'none'; p.style.stroke = 'currentColor'; p.style.strokeWidth = '2.2'; p.style.strokeLinecap = 'round'; p.style.strokeLinejoin = 'round'; }
      svg.append(p);
    }
    return svg;
  }
  const merke = (k, w) => S.schreib('za.' + k, w);
  const hole = (k) => S.lies('za.' + k);

  // ---------- Zustand ----------
  let ansicht = 'eintragen';
  let entwurf = null;      // { datum, auto, original, texte, wechsel }
  let fertig = null;       // Datum der eben gespeicherten Ablesung
  const aus = { zaehler: 'strom', art: 'monate', jahr: null, gewaehlt: null };

  const finde = (datum) => S.ablesungen.find((a) => a.datum === datum);
  const leer = () => ({ datum: L.heuteIso(), auto: true, original: null, texte: {}, wechsel: {} });
  function ladeAblesung(a) {
    return { datum: a.datum, auto: false, original: a.datum, wechsel: { ...(a.wechsel || {}) },
      texte: Object.fromEntries(L.IDS.filter((i) => a[i] != null).map((i) => [i, zahl.format(a[i])])) };
  }
  function sichereEntwurf() { merke('entwurf', entwurf && { ...entwurf, am: L.heuteIso() }); }
  function starteEntwurf() {
    const alt = hole('entwurf');
    const heute = L.heuteIso();
    if (alt && alt.am === heute && Object.values(alt.texte || {}).some(Boolean)) entwurf = alt;
    else { entwurf = leer(); if (finde(heute)) fertig = heute; }
  }

  // ---------- Rueckfrage-Fenster ----------
  function fenster(bauen) {
    const d = el('dialog');
    const zu = () => { d.close(); d.remove(); };
    d.addEventListener('cancel', () => setTimeout(() => d.remove()));
    d.append(el('div', { class: 'dialog' }, bauen(zu)));
    document.body.append(d);
    d.showModal();
    return d;
  }

  // ---------- Texte zur Pruefung ----------
  function pruefeFeld(id) {
    const wert = L.leseStand(entwurf.texte[id]);
    if (wert === null) return { wert };
    if (Number.isNaN(wert)) return { wert, sperrt: true, text: 'Bitte nur Ziffern eintragen.' };
    const basis = S.ablesungen.filter((a) => a.datum !== entwurf.original);
    const w = entwurf.wechsel[id];
    const e = L.pruefe(basis, entwurf.datum, id, wert, w);
    const z = Z[id];
    const letzter = e.vor && `${zahl.format(e.vor.stand)} (${datIso(e.vor.datum, 'kurz')})`;
    const p = { wert, e };
    if (w) {
      if (wert < w.neu || w.alt < e.vor.stand) return { ...p, sperrt: true, text: 'Die Angaben zum Zählerwechsel passen nicht zu diesem Stand.' };
      p.gut = `Zähler getauscht. Verbrauch: ${zahl.format(e.menge)} ${z.einheit}`;
    } else if (e.art === 'ok') {
      const u = e.erwartet;
      p.gut = `${zahl.format(e.menge)} ${z.einheit} in ${tageText(e.tage)}` + (u && u.oben > u.unten ? `, üblich sind ${zahl.format(u.unten)} bis ${zahl.format(u.oben)}` : '');
    } else if (e.art === 'erster') p.gut = 'Erste Ablesung';
    else if (e.art === 'niedriger') { p.sperrt = true; p.text = `Das ist weniger als beim letzten Mal: ${letzter}. Ein Zähler läuft nicht rückwärts.`; }
    else if (e.art === 'hoeherAlsSpaeter') { p.sperrt = true; p.text = `Das ist mehr als bei der späteren Ablesung: ${zahl.format(e.nach.stand)} (${datIso(e.nach.datum, 'kurz')}). Stimmt das Datum?`; }
    else if (e.art === 'zuviel') p.text = `Das wären ${zahl.format(e.menge)} ${z.einheit} in ${tageText(e.tage)}, viel mehr als sonst (${zahl.format(e.erwartet.unten)} bis ${zahl.format(e.erwartet.oben)}).`;
    else p.text = `Das wären nur ${zahl.format(e.menge)} ${z.einheit} in ${tageText(e.tage)}, viel weniger als sonst (${zahl.format(e.erwartet.unten)} bis ${zahl.format(e.erwartet.oben)}).`;
    if (e.feld) p.text += ` Ist das vielleicht der Stand vom ${Z[e.feld].name}zähler?`;
    else if (e.grund === 'komma') p.text += ' Hast du eine rote Ziffer mitgetippt?';
    else if (e.grund === 'dreher') p.text += ' Sind zwei Ziffern vertauscht?';
    return p;
  }

  // ---------- Eintragen ----------
  function seiteEintragen() {
    const heute = L.heuteIso();
    if (entwurf.auto && entwurf.datum !== heute) entwurf.datum = heute;
    if (fertig && finde(fertig)) return seiteFertig(finde(fertig));
    fertig = null;

    const meldungen = {};
    function zeigeMeldung(id, streng) {
      const m = meldungen[id], p = pruefeFeld(id);
      m.className = 'meldung';
      m.textContent = '';
      if (p.wert === null) return;
      if (p.gut) { m.textContent = '✓ ' + p.gut; m.classList.add('gut'); }
      // Waehrend des Tippens ist die Zahl noch unvollstaendig: erst beim Verlassen des Feldes warnen
      else if (streng) { m.textContent = '⚠ ' + p.text; m.classList.add('warn'); }
    }
    const alle = S.ablesungen.filter((a) => a.datum !== entwurf.original);
    const felder = L.ZAEHLER.map((z, i) => {
      const letzter = alle.filter((a) => a[z.id] != null && a.datum < entwurf.datum).pop();
      const eingabe = el('input', { id: 'feld-' + z.id, type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: i < 2 ? 'next' : 'done', maxlength: 12,
        'aria-describedby': 'meldung-' + z.id, placeholder: '·'.repeat(letzter ? String(letzter[z.id]).length : 5), value: entwurf.texte[z.id] || '',
        oninput: (e) => { entwurf.texte[z.id] = e.target.value; delete entwurf.wechsel[z.id]; sichereEntwurf(); zeigeMeldung(z.id, false); },
        onblur: () => zeigeMeldung(z.id, true),
        onkeydown: (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (i < 2) document.getElementById('feld-' + L.IDS[i + 1]).focus(); else e.target.blur();
        } });
      meldungen[z.id] = el('p', { class: 'meldung', id: 'meldung-' + z.id, role: 'status' });
      const karte = el('section', { class: 'karte' },
        el('div', { class: 'zaehlerkopf' }, symbol(z.id), el('h2', null, el('label', { for: 'feld-' + z.id }, z.name)),
          letzter && el('div', { class: 'letzter' }, 'zuletzt am ' + datIso(letzter.datum, 'kurz'), el('b', null, zahl.format(letzter[z.id])))),
        el('div', { class: 'werk' }, eingabe, el('span', null, z.einheit)), meldungen[z.id]);
      if (entwurf.texte[z.id]) zeigeMeldung(z.id, true);
      return karte;
    });

    const datumFeld = el('input', { type: 'date', max: heute, value: entwurf.datum, 'aria-label': 'Datum der Ablesung',
      onchange: (e) => {
        const neu = e.target.value;
        if (!L.istDatum(neu) || neu > heute) { e.target.value = entwurf.datum; return; }
        const da = finde(neu);
        if (da && !entwurf.original && !Object.values(entwurf.texte).some(Boolean)) entwurf = ladeAblesung(da);
        else { entwurf.datum = neu; entwurf.auto = neu === heute && !entwurf.original; entwurf.wechsel = {}; }
        sichereEntwurf();
        zeichne();
      } });
    const aendert = entwurf.original;
    return [
      el('h1', null, aendert ? 'Ablesung ändern' : 'Was steht auf den Zählern?'),
      el('div', { class: 'datum' }, el('div', null,
        el('strong', null, entwurf.datum === heute ? 'Heute' : 'Am'),
        el('span', { class: 'leise' }, datIso(entwurf.datum, 'tag').split(',')[0])), datumFeld),
      finde(entwurf.datum) && entwurf.datum !== aendert &&
        el('p', { class: 'meldung warn' }, '⚠ Für diesen Tag gibt es schon eine Ablesung. Sie wird beim Speichern ersetzt.'),
      ...felder,
      el('button', { class: 'knopf haupt', onclick: speichern }, aendert ? 'Änderung speichern' : 'Speichern'),
      aendert && el('button', { class: 'knopf', onclick: () => { entwurf = leer(); sichereEntwurf(); gehe('verlauf'); } }, 'Abbrechen'),
      aendert && el('button', { class: 'knopf gefahr', onclick: loeschen }, 'Diese Ablesung löschen'),
    ];
  }

  function loeschen() {
    const datum = entwurf.original;
    fenster((zu) => [
      el('h2', null, `Ablesung vom ${datIso(datum, 'lang')} löschen?`),
      el('button', { class: 'knopf haupt', onclick: zu }, 'Nein, behalten'),
      el('button', { class: 'knopf gefahr', onclick: () => {
        zu();
        S.aendere([{ art: 'loeschen', datum }]);
        entwurf = leer(); sichereEntwurf(); fertig = null; gehe('verlauf');
      } }, 'Ja, löschen'),
    ]);
  }

  function speichern() {
    if (document.activeElement) document.activeElement.blur();
    const p = L.IDS.map((id) => ({ id, ...pruefeFeld(id) }));
    const fehlt = p.filter((x) => x.wert === null), probleme = p.filter((x) => x.text);
    if (fehlt.length === 3) {
      fenster((zu) => [el('h2', null, 'Es ist noch nichts eingetragen.'), el('button', { class: 'knopf haupt', onclick: zu }, 'Eintragen')]);
      return;
    }
    if (!probleme.length && !fehlt.length) return sichern(p);
    const gesperrt = probleme.some((x) => x.sperrt);
    fenster((zu) => [
      el('h2', null, probleme.length ? 'Bitte schau noch einmal nach' : 'Fehlt noch etwas?'),
      ...probleme.map((x) => el('div', { class: 'problem' },
        el('strong', null, `${Z[x.id].name}: ${entwurf.texte[x.id]}`), el('span', null, x.text),
        x.e && x.e.vorschlag != null && el('button', { class: 'knopf', onclick: () => {
          entwurf.texte[x.id] = zahl.format(x.e.vorschlag); sichereEntwurf(); zu(); zeichne(false);
        } }, `${zahl.format(x.e.vorschlag)} übernehmen`),
        x.e && x.e.art === 'niedriger' && el('button', { class: 'textknopf', onclick: () => { zu(); wechseln(x); } }, 'Der Zähler wurde ausgetauscht'))),
      fehlt.length > 0 && el('p', null, `Nicht eingetragen: ${fehlt.map((x) => Z[x.id].name).join(' und ')}.`),
      el('button', { class: 'knopf haupt', onclick: () => { zu(); document.getElementById('feld-' + (probleme[0] || fehlt[0]).id).focus(); } }, probleme.length ? 'Wert ändern' : 'Nachtragen'),
      !gesperrt && el('button', { class: 'knopf', onclick: () => { zu(); sichern(p); } }, probleme.length ? 'Stimmt so, speichern' : 'Trotzdem speichern'),
    ]);
  }

  function wechseln(x) {
    const z = Z[x.id], vor = x.e.vor.stand;
    const alt = el('input', { inputmode: 'numeric', value: zahl.format(vor) });
    const neu = el('input', { inputmode: 'numeric', value: '0' });
    const meldung = el('p', { class: 'meldung warn', hidden: true, role: 'alert' });
    fenster((zu) => [
      el('h2', null, `${z.name}zähler ausgetauscht`),
      el('p', { class: 'leise' }, 'Die Zahlen stehen meist auf dem Zettel vom Monteur. Wenn du sie nicht weißt, lass sie einfach so stehen.'),
      el('label', { class: 'feld' }, 'Letzter Stand vom alten Zähler', alt),
      el('label', { class: 'feld' }, 'Anfangsstand vom neuen Zähler', neu),
      meldung,
      el('button', { class: 'knopf haupt', onclick: () => {
        const a = L.leseStand(alt.value), n = L.leseStand(neu.value);
        const fehler = !(a >= vor) || a === null ? `Der alte Zähler stand schon auf ${zahl.format(vor)}.`
          : !(n <= x.wert) || n === null ? `Der Anfangsstand darf nicht höher sein als ${zahl.format(x.wert)}.` : null;
        if (fehler) { meldung.textContent = '⚠ ' + fehler; meldung.hidden = false; return; }
        entwurf.wechsel[x.id] = { alt: a, neu: n };
        sichereEntwurf(); zu(); zeichne(false);
      } }, 'Übernehmen'),
      el('button', { class: 'knopf', onclick: zu }, 'Abbrechen'),
    ]);
  }

  function sichern(p) {
    const vorher = entwurf.original && finde(entwurf.original);
    const a = { datum: entwurf.datum };
    for (const x of p) a[x.id] = x.wert;
    if (vorher && vorher.notiz) a.notiz = vorher.notiz;
    const w = Object.fromEntries(Object.entries(entwurf.wechsel).filter(([id]) => a[id] != null));
    if (Object.keys(w).length) a.wechsel = w;
    const ae = [];
    if (entwurf.original && entwurf.original !== a.datum) ae.push({ art: 'loeschen', datum: entwurf.original });
    ae.push({ art: 'setzen', ablesung: a });
    entwurf = leer(); sichereEntwurf();
    fertig = a.datum;
    S.aendere(ae);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    zeichne(true);
  }

  function seiteFertig(a) {
    const liste = S.ablesungen;
    return [
      el('h1', null, a.datum === L.heuteIso() ? 'Für heute ist alles eingetragen' : 'Gespeichert'),
      el('section', { class: 'karte' },
        el('p', null, el('strong', null, datIso(a.datum, 'tag'))),
        ...L.ZAEHLER.map((z) => {
          if (a[z.id] == null) return el('div', { class: 'ergebnis' }, symbol(z.id), el('span', null, z.name), el('b', null, '–'));
          const e = L.pruefe(liste.filter((x) => x.datum !== a.datum), a.datum, z.id, a[z.id], a.wechsel && a.wechsel[z.id]);
          const u = e.erwartet;
          return el('div', { class: 'ergebnis' }, symbol(z.id), el('span', null, z.name), el('b', null, zahl.format(a[z.id])),
            e.menge != null && el('span', { class: 'leise' }, `+${zahl.format(e.menge)} ${z.einheit} in ${tageText(e.tage)}` +
              (u && u.oben > u.unten ? (e.menge > u.oben ? ', mehr als üblich' : e.menge < u.unten ? ', weniger als üblich' : ', so wie üblich') : '')));
        })),
      el('button', { class: 'knopf haupt', onclick: () => gehe('auswertung') }, 'Verbrauch ansehen'),
      el('button', { class: 'knopf', onclick: () => { entwurf = ladeAblesung(a); fertig = null; sichereEntwurf(); zeichne(true); } }, 'Werte korrigieren'),
      el('button', { class: 'knopf', onclick: () => { fertig = null; entwurf = leer(); if (finde(entwurf.datum)) { entwurf.datum = L.isoVon(L.tagVon(entwurf.datum) - 1); entwurf.auto = false; } zeichne(true); } }, 'Anderen Tag nachtragen'),
    ];
  }

  // ---------- Auswertung ----------
  function wahl(name, optionen, aktuell, beiWahl) {
    return el('div', { class: 'wahl', role: 'group', 'aria-label': name }, optionen.map(([id, text, sym]) =>
      el('button', { 'aria-pressed': String(id === aktuell), onclick: () => beiWahl(id) }, sym && symbol(sym), text)));
  }
  const mitEinheit = (w, z) => `${zahl.format(w)} ${z.einheit}`;
  function vergleichText(ist, soll, womit) {
    const d = Math.round(ist) - Math.round(soll);
    const proz = soll > 0 ? Math.round(Math.abs(ist - soll) / soll * 100) : 0;
    return d === 0 ? `genauso viel wie ${womit}` : `${zahl.format(Math.abs(d))} ${d > 0 ? 'mehr' : 'weniger'} als ${womit} (${d > 0 ? '+' : '−'}${proz}\u00a0%)`;
  }

  function seiteAuswertung() {
    const z = Z[aus.zaehler], punkte = L.reihe(S.ablesungen, z.id);
    const kopf = [el('h1', null, 'Verbrauch'),
      wahl('Zähler', L.ZAEHLER.map((x) => [x.id, x.name, x.id]), aus.zaehler, (id) => { aus.zaehler = id; zeichne(false); })];
    if (punkte.length < 2) return [...kopf, el('p', null, 'Sobald es zwei Ablesungen gibt, siehst du hier den Verbrauch.')];

    const jahre = L.jahre(punkte), letzterTag = punkte[punkte.length - 1].tag;
    const juengstes = jahre[jahre.length - 1].jahr;
    if (!aus.jahr) aus.jahr = juengstes;
    const js = L.jahresstand(punkte);

    const teil = (x) => (x.abStart && x.bisEnde ? '' : !x.abStart ? ` (ab ${dat(x.von, 'kurz')})` : ` (bis ${dat(x.bis, 'kurz')})`);
    let daten, legende = null, tabelle, hinweis = null, blaettern = null, titel;
    if (aus.art === 'monate') {
      const m = L.monate(punkte, aus.jahr), v = L.monate(punkte, aus.jahr - 1);
      const hatVorjahr = v.some(Boolean);
      titel = `${z.name}verbrauch ${aus.jahr} nach Monaten`;
      daten = m.map((x, i) => {
        const name = dat(L.monatsTag(aus.jahr, i), 'monat'), vj = v[i] && v[i].abStart ? v[i].wert : null;
        return { marke: dat(L.monatsTag(aus.jahr, i), 'mini').slice(0, 1), wert: x && x.wert, vergleich: vj,
          titel: `${name} ${aus.jahr}` + (x ? teil(x) : ''), haupt: x ? mitEinheit(x.wert, z) : 'noch keine Werte',
          neben: vj == null ? '' : x && x.abStart && x.bisEnde ? vergleichText(x.wert, vj, aus.jahr - 1) : `${aus.jahr - 1} im ganzen Monat: ${mitEinheit(vj, z)}`,
          zeile: [name, x ? zahl.format(x.wert) : '–', vj == null ? '–' : zahl.format(vj)] };
      });
      if (hatVorjahr) legende = [[z.id, String(aus.jahr)], ['vergleich', String(aus.jahr - 1)]];
      tabelle = ['Monat', String(aus.jahr), String(aus.jahr - 1)];
      hinweis = 'Zwischen zwei Ablesungen ist der Verbrauch gleichmäßig auf die Tage verteilt.';
      const zuJahr = (j) => { aus.jahr = j; aus.gewaehlt = null; zeichne(false); };
      blaettern = el('div', { class: 'blaettern' },
        el('button', { 'aria-label': 'Jahr zurück', disabled: aus.jahr <= jahre[0].jahr, onclick: () => zuJahr(aus.jahr - 1) }, '‹'),
        el('h2', null, String(aus.jahr)),
        el('button', { 'aria-label': 'Jahr vor', disabled: aus.jahr >= juengstes, onclick: () => zuJahr(aus.jahr + 1) }, '›'));
    } else if (aus.art === 'jahre') {
      titel = `${z.name}verbrauch nach Jahren`;
      daten = jahre.map((x, i) => {
        const prognose = js && js.jahr === x.jahr ? js.prognose : null;
        const vor = jahre[i - 1];
        return { marke: String(x.jahr), wert: x.wert, prognose, beschriftung: zahl.format(x.wert),
          titel: `${x.jahr}${teil(x)}`, haupt: mitEinheit(x.wert, z),
          neben: prognose ? `bis Jahresende voraussichtlich ${mitEinheit(prognose, z)}` : vor && vor.abStart && x.bisEnde ? vergleichText(x.wert, vor.wert, vor.jahr) : '',
          zeile: [`${x.jahr}${teil(x)}`, zahl.format(x.wert), prognose ? zahl.format(prognose) : ''] };
      });
      const p = daten.some((d) => d.prognose > d.wert);
      if (p) legende = [[z.id, 'verbraucht'], [z.id + ' prognose', 'voraussichtlich bis Jahresende']];
      tabelle = ['Jahr', z.einheit, 'voraussichtlich'];
      if (!jahre[0].abStart) hinweis = `${jahre[0].jahr} zählt erst ab dem ${dat(jahre[0].von, 'lang')}.`;
    } else {
      titel = `${z.name}verbrauch pro Woche`;
      const alle = L.wochenGlatt(punkte), w = alle.slice(-16);
      let monat = '';
      daten = w.map((x) => {
        const m = dat(x.bis, 'mini').replace('.', ''), marke = m === monat ? '' : m;
        monat = m;
        return { marke, wert: x.proWoche, titel: `${dat(x.von, 'kurz')} bis ${dat(x.bis, 'kurz')}`,
          haupt: `${mitEinheit(x.menge, z)} in ${tageText(x.tage)}`, neben: x.tage === 7 ? '' : `entspricht ${zahl1.format(x.proWoche)} ${z.einheit} pro Woche`,
          zeile: [`${dat(x.von, 'kurz')} – ${dat(x.bis, 'kurz')}`, zahl.format(x.menge), zahl1.format(x.proWoche)] };
      });
      tabelle = ['Zeitraum', z.einheit, 'pro Woche'];
      hinweis = 'Die letzten 16 Ablesungen, umgerechnet auf je 7 Tage.';
    }
    const letzte = daten.reduce((g, d, i) => (d.wert != null ? i : g), 0);
    if (aus.gewaehlt == null || aus.gewaehlt >= daten.length) aus.gewaehlt = letzte;

    const flaeche = el('div'), anzeige = el('div', { class: 'ablesung', 'aria-live': 'polite' });
    function malen() {
      const d = daten[aus.gewaehlt];
      anzeige.replaceChildren(el('p', { class: 'leise' }, d.titel), el('p', null, el('b', null, d.haupt)), d.neben ? el('p', { class: 'leise' }, d.neben) : '');
      window.Diagramm.zeichne(flaeche, { titel, farbe: z.id, gewaehlt: aus.gewaehlt,
        daten: daten.map((x) => ({ ...x, text: `${x.titel}: ${x.haupt}${x.neben ? ', ' + x.neben : ''}` })),
        beiWahl: (i) => {
          aus.gewaehlt = i; malen();
          const ziel = flaeche.querySelectorAll('.treffer')[i];
          if (ziel) ziel.focus({ preventScroll: true });
        } });
    }
    nachZeichnen = malen;

    return [...kopf,
      js && el('section', { class: 'karte' },
        el('p', { class: 'leise' }, `${js.jahr} bisher, bis ${dat(js.ende, 'kurz')}`),
        el('p', { class: 'gross' }, zahl.format(js.bisher), ' ', el('small', null, z.einheit)),
        js.vorjahr != null && el('p', null, vergleichText(js.bisher, js.vorjahr, `${js.jahr - 1} zur selben Zeit`)),
        js.prognose != null && js.prognose > js.bisher && el('p', { class: 'leise' }, `Bis Jahresende voraussichtlich ${mitEinheit(js.prognose, z)}`)),
      wahl('Zeitraum', [['wochen', 'Wochen'], ['monate', 'Monate'], ['jahre', 'Jahre']], aus.art, (a) => { aus.art = a; aus.gewaehlt = null; zeichne(false); }),
      el('section', { class: 'karte' }, blaettern, anzeige, flaeche,
        legende && el('div', { class: 'legende' }, legende.map(([f, t]) => el('span', null, el('i', { class: 'f-' + f }), t))),
        hinweis && el('p', { class: 'leise' }, hinweis),
        el('details', null, el('summary', null, 'Als Tabelle'),
          el('table', null, el('thead', null, el('tr', null, tabelle.map((t) => el('th', { scope: 'col' }, t)))),
            el('tbody', null, daten.map((d) => el('tr', null, d.zeile.map((t) => el('td', null, t)))))))),
    ];
  }

  // ---------- Verlauf ----------
  function seiteVerlauf() {
    const liste = S.ablesungen, menge = {};
    for (const id of L.IDS) {
      const p = L.reihe(liste, id);
      p.forEach((x, i) => { if (i) menge[x.datum + id] = x.kum - p[i - 1].kum; });
    }
    const jahre = new Map();
    for (const a of liste.slice().reverse()) {
      const j = a.datum.slice(0, 4);
      if (!jahre.has(j)) jahre.set(j, []);
      jahre.get(j).push(a);
    }
    const zeile = (a) => el('button', { class: 'zeile', 'aria-label': `Ablesung vom ${datIso(a.datum, 'lang')} ändern`,
      onclick: () => { entwurf = ladeAblesung(a); fertig = null; sichereEntwurf(); gehe('eintragen'); } },
      el('span', null, datIso(a.datum, 'kurz')),
      L.IDS.map((id) => el('span', null, a[id] == null ? '–' : zahl.format(a[id]), el('small', null, menge[a.datum + id] == null ? '' : '+' + zahl.format(menge[a.datum + id])))),
      a.notiz && el('small', { class: 'notiz' }, a.notiz));
    return [
      el('h1', null, 'Alle Ablesungen'),
      el('p', { class: 'leise' }, `${liste.length} Ablesungen. Zum Korrigieren einfach antippen.`),
      ...[...jahre].map(([j, as], i) => {
        const d = el('details', { class: 'karte', open: i === 0 }, el('summary', null, j, el('span', { class: 'leise' }, `${as.length} Ablesungen`)));
        const fuellen = () => { if (!d.querySelector('.titel')) d.append(el('div', null, el('div', { class: 'zeile titel' }, el('span', null, 'Tag'), L.ZAEHLER.map((z) => el('span', null, z.name))), as.map(zeile))); };
        if (i === 0) fuellen(); else d.addEventListener('toggle', fuellen);
        return d;
      }),
      el('button', { class: 'knopf', onclick: exportieren }, 'Als Excel-Datei sichern'),
      !alsApp && el('button', { class: 'knopf', onclick: () => fenster((zu) => [...anleitung(), el('button', { class: 'knopf', onclick: zu }, 'Schließen')]) }, 'App auf den Startbildschirm legen'),
    ];
  }

  async function exportieren() {
    const liste = S.ablesungen;
    const kum = Object.fromEntries(L.IDS.map((id) => [id, L.reihe(liste, id)]));
    const mengen = {};
    for (const id of L.IDS) kum[id].forEach((x, i) => { if (i) mengen[x.datum + id] = x.kum - kum[id][i - 1].kum; });
    const jahre = L.jahre(kum.strom).map((j) => j.jahr);
    const datei = window.Excel.mappe([
      { name: 'Ablesungen', breiten: [12, 12, 14, 12, 14, 12, 14, 26],
        zeilen: [['Datum', ...L.ZAEHLER.flatMap((z) => [`${z.name} ${z.einheit}`, 'Verbrauch']), 'Notiz'],
          ...liste.map((a) => [{ tag: L.tagVon(a.datum) }, ...L.IDS.flatMap((id) => [a[id], mengen[a.datum + id]]), a.notiz || null])] },
      { name: 'Jahresverbrauch', breiten: [24, 12, 12, 12],
        zeilen: [['Jahr', ...L.ZAEHLER.map((z) => `${z.name} ${z.einheit}`)],
          ...jahre.map((j) => {
            const x = L.jahre(kum.strom).find((y) => y.jahr === j);
            return [String(j) + (x.abStart ? '' : ` (ab ${dat(x.von, 'kurz')})`) + (x.bisEnde ? '' : ` (bis ${dat(x.bis, 'kurz')})`),
              ...L.IDS.map((id) => { const y = L.jahre(kum[id]).find((k) => k.jahr === j); return y ? Math.round(y.wert) : null; })];
          })] },
    ]);
    const name = `Zählerstände ${L.heuteIso()}.xlsx`;
    const f = new File([datei], name, { type: datei.type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(datei);
    const a = el('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // ---------- Startbildschirm, Gruss, Zugang ----------
  function anleitung() {
    const kopf = el('h2', null, 'App auf den Startbildschirm legen');
    if (installieren) {
      return [kopf, el('p', null, 'Dann öffnest du sie wie jede andere App.'),
        el('button', { class: 'knopf haupt', onclick: async () => { const e = installieren; installieren = null; e.prompt(); await e.userChoice; document.querySelectorAll('dialog').forEach((d) => { d.close(); d.remove(); }); gruss = null; zeichne(true); } }, 'Jetzt hinzufügen')];
    }
    const schritte = istIOS
      ? ['Tippe auf das Teilen-Symbol: ein Quadrat mit einem Pfeil nach oben. Siehst du es nicht, tippe zuerst auf die drei Punkte.', 'Wische in der Liste nach unten und tippe auf „Zum Home-Bildschirm“.', 'Tippe oben rechts auf „Hinzufügen“.']
      : ['Tippe im Browser auf das Menü, meist drei Punkte oder drei Striche.', 'Tippe auf „Zum Startbildschirm hinzufügen“ oder „App installieren“.', 'Bestätige mit „Hinzufügen“ oder „Installieren“.'];
    return [kopf, el('ol', { class: 'schritte' }, schritte.map((t) => el('li', null, t)))];
  }
  function bildSaeulen() { return el('img', { class: 'saeulen', src: 'icons/icon-180.png', alt: '' }); }
  let gruss = null;      // 'hallo' | 'anleitung' | null
  function seiteGruss() {
    const n = S.ablesungen.length;
    const ende = () => { gruss = null; merke('begruesst', true); zeichne(true); };
    if (gruss === 'hallo') {
      const start = n && S.ablesungen[0].datum;
      return [bildSaeulen(), el('h1', null, 'Hallo Papa!'),
        el('p', null, S.gruss || 'Diese App ist für dich. Ab jetzt trägst du hier ein, was auf deinen Zählern steht.'),
        el('p', null, n ? `Deine ${n} Ablesungen seit ${dat(L.tagVon(start), 'monat')} ${start.slice(0, 4)} sind schon drin.` : S.status.art === 'laedt' ? 'Deine bisherigen Ablesungen werden geholt …' : ''),
        el('button', { class: 'knopf haupt', onclick: () => { if (alsApp) ende(); else { gruss = 'anleitung'; zeichne(true); } } }, 'Los geht’s')];
    }
    return [...anleitung(), el('button', { class: installieren ? 'knopf' : 'knopf haupt', onclick: ende }, installieren ? 'Später' : 'Weiter zur App')];
  }
  function linkEingeben() {
    const feld = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const meldung = el('p', { class: 'meldung warn', hidden: true, role: 'alert' });
    fenster((zu) => [
      el('h2', null, 'Neuen Link einfügen'),
      el('label', { class: 'feld' }, 'Link aus der Nachricht', feld), meldung,
      el('button', { class: 'knopf haupt', onclick: () => {
        const z = S.ausLink(feld.value.trim());
        if (!z) { meldung.textContent = '⚠ Das ist nicht der vollständige Link. Bitte noch einmal kopieren.'; meldung.hidden = false; return; }
        S.setzeZugang(z); zu(); start();
      } }, 'Übernehmen'),
      el('button', { class: 'knopf', onclick: zu }, 'Abbrechen'),
    ]);
  }
  function seiteOhneZugang() {
    return [bildSaeulen(), el('h1', null, 'Fast geschafft'),
      el('p', null, 'Scanne den QR-Code auf deiner Karte mit der Kamera. Dann öffnet sich hier deine App.'),
      el('button', { class: 'textknopf', onclick: linkEingeben }, 'Ich habe einen Link bekommen')];
  }
  function banner() {
    const s = S.status;
    if (s.art === 'zugang') {
      return el('div', { class: 'banner', role: 'alert' }, el('strong', null, 'Der Zugang funktioniert nicht mehr.'),
        el('span', null, 'Deine Eingaben bleiben auf dem Handy gespeichert. Du brauchst einen neuen Link.'),
        el('button', { class: 'textknopf', onclick: linkEingeben }, 'Neuen Link einfügen'));
    }
    if (s.art === 'fehler') {
      return el('div', { class: 'banner', role: 'alert' }, el('strong', null, 'Das Übertragen hat nicht geklappt.'),
        el('span', null, `Deine Eingaben bleiben auf dem Handy gespeichert. ${s.text || ''}`),
        el('button', { class: 'textknopf', onclick: () => S.abgleich() }, 'Noch einmal versuchen'));
    }
    return null;
  }
  function statusText() {
    const n = S.wartend, s = S.status.art;
    if (s === 'laedt') return n ? 'Wird gespeichert …' : 'Wird geladen …';
    if (n) return (n === 1 ? '1 Eintrag wartet' : `${n} Einträge warten`) + ' auf Internet';
    return s === 'gespeichert' ? '✓ Alles gespeichert' : s === 'offline' ? 'Ohne Internet' : '';
  }

  // ---------- Zeichnen ----------
  let nachZeichnen = null;
  const statusFeld = el('button', { class: 'status', onclick: () => S.abgleich() });
  const bannerPlatz = el('div');
  function zeigeStatus() {
    statusFeld.textContent = statusText();
    statusFeld.classList.toggle('wartet', S.wartend > 0 && S.status.art !== 'laedt');
    const b = banner();
    bannerPlatz.replaceChildren(...(b ? [b] : []));
    bannerPlatz.hidden = !b;
  }
  function gehe(wohin) { ansicht = wohin; zeichne(true); }

  function zeichne(nachOben) {
    nachZeichnen = null;
    if (!S.zugang) { wurzel.replaceChildren(el('main', { class: 'allein gruss' }, seiteOhneZugang())); return; }
    if (gruss) { wurzel.replaceChildren(el('main', { class: 'allein gruss' }, seiteGruss())); return; }
    if (!entwurf) starteEntwurf();
    zeigeStatus();
    const geladen = S.geladen || S.ablesungen.length;
    const inhalt = !geladen && ['zugang', 'fehler'].includes(S.status.art) ? [] : !geladen ? [el('h1', null, 'Einen Moment …'), el('p', null, S.status.art === 'offline' ? 'Zum ersten Laden braucht die App Internet.' : 'Deine Ablesungen werden geholt.')]
      : ansicht === 'eintragen' ? seiteEintragen() : ansicht === 'auswertung' ? seiteAuswertung() : seiteVerlauf();
    const knopf = (id, text, sym) => el('button', { 'aria-current': ansicht === id ? 'page' : null, onclick: () => gehe(id) }, symbol(sym), text);
    wurzel.replaceChildren(
      el('main', null, el('div', { class: 'kopf' }, el('span', { class: 'leise' }, 'Zählerstände'), statusFeld), bannerPlatz, inhalt.filter(Boolean)),
      el('nav', { 'aria-label': 'Bereiche' }, el('div', null, knopf('eintragen', 'Eintragen', 'stift'), knopf('auswertung', 'Verbrauch', 'balken'), knopf('verlauf', 'Verlauf', 'liste'))));
    if (nachZeichnen) nachZeichnen();
    if (nachOben) window.scrollTo(0, 0);
  }

  // Kommen neue Daten an, wird nur neu gezeichnet, wenn gerade niemand tippt
  let letzte = '';
  S.beiAenderung(() => {
    if (!S.zugang) return;
    const jetzt = JSON.stringify(S.ablesungen) + S.geladen;
    const neu = jetzt !== letzte;
    letzte = jetzt;
    const tippt = document.activeElement && document.activeElement.tagName === 'INPUT';
    if (gruss || (neu && !tippt) || (!S.geladen && !tippt)) { if (neu && entwurf && !Object.values(entwurf.texte).some(Boolean)) entwurf = null; zeichne(); } else zeigeStatus();
  });
  let breite = innerWidth;
  window.addEventListener('resize', () => { if (innerWidth !== breite) { breite = innerWidth; if (nachZeichnen) nachZeichnen(); } });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !S.zugang || gruss) return;
    if (entwurf && entwurf.auto && entwurf.datum !== L.heuteIso()) { fertig = null; entwurf = null; zeichne(); }
  });

  function start() {
    if (S.zugang) {
      if (!hole('begruesst') && !(istIOS && alsApp)) gruss = 'hallo';
      // iPhone: Das Startsymbol merkt sich die aktuelle Adresse und hat einen eigenen, leeren Speicher.
      // Deshalb muss der Schluessel dort in der Adresse bleiben. Ueberall sonst verschwindet er.
      const url = location.pathname + (istIOS ? S.alsHash(S.zugang) : '');
      if (location.pathname + location.hash !== url) history.replaceState(null, '', url);
    }
    letzte = JSON.stringify(S.ablesungen) + S.geladen;
    zeichne(true);
    S.abgleich();
  }
  // Auf dem iPhone kein Manifest: dessen start_url wuerde die Adresse mit dem Schluessel ersetzen
  if (!istIOS) document.head.append(el('link', { rel: 'manifest', href: 'manifest.webmanifest' }));
  window.addEventListener('hashchange', () => { if (S.pruefeLink()) start(); });
  S.pruefeLink();
  start();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline-Betrieb nicht möglich:', e.message));
})();
