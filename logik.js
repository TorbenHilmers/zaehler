/* Reine Rechenlogik ohne Oberflaeche: Datum, Verbrauch, Pruefung, Zusammenfuehren. */
(function (global) {
  'use strict';

  const ZAEHLER = [
    { id: 'strom', name: 'Strom', einheit: 'kWh', spielraum: 15 },
    { id: 'gas', name: 'Gas', einheit: 'm³', spielraum: 12 },
    { id: 'wasser', name: 'Wasser', einheit: 'm³', spielraum: 2 },
  ];
  const IDS = ZAEHLER.map((z) => z.id);
  const TAG_MS = 864e5;

  // ---------- Datum: gerechnet wird mit ganzen Tagen seit 1970 ----------
  function tagVon(iso) {
    const [j, m, t] = iso.split('-').map(Number);
    return Date.UTC(j, m - 1, t) / TAG_MS;
  }
  function isoVon(tag) {
    return new Date(tag * TAG_MS).toISOString().slice(0, 10);
  }
  function heuteIso(jetzt) {
    const d = jetzt || new Date();
    const z = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
  }
  function istDatum(iso) {
    return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
      !isNaN(tagVon(iso)) && isoVon(tagVon(iso)) === iso;
  }

  // ---------- Eingabe ----------
  // Liefert eine ganze Zahl, null bei leerem Feld oder NaN bei Unlesbarem.
  // Nachkommastellen (rote Ziffern) fallen weg, wie in Papas Tabelle.
  function leseStand(text) {
    let s = String(text == null ? '' : text).replace(/\s/g, '');
    if (s === '') return null;
    if (s.includes(',')) {
      const teile = s.split(',');
      if (teile.length > 2 || !/^\d*$/.test(teile[1])) return NaN;
      s = teile[0];
    }
    if (/^\d+\.\d{1,2}$/.test(s)) s = s.split('.')[0];
    s = s.replace(/\./g, '');
    return /^\d{1,8}$/.test(s) ? Number(s) : NaN;
  }

  // ---------- Bestand und Aenderungen ----------
  function sortiert(liste) {
    return liste.slice().sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  }
  // Wendet wartende Aenderungen auf einen Stand an. Mehrfaches Anwenden schadet nicht.
  function anwenden(liste, aenderungen) {
    const map = new Map(liste.map((a) => [a.datum, a]));
    for (const ae of aenderungen) {
      if (ae.art === 'setzen') map.set(ae.ablesung.datum, ae.ablesung);
      else if (ae.art === 'loeschen') map.delete(ae.datum);
    }
    return sortiert([...map.values()]);
  }

  // ---------- Verbrauch ----------
  // Aufaddierter Verbrauch je Ablesung; ein Zaehlerwechsel wird herausgerechnet.
  function reihe(liste, id) {
    const punkte = [];
    let vor = null;
    for (const a of liste) {
      const stand = a[id];
      if (stand == null) continue;
      const tag = tagVon(a.datum);
      let kum = 0;
      if (vor) {
        const w = a.wechsel && a.wechsel[id];
        kum = vor.kum + (w ? (w.alt - vor.stand) + (stand - w.neu) : stand - vor.stand);
      }
      vor = { datum: a.datum, tag, stand, kum };
      punkte.push(vor);
    }
    return punkte;
  }
  function kumAm(punkte, tag) {
    if (!punkte.length || tag < punkte[0].tag || tag > punkte[punkte.length - 1].tag) return null;
    let lo = 0, hi = punkte.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (punkte[m].tag <= tag) lo = m; else hi = m;
    }
    const a = punkte[lo], b = punkte[hi];
    if (a.tag === b.tag) return a.kum;
    return a.kum + (b.kum - a.kum) * (tag - a.tag) / (b.tag - a.tag);
  }
  function verbrauch(punkte, von, bis) {
    const a = kumAm(punkte, von), b = kumAm(punkte, bis);
    return a == null || b == null ? null : b - a;
  }
  // Verbrauch in einem Zeitraum, notfalls auf den Teil mit Daten gekuerzt.
  function zeitraum(punkte, von, bis) {
    if (!punkte.length) return null;
    const erster = punkte[0].tag, letzter = punkte[punkte.length - 1].tag;
    const v = Math.max(von, erster), b = Math.min(bis, letzter);
    if (b <= v) return null;
    return { wert: verbrauch(punkte, v, b), von: v, bis: b, abStart: v === von, bisEnde: b === bis };
  }
  const monatsTag = (jahr, monat) => Date.UTC(jahr, monat, 1) / TAG_MS; // monat 0..12
  function monate(punkte, jahr) {
    return Array.from({ length: 12 }, (_, m) => zeitraum(punkte, monatsTag(jahr, m), monatsTag(jahr, m + 1)));
  }
  function jahrVon(tag) { return new Date(tag * TAG_MS).getUTCFullYear(); }
  function jahre(punkte) {
    if (punkte.length < 2) return [];
    const von = jahrVon(punkte[0].tag), bis = jahrVon(punkte[punkte.length - 1].tag);
    const aus = [];
    for (let j = von; j <= bis; j++) {
      const z = zeitraum(punkte, monatsTag(j, 0), monatsTag(j + 1, 0));
      if (z) aus.push(Object.assign({ jahr: j }, z));
    }
    return aus;
  }
  // Gleicher Kalendertag im Nachbarjahr (29.02. wird zum 28.02.)
  function verschobenesJahr(tag, um) {
    const d = new Date(tag * TAG_MS);
    const j = d.getUTCFullYear() + um, m = d.getUTCMonth();
    const letzter = new Date(Date.UTC(j, m + 1, 0)).getUTCDate();
    return Date.UTC(j, m, Math.min(d.getUTCDate(), letzter)) / TAG_MS;
  }
  // Dieses Jahr bis zur letzten Ablesung, Vorjahr bis zum selben Tag, Hochrechnung.
  function jahresstand(punkte) {
    if (punkte.length < 2) return null;
    const ende = punkte[punkte.length - 1].tag;
    const jahr = jahrVon(ende);
    const bisher = verbrauch(punkte, monatsTag(jahr, 0), ende);
    if (bisher == null || ende === monatsTag(jahr, 0)) return null;
    const vorjahr = verbrauch(punkte, monatsTag(jahr - 1, 0), verschobenesJahr(ende, -1));
    const reste = [];
    for (let k = 1; k <= 3; k++) {
      const r = verbrauch(punkte, verschobenesJahr(ende, -k), monatsTag(jahr - k + 1, 0));
      if (r != null) reste.push(r);
    }
    const rest = reste.length ? reste.reduce((s, r) => s + r, 0) / reste.length : null;
    return { jahr, ende, bisher, vorjahr, prognose: rest == null ? null : bisher + rest };
  }
  // Verbrauch zwischen je zwei Ablesungen, umgerechnet auf sieben Tage
  function wochen(punkte) {
    const aus = [];
    for (let i = 1; i < punkte.length; i++) {
      const a = punkte[i - 1], b = punkte[i], tage = b.tag - a.tag;
      aus.push({ von: a.tag, bis: b.tag, tage, menge: b.kum - a.kum, proWoche: (b.kum - a.kum) / tage * 7 });
    }
    return aus;
  }

  // Fuer das Diagramm: Abstaende unter vier Tagen zaehlen zur Woche davor,
  // sonst wuerde ein einzelner Tag auf eine ganze Woche hochgerechnet.
  function wochenGlatt(punkte) {
    const aus = [];
    for (const w of wochen(punkte)) {
      const vor = aus[aus.length - 1];
      if (w.tage < 4 && vor) {
        const menge = vor.menge + w.menge, tage = vor.tage + w.tage;
        aus[aus.length - 1] = { von: vor.von, bis: w.bis, tage, menge, proWoche: menge / tage * 7 };
      } else aus.push(w);
    }
    return aus;
  }

  // Durchschnitt jedes Monats aus allen anderen Jahren; angefangene Monate zaehlen nicht mit
  function monatsschnitt(punkte, ausserJahr) {
    const alle = jahre(punkte).filter((j) => j.jahr !== ausserJahr).map((j) => monate(punkte, j.jahr));
    return Array.from({ length: 12 }, (_, m) => {
      const w = alle.map((j) => j[m]).filter((x) => x && x.abStart && x.bisEnde).map((x) => x.wert);
      return w.length ? w.reduce((s, x) => s + x, 0) / w.length : null;
    });
  }
  // Aufaddierter Verbrauch ab dem 1. Januar, nur fuer Jahre, deren Anfang bekannt ist. t zaehlt die Tage ab Neujahr.
  function jahreslinien(punkte) {
    return jahre(punkte).filter((j) => j.abStart).map((j) => {
      const start = monatsTag(j.jahr, 0), basis = kumAm(punkte, start);
      const tage = [start, ...punkte.map((p) => p.tag).filter((t) => t > start && t < j.bis), j.bis];
      return { jahr: j.jahr, linie: tage.map((t) => ({ t: t - start, wert: kumAm(punkte, t) - basis })) };
    });
  }
  // Durchschnitt pro Tag in den letzten vier Wochen vor der juengsten Ablesung
  function proTag(punkte) {
    if (punkte.length < 2) return null;
    const ende = punkte[punkte.length - 1].tag, von = Math.max(punkte[0].tag, ende - 28);
    return ende - von < 7 ? null : verbrauch(punkte, von, ende) / (ende - von);
  }

  // ---------- Pruefung ----------
  const jahrestag = (tag) => tag - monatsTag(jahrVon(tag), 0);
  function median(s) {
    const n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }
  // Uebliche Tagesmengen zur selben Jahreszeit
  function ueblich(punkte, mitte) {
    const alle = wochen(punkte).filter((w) => w.tage >= 4 && w.menge >= 0)
      .map((w) => ({ rate: w.menge / w.tage, mitte: (w.von + w.bis) / 2 }));
    const nah = alle.filter((w) => {
      const d = Math.abs(jahrestag(Math.floor(w.mitte)) - jahrestag(Math.floor(mitte)));
      return Math.min(d, 365 - d) <= 30;
    });
    const s = (nah.length >= 8 ? nah : alle).map((w) => w.rate).sort((a, b) => a - b);
    if (s.length < 8) return null;
    return { min: s[0], max: s[s.length - 1], median: median(s),
      unten: s[Math.floor(s.length * 0.1)], oben: s[Math.ceil(s.length * 0.9) - 1] };
  }
  function grenzen(z, u, tage) {
    return {
      unten: Math.max(0, Math.floor(u.min * 0.7 * tage) - (tage < 4 ? z.spielraum : 1)),
      oben: Math.ceil(Math.max(u.max * 1.25, u.median * 1.6) * tage) + z.spielraum,
    };
  }
  /* Prueft einen Zaehlerstand gegen die Nachbarn und die uebliche Menge.
     Ergebnis: { art, vor, menge, tage, erwartet, vorschlag, feld }
     art: ok | erster | niedriger | hoeherAlsSpaeter | zuviel | zuwenig */
  function pruefe(liste, datum, id, wert, wechsel) {
    const z = ZAEHLER.find((x) => x.id === id);
    const rest = liste.filter((a) => a.datum !== datum);
    const punkte = reihe(rest, id);
    const tag = tagVon(datum);
    const vor = punkte.filter((p) => p.tag < tag).pop() || null;
    const nach = punkte.find((p) => p.tag > tag) || null;
    const nachWechsel = nach && rest.find((a) => a.datum === nach.datum).wechsel;
    const erg = { art: 'ok', vor, nach, menge: null, tage: null, erwartet: null, vorschlag: null, feld: null };

    if (nach && !(nachWechsel && nachWechsel[id]) && wert > nach.stand) erg.art = 'hoeherAlsSpaeter';
    if (!vor) {
      if (erg.art === 'ok') erg.art = 'erster';
      return erg;
    }
    const tage = tag - vor.tag;
    erg.tage = tage;
    erg.menge = wechsel ? (wechsel.alt - vor.stand) + (wert - wechsel.neu) : wert - vor.stand;
    const u = ueblich(punkte, (tag + vor.tag) / 2);
    const g = u && grenzen(z, u, tage);
    if (u) erg.erwartet = { unten: Math.round(u.unten * tage), oben: Math.round(u.oben * tage) };
    if (wechsel) return erg;

    if (wert < vor.stand) erg.art = 'niedriger';
    else if (erg.art === 'ok' && g && erg.menge > g.oben) erg.art = 'zuviel';
    else if (erg.art === 'ok' && g && erg.menge < g.unten) erg.art = 'zuwenig';

    if (erg.art !== 'ok' && g) {
      const passt = (n) => n >= vor.stand + g.unten && n <= vor.stand + g.oben && (!nach || n <= nach.stand);
      const ohneKomma = Math.floor(wert / 10);
      if (passt(ohneKomma)) {
        erg.vorschlag = ohneKomma;
        erg.grund = 'komma';
      } else {
        const s = String(wert), tausch = new Set();
        for (let i = 0; i < s.length - 1; i++) {
          const n = Number(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2));
          if (n !== wert && passt(n)) tausch.add(n);
        }
        if (tausch.size === 1) { erg.vorschlag = [...tausch][0]; erg.grund = 'dreher'; }
      }
      // Steht hier vielleicht der Stand eines anderen Zaehlers?
      for (const anderer of ZAEHLER) {
        if (anderer.id === id) continue;
        const q = reihe(rest, anderer.id).filter((p) => p.tag < tag).pop();
        const qu = q && ueblich(reihe(rest, anderer.id), (tag + q.tag) / 2);
        const qg = qu && grenzen(anderer, qu, tag - q.tag);
        if (qg && wert >= q.stand && wert <= q.stand + qg.oben) erg.feld = anderer.id;
      }
    }
    return erg;
  }

  // ---------- Datei ----------
  function pruefeDatei(d) {
    if (!d || !Array.isArray(d.ablesungen)) throw new Error('Datei hat keine Ablesungen');
    for (const a of d.ablesungen) {
      if (!istDatum(a.datum)) throw new Error('Ungültiges Datum in der Datei');
      for (const id of IDS) {
        if (a[id] != null && !(Number.isInteger(a[id]) && a[id] >= 0)) throw new Error('Ungültiger Stand in der Datei');
      }
    }
    return d;
  }
  // Eine Ablesung pro Zeile, damit Aenderungen auf GitHub gut lesbar sind
  function alsDatei(d) {
    const kopf = Object.keys(d).filter((k) => k !== 'ablesungen')
      .map((k) => ' ' + JSON.stringify(k) + ': ' + JSON.stringify(d[k]) + ',\n').join('');
    return '{\n' + kopf + ' "ablesungen": [\n' +
      d.ablesungen.map((a) => '  ' + JSON.stringify(a)).join(',\n') + '\n ]\n}\n';
  }

  global.Logik = { ZAEHLER, IDS, tagVon, isoVon, heuteIso, istDatum, leseStand, sortiert, anwenden, reihe, kumAm,
    verbrauch, monate, jahre, jahresstand, wochen, wochenGlatt, monatsschnitt, jahreslinien, proTag, jahrVon, monatsTag, verschobenesJahr, ueblich, pruefe, pruefeDatei, alsDatei };
})(typeof globalThis !== 'undefined' ? globalThis : this);
