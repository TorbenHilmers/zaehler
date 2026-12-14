/* Zugang, Zwischenspeicher auf dem Geraet und Abgleich mit dem privaten Daten-Repository. */
(function () {
  'use strict';
  const L = window.Logik;
  const DATEI = 'zaehlerstaende.json';
  const K = { zugang: 'za.zugang', gesehen: 'za.linkGesehen', stand: 'za.stand', warte: 'za.warteschlange' };

  const lokal = /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(location.hostname);
  const API = lokal ? location.origin + '/api' : 'https://api.github.com';

  function lies(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function schreib(k, w) { localStorage.setItem(k, JSON.stringify(w)); }

  let zugang = lies(K.zugang);
  let stand = lies(K.stand);           // { sha, kopf, ablesungen } wie zuletzt auf GitHub gesehen
  let warte = lies(K.warte) || [];     // noch nicht uebertragene Aenderungen
  let status = { art: 'bereit' };      // bereit | laedt | gespeichert | offline | zugang | fehler
  let laeuft = null, nochmal = false;
  const hoerer = [];
  const melde = (art, text) => { status = { art, text }; hoerer.forEach((f) => f()); };

  // ---------- Zugang aus dem QR-Code: …/#r=besitzer/repo&t=schluessel ----------
  function ausLink(text) {
    const i = String(text).indexOf('#');
    if (i < 0) return null;
    const p = new URLSearchParams(String(text).slice(i + 1));
    const r = p.get('r'), t = p.get('t');
    if (!/^[\w.-]+\/[\w.-]+$/.test(r || '') || !/^[\w-]{10,255}$/.test(t || '')) return null;
    return { r, t };
  }
  const alsHash = (z) => '#r=' + z.r + '&t=' + z.t;
  function setzeZugang(z) {
    if (zugang && zugang.r !== z.r) { stand = null; localStorage.removeItem(K.stand); }
    zugang = z;
    schreib(K.zugang, z);
    if (status.art === 'zugang') status = { art: 'bereit' };
  }
  // Ein Link zaehlt nur, wenn er neu ist. Sonst wuerde der alte Link im iPhone-Startsymbol
  // einen spaeter erneuerten Schluessel wieder ueberschreiben.
  function pruefeLink() {
    const z = ausLink(location.href);
    if (!z) return false;
    const hash = alsHash(z);
    if (!zugang || lies(K.gesehen) !== hash) { setzeZugang(z); schreib(K.gesehen, hash); return true; }
    return false;
  }

  // ---------- GitHub ----------
  const b64 = (text) => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };
  const vonB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

  async function ruf(methode, koerper) {
    const ab = new AbortController();
    const uhr = setTimeout(() => ab.abort(), 20000);
    try {
      return await fetch(`${API}/repos/${zugang.r}/contents/${DATEI}`, {
        method: methode, cache: 'no-store', signal: ab.signal, credentials: 'omit',
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + zugang.t },
        body: koerper ? JSON.stringify(koerper) : undefined,
      });
    } catch (e) {
      throw { art: 'offline' };
    } finally {
      clearTimeout(uhr);
    }
  }
  function fehlerZu(r) {
    if (r.status === 401 || r.status === 404 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') !== '0')) return { art: 'zugang' };
    return { art: 'fehler', text: 'Antwort ' + r.status };
  }
  function nachricht(aenderungen) {
    const d = (iso) => iso.split('-').reverse().join('.');
    const z = aenderungen.map((a) => a.art === 'loeschen' ? `Ablesung vom ${d(a.datum)} gelöscht`
      : `Ablesung ${d(a.ablesung.datum)}: ` + L.ZAEHLER.filter((x) => a.ablesung[x.id] != null).map((x) => `${x.name} ${a.ablesung[x.id]}`).join(', '));
    return z.length === 1 ? z[0] : `${z.length} Änderungen\n\n${z.join('\n')}`;
  }
  async function einmal() {
    for (let versuch = 0; versuch < 5; versuch++) {
      const r = await ruf('GET');
      if (!r.ok) throw fehlerZu(r);
      const j = await r.json();
      let d;
      try { d = L.pruefeDatei(JSON.parse(vonB64(j.content))); }
      catch (e) { throw { art: 'fehler', text: 'Die Datei auf GitHub ist beschädigt.' }; }
      const { ablesungen, ...kopf } = d;
      const senden = warte.slice();
      let neu = { sha: j.sha, kopf, ablesungen: L.sortiert(ablesungen) };
      if (senden.length) {
        const liste = L.anwenden(ablesungen, senden);
        const p = await ruf('PUT', { message: nachricht(senden), content: b64(L.alsDatei({ ...kopf, ablesungen: liste })), sha: j.sha });
        // Jemand anderes war schneller: neuen Stand holen und die Aenderung darauf anwenden
        if (p.status === 409 || p.status === 422) { await new Promise((ok) => setTimeout(ok, 400 * (versuch + 1))); continue; }
        if (!p.ok) throw fehlerZu(p);
        neu = { sha: (await p.json()).content.sha, kopf, ablesungen: liste };
      }
      stand = neu;
      schreib(K.stand, stand);
      const fertig = new Set(senden.map((a) => a.id));
      warte = warte.filter((a) => !fertig.has(a.id));
      schreib(K.warte, warte);
      return;
    }
    throw { art: 'fehler', text: 'Die Daten werden gerade woanders geändert.' };
  }
  function abgleich() {
    if (!zugang) return Promise.resolve();
    if (laeuft) { nochmal = true; return laeuft; }
    laeuft = (async () => {
      melde('laedt');
      try {
        do { nochmal = false; await einmal(); } while (nochmal || warte.length);
        laeuft = null;
        melde('gespeichert');
      } catch (e) {
        laeuft = null;
        if (!e || !e.art) console.error(e);
        melde((e && e.art) || 'fehler', (e && e.text) || String(e));
      }
    })();
    return laeuft;
  }

  // Aenderungen liegen sofort sicher auf dem Geraet und gehen dann zu GitHub
  function aendere(aenderungen) {
    warte = warte.concat(aenderungen.map((a) => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2), ...a })));
    schreib(K.warte, warte);
    return abgleich();
  }

  window.addEventListener('online', abgleich);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) abgleich(); });
  setInterval(() => { if (warte.length && !document.hidden) abgleich(); }, 60000);

  window.Speicher = {
    pruefeLink, ausLink, alsHash, setzeZugang, abgleich, aendere, lies, schreib,
    beiAenderung: (f) => hoerer.push(f),
    get zugang() { return zugang; },
    get geladen() { return !!stand; },
    get gruss() { return stand && stand.kopf.gruss; },
    get ablesungen() { return L.anwenden(stand ? stand.ablesungen : [], warte); },
    get wartend() { return warte.length; },
    get status() { return status; },
  };
})();
