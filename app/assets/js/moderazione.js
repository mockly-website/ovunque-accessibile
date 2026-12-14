/* Ovunque Accessibile – web-app, pannello di moderazione (moderazione.html, dopo segnala.js).
   Si carica dopo app.js, che dà le utilità comuni (window.OAApp) e chiama la funzione della pagina. */
(function () {
  'use strict';

  var FONTI = { visita: 'ci è stato di persona', misurato: 'ci è stato e ha misurato', gestore: 'è il suo locale o ci lavora', racconto: 'gliel\'ha detto chi ci è stato', online: 'l\'ha visto in foto o su internet' };

  var OA = window.OA;
  var api = window.OAApi;
  var el = OA.el;
  var icon = OA.icon;
  var A = window.OAApp;
  var $ = A.$;
  var answersNode = A.answersNode;
  var busy = A.busy;
  var dateIt = A.dateIt;
  var focusHeading = A.focusHeading;
  var goLogin = A.goLogin;
  var isBusy = A.isBusy;
  var message = A.message;
  var show = A.show;
  var showErrors = A.showErrors;
  var LABELS = A.segnala.LABELS;
  var OPTION_LABELS = A.segnala.OPTION_LABELS;
  var farFromCity = A.segnala.farFromCity;
  var nessunoPuoEntrare = A.segnala.nessunoPuoEntrare;

  /* ---------- Moderazione (verificatori e admin) ---------- */
  function flatten(obj, prefix, out) {
    out = out || {};
    Object.keys(obj || {}).forEach(function (k) {
      var v = obj[k];
      var key = prefix ? prefix + '.' + k : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
      else out[key] = v;
    });
    return out;
  }

  function fmt(v) {
    if (v === true) return 'Sì';
    if (v === false) return 'No';
    if (v == null || v === '') return '—';
    if (Array.isArray(v)) return v.join(' × ');
    return String(v);
  }

  function placeAsDati(p) {
    return {
      nome: p.nome, categoria: p.categoria, indirizzo: p.indirizzo, cap: p.cap, citta: p.citta, provincia: p.provincia,
      regione: p.regione, lat: p.lat, lng: p.lng, descrizione: p.descrizione,
      misure: p.misure, facoltativi: p.facoltativi || {}, dettagli: p.dettagli || {}
    };
  }

  function setFlat(obj, key, v) {
    var parti = key.split('.');
    var o = obj;
    parti.slice(0, -1).forEach(function (k) {
      if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {};
      o = o[k];
    });
    if (v === undefined) delete o[parti[parti.length - 1]];
    else o[parti[parti.length - 1]] = v;
  }

  /* Proposta arrivata prima di una modifica (17 novembre). La proposta contiene la scheda intera di quando è stata
     mandata: approvarla così cancellerebbe le modifiche fatte dopo (per esempio da un moderatore). Qui si prendono
     solo le voci che chi segnala ha cambiato rispetto alla scheda di allora e si mettono sulla scheda di adesso.
     → null se la scheda non è cambiata dopo la proposta, altrimenti { dati, voci, conflitti } */
  function unisci(proposta, allora, adesso) {
    var P = flatten(proposta), A = flatten(allora), N = flatten(adesso);
    function chiavi(x, y) { return Object.keys(x).concat(Object.keys(y).filter(function (k) { return !(k in x); })); }
    var cambiataDopo = chiavi(A, N).some(function (k) { return fmt(A[k]) !== fmt(N[k]); });
    if (!cambiataDopo) return null;
    var voci = chiavi(P, A).filter(function (k) { return fmt(P[k]) !== fmt(A[k]); });
    var dati = JSON.parse(JSON.stringify(adesso));
    voci.forEach(function (k) { setFlat(dati, k, P[k]); });
    return {
      dati: dati,
      voci: voci,
      conflitti: voci.filter(function (k) { return fmt(N[k]) !== fmt(A[k]) && fmt(N[k]) !== fmt(P[k]); })
    };
  }

  /* Dati proposti (10 novembre): per sezione (Il luogo, Ingresso, Bagno…), ogni voce con sotto il valore proposto e, per
     una correzione, quello di adesso. Si legge bene anche sul telefono (prima era una tabella a due-tre colonne).
     Per una correzione solo le voci cambiate, per un luogo nuovo tutte quelle compilate; latitudine e longitudine in
     una riga sola. */
  function diffTable(proposed, current) {
    var a = flatten(proposed);
    var b = current ? flatten(current) : {};
    var keys = Object.keys(a).concat(Object.keys(b).filter(function (k) { return !(k in a); }));
    var rows = keys.filter(function (k) {
      return current ? fmt(a[k]) !== fmt(b[k]) : a[k] != null && a[k] !== '';
    });
    if (!rows.length) return el('p', { className: 'place__meta', text: 'Nessuna differenza rispetto alla scheda attuale.' });
    function valore(k, v) {
      if (k === 'categoria') return OA.CATEGORIE[v] || fmt(v);
      return (OPTION_LABELS[k] || {})[v] || fmt(v);
    }
    var gruppi = [];
    var perNome = {};
    rows.forEach(function (k) {
      if (k === 'lng' && rows.indexOf('lat') !== -1) return;
      var label = k === 'lat' ? 'Il luogo – Posizione sulla mappa' : (LABELS[k] || k);
      var parti = label.indexOf(' – ') !== -1 ? label.split(' – ') : ['Il luogo', label];
      var g = perNome[parti[0]];
      if (!g) { g = perNome[parti[0]] = { nome: parti[0], voci: [] }; gruppi.push(g); }
      var prop = k === 'lat' ? fmt(a.lat) + ', ' + fmt(a.lng) : valore(k, a[k]);
      var ora = k === 'lat' ? fmt(b.lat) + ', ' + fmt(b.lng) : valore(k, b[k]);
      g.voci.push({ voce: parti.slice(1).join(' – '), prop: prop, ora: current ? ora : null });
    });
    return el('div', { className: 'diff-lista', role: 'region', 'aria-label': current ? 'Modifiche proposte' : 'Dati proposti' }, gruppi.map(function (g) {
      return el('section', { className: 'diff-lista__gruppo' }, [
        el('h5', { className: 'diff-lista__titolo', text: g.nome }),
        el('dl', {}, g.voci.map(function (v) {
          return el('div', { className: 'diff-voce' }, [
            el('dt', { text: v.voce }),
            el('dd', {}, [
              el('span', { className: 'diff-voce__prop' }, [current ? el('span', { className: 'diff-voce__etichetta', text: 'Proposto: ' }) : null, document.createTextNode(v.prop)]),
              v.ora != null ? el('span', { className: 'diff-voce__ora' }, [el('span', { className: 'diff-voce__etichetta', text: 'Ora: ' }), document.createTextNode(v.ora)]) : null
            ])
          ]);
        }))
      ]);
    }));
  }

  /* Ogni segnalazione, recensione, richiesta o verifica è una tendina: chiusa si vedono solo titolo e riga di dettaglio,
     così il pannello non diventa una pagina lunghissima. Il titolo (h3) resta un titolo, dentro il summary. */
  function aTendina(article) {
    var h = article.querySelector('h3');
    var meta = article.querySelector('.place__meta');
    var fonte = article.querySelector('.mod-item__fonte');
    var corpo = el('div', { className: 'mod-tendina__corpo' });
    var testa = el('summary', { className: 'mod-tendina__testa' }, [
      el('span', { className: 'mod-tendina__testi' }, [h, meta, fonte])
    ]);
    while (article.firstChild) corpo.appendChild(article.firstChild);
    return el('details', { className: 'card mod-item mod-tendina' }, [testa, corpo]);
  }

  /* Giudizi che la scheda avrebbe con i dati proposti */
  function verdictPreview(x, key) {
    var p = Object.assign({ id: 'anteprima-' + key }, x);
    return el('ul', { className: 'verdict-preview', role: 'list', 'aria-label': 'Giudizi con i dati proposti' }, OA.ORDINE_ESIGENZE.map(function (e) {
      return el('li', {}, [el('span', { className: 'verdict-preview__who', text: OA.ESIGENZE[e].nome + ':' }), OA.verdictNode(p, e)]);
    }));
  }

  function initModerazione() {
    if (!api.user()) return goLogin();
    api.profile().then(function (prof) {
      if (!prof || prof.ruolo === 'utente') {
        show($('mod-denied'), true);
        return;
      }
      showPanel();
    }).catch(function (err) {
      message($('mod-note'), err.message, 'error');
    });
  }

  function showPanel() {
    show($('mod-panel'), true);
    initTabs();
    focusHeading($('mod-panel-title'));
    loadPending();
    initOsmQueue();
    loadChecks();
    initPlaceState();
    loadNumeri();
  }

  /* «Numeri» (21 novembre 2026): conteggi delle schede, per decidere dove andare a verificare. Tabelle vere (si
     leggono con lo screen reader); la barra accanto al numero è solo decorativa. */
  function loadNumeri() {
    var box = $('numeri');
    if (!box || !api.placeStats) return;
    var MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
    function n(x) { return x.toLocaleString('it-IT'); }
    function tabella(titolo, intest, righe, max) {
      var sec = el('section', { className: 'card numeri__blocco' }, [el('h3', { text: titolo })]);
      var t = el('table', { className: 'numeri__tabella' }, [
        el('thead', {}, [el('tr', {}, intest.map(function (h, i) { return el('th', { scope: 'col', className: i ? 'numeri__num' : '', text: h }); }))]),
        el('tbody', {}, righe.map(function (r) {
          return el('tr', {}, [el('th', { scope: 'row', text: r[0] })].concat(r.slice(1).map(function (v, i) {
            var td = el('td', { className: 'numeri__num' }, [document.createTextNode(n(v))]);
            if (i === 0 && max) {
              var barra = el('span', { className: 'numeri__barra', 'aria-hidden': 'true' });
              barra.style.width = Math.round(v / max * 100) + '%';   /* CSSOM: l'attributo style lo blocca la CSP */
              td.appendChild(barra);
            }
            return td;
          })));
        }))
      ]);
      sec.appendChild(el('div', { className: 'numeri__scorri' }, [t]));
      return sec;
    }
    api.placeStats().then(function (rows) {
      box.textContent = '';
      box.removeAttribute('aria-busy');
      var online = rows.filter(function (r) { return r.stato === 'pubblicato' || r.stato === 'in-revisione'; });
      var conta = function (arr, f) { return arr.filter(f).length; };
      box.appendChild(tabella('Schede', ['Stato', 'Schede'], [
        ['Online', online.length],
        ['Da approvare (OpenStreetMap)', conta(rows, function (r) { return r.stato === 'da-approvare'; })],
        ['Archiviate', conta(rows, function (r) { return r.stato === 'archiviato'; })]
      ]));
      box.appendChild(tabella('Quanto sono affidabili (schede online)', ['Livello', 'Schede'], [
        ['Verificate sul posto', conta(online, function (r) { return r.verifica_livello === 'sul-posto'; })],
        ['Dalla community', conta(online, function (r) { return r.verifica_livello === 'community'; })],
        ['Da OpenStreetMap', conta(online, function (r) { return r.verifica_livello === 'osm'; })],
        ['Da Google Maps', conta(online, function (r) { return r.verifica_livello === 'google'; })],
        ['Dai Comuni', conta(online, function (r) { return r.verifica_livello === 'comune'; })]
      ]));
      var oggi = new Date();
      var mesi = [];
      for (var i = 5; i >= 0; i--) {
        var d = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
        mesi.push({ k: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), nome: MESI[d.getMonth()] + ' ' + d.getFullYear() });
      }
      var righeMesi = mesi.map(function (m) {
        return [m.nome,
          conta(rows, function (r) { return (r.created_at || '').slice(0, 7) === m.k; }),
          conta(rows, function (r) { return r.verifica_livello === 'sul-posto' && (r.verifica_data || '').slice(0, 7) === m.k; })];
      });
      box.appendChild(tabella('Ultimi 6 mesi', ['Mese', 'Schede create', 'Verificate sul posto'], righeMesi,
        Math.max.apply(null, righeMesi.map(function (r) { return r[1]; }).concat([1]))));
      var reg = {};
      online.forEach(function (r) { var k = r.regione || 'Senza regione'; reg[k] = (reg[k] || 0) + 1; });
      var righeReg = Object.keys(reg).sort(function (a, b) { return reg[a] - reg[b] || a.localeCompare(b, 'it'); }).map(function (k) { return [k, reg[k]]; });
      var blocco = tabella('Regioni, dalla meno coperta (schede online)', ['Regione', 'Schede'], righeReg,
        Math.max.apply(null, righeReg.map(function (r) { return r[1]; }).concat([1])));
      blocco.appendChild(el('p', { className: 'place__meta', text: 'Le regioni senza nessuna scheda non compaiono.' }));
      box.appendChild(blocco);
    }).catch(function (err) {
      box.removeAttribute('aria-busy');
      message(box, err.message, 'error');
    });
  }

  function decisionForm(kind, item, onDone) {
    var idp = 'dec-' + item.id;
    var form = el('form', { className: 'decision' });
    if (kind === 'proposta') {
      form.appendChild(el('fieldset', { className: 'group group--inline' }, [
        el('legend', { className: 'field__label', text: 'Come la pubblichiamo?' }),
        el('div', { className: 'radio' }, [el('input', { type: 'radio', name: 'livello', id: idp + '-c', value: 'community', checked: '' }), el('label', { 'for': idp + '-c', text: 'Segnalato dalla community' })]),
        el('div', { className: 'radio' }, [el('input', { type: 'radio', name: 'livello', id: idp + '-s', value: 'sul-posto' }), el('label', { 'for': idp + '-s', text: 'Verificato sul posto da noi' })])
      ]));
    }
    form.appendChild(el('div', { className: 'field' }, [
      el('label', { className: 'field__label', 'for': idp + '-m', text: 'Motivo, se non approvi (lo vede chi ha scritto)' }),
      el('textarea', { className: 'input', id: idp + '-m', name: 'motivo', rows: '2', maxlength: '500' })
    ]));
    var ok = el('button', { type: 'submit', className: 'btn btn--primary btn--small', value: 'ok' }, [document.createTextNode(kind === 'proposta' ? 'Approva e pubblica' : kind === 'gestore' ? 'Approva: contatto verificato' : 'Pubblica')]);
    var no = el('button', { type: 'button', className: 'btn btn--secondary btn--small' }, [document.createTextNode(kind === 'recensione' ? 'Non pubblicare' : 'Non approvare')]);
    var status = el('p', { className: 'notice', hidden: '', tabindex: '-1', role: 'status' });
    form.appendChild(el('div', { className: 'decision__actions' }, [ok, no]));
    form.appendChild(status);

    function run(promise, text) {
      if (isBusy(form)) return;
      form.dataset.busy = '1';
      promise().then(function (res) {
        [].forEach.call(form.querySelectorAll('input, textarea, button'), function (c) { c.disabled = true; });
        message(status, text, 'ok');
        if (res && typeof res === 'string') {
          status.appendChild(document.createTextNode(' '));
          status.appendChild(el('a', { href: 'luogo.html?id=' + encodeURIComponent(res), text: 'Apri la scheda' }));
        }
        status.focus();
        onDone();
      }).catch(function (err) {
        form.dataset.busy = '';
        message(status, err.message, 'error');
        status.focus();
      });
    }
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (kind === 'proposta') {
        var livello = form.querySelector('input[name="livello"]:checked').value;
        run(function () { return api.approve(item.id, livello, item.unito || null); }, 'Approvata: la scheda è online.');
      } else if (kind === 'gestore') {
        run(function () { return api.decideOwner(item.id, 'approvato'); }, 'Gestore approvato: ora può rispondere alle recensioni.');
      } else {
        run(function () { return api.moderateReview(item.id, 'pubblicata'); }, 'Recensione pubblicata.');
      }
    });
    no.addEventListener('click', function () {
      var motivo = form.elements.motivo.value.trim();
      if (kind === 'proposta') run(function () { return api.reject(item.id, motivo); }, 'Proposta non approvata.');
      else if (kind === 'gestore') run(function () { return api.decideOwner(item.id, 'respinto', motivo); }, 'Richiesta non approvata.');
      else run(function () { return api.moderateReview(item.id, 'respinta', motivo); }, 'Recensione non pubblicata.');
    });
    return form;
  }

  /* Riepilogo «Da fare» in cima (26 novembre 2026): un pulsante per ogni sezione con qualcosa in attesa */
  var conteggi = {};
  var VOCI_RIEPILOGO = [['mod-proposals-count', 'tab-proposals', 'segnalazione da controllare', 'segnalazioni da controllare'],
    ['mod-reviews-count', 'tab-reviews', 'recensione da controllare', 'recensioni da controllare'],
    ['mod-osm-count', 'tab-osm', 'luogo OpenStreetMap da approvare', 'luoghi OpenStreetMap da approvare'],
    ['mod-owners-count', 'tab-owners', 'richiesta di gestione', 'richieste di gestione'],
    ['mod-checks-count', 'tab-checks', 'verifica da organizzare', 'verifiche da organizzare']];
  function riepilogo() {
    var box = $('mod-riepilogo');
    if (!box) return;
    var pronti = VOCI_RIEPILOGO.every(function (v) { return v[0] in conteggi; });
    var voci = VOCI_RIEPILOGO.filter(function (v) { return conteggi[v[0]] && conteggi[v[0]].n; });
    box.textContent = '';
    if (!pronti && !voci.length) return;
    if (!voci.length) {
      box.appendChild(el('p', { className: 'mod-riepilogo__ok', text: 'Tutto in ordine: niente in attesa.' }));
      return;
    }
    box.appendChild(el('h2', { className: 'mod-riepilogo__titolo', text: 'Da fare' }));
    box.appendChild(el('ul', { className: 'mod-riepilogo__voci', role: 'list' }, voci.map(function (v) {
      var b = el('button', { className: 'mod-riepilogo__voce', type: 'button', text: conteggi[v[0]].n + ' ' + (conteggi[v[0]].n === 1 ? v[2] : v[3]) });
      b.addEventListener('click', function () { var t = $(v[1]); t.click(); t.focus(); });
      return el('li', {}, [b]);
    })));
  }

  function setCount(id, n, one, many) {
    $(id).textContent = n === 1 ? '1 ' + one : n + ' ' + many;
    conteggi[id] = { n: n };
    riepilogo();
    /* lo stesso numero sulla linguetta della sezione (nascosto se è zero) */
    var tab = document.querySelector('[data-conta="' + id + '"]');
    if (tab) {
      tab.textContent = n > 99 ? '99+' : String(n);
      tab.hidden = !n;
    }
  }

  /* Sezioni a linguette (11 novembre): una sezione alla volta invece di una pagina lunghissima. Frecce destra/sinistra,
     Inizio e Fine tra le linguette (ARIA tabs); l'ultima aperta resta per la sessione. */
  function initTabs() {
    var tabs = [].slice.call(document.querySelectorAll('.mod-tabs__tab'));
    function apri(i, focus) {
      tabs.forEach(function (t, j) {
        var on = i === j;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        $(t.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) tabs[i].focus();
      try { sessionStorage.setItem('oa-mod-sezione', tabs[i].id); } catch (e) { /* niente */ }
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { apri(i); });
      t.addEventListener('keydown', function (ev) {
        var j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[ev.key];
        if (j == null) return;
        ev.preventDefault();
        apri((j + tabs.length) % tabs.length, true);
      });
    });
    var salvata = null;
    try { salvata = sessionStorage.getItem('oa-mod-sezione'); } catch (e) { /* niente */ }
    var k = tabs.map(function (t) { return t.id; }).indexOf(salvata);
    apri(k >= 0 ? k : 0);
  }

  /* «Questo posto ha chiuso?» dalla scheda: si controlla a mano (telefono, visita, ricerca) e poi si archivia.
     La proposta si chiude con respingi_proposta e un motivo che spiega a chi l'ha mandata cosa è successo. */
  function chiusoItem(x, onDone) {
    var idp = 'chiuso-' + x.id;
    var testo = x.nota.slice(OA.NOTA_CHIUSO.length).trim();
    var article = el('article', { className: 'card mod-item', 'aria-labelledby': idp }, [
      el('h3', { id: idp, text: 'Forse ha chiuso: ' + (x.dati.nome || '') + ', ' + (x.dati.citta || '') }),
      el('p', { className: 'place__meta', text: 'Segnalato da ' + (x.autore_nome || 'utente') + ' il ' + dateIt(x.created_at) }),
      testo ? el('blockquote', { className: 'mod-item__note' }, [el('p', { text: testo })]) : el('p', { className: 'place__meta', text: 'Senza altre informazioni.' }),
      el('p', { text: 'Controlla prima di archiviare: una telefonata, una visita o una ricerca recente. Archiviato, il luogo sparisce da mappa ed elenchi; si può rimettere online da «Stato di una scheda».' }),
      el('p', {}, [el('a', { href: 'luogo.html?id=' + encodeURIComponent(x.place_id), text: 'Apri la scheda' })])
    ]);
    var si = el('button', { type: 'button', className: 'btn btn--primary btn--small' }, [document.createTextNode('Ha chiuso: archivia il luogo')]);
    var no = el('button', { type: 'button', className: 'btn btn--secondary btn--small' }, [document.createTextNode('È ancora aperto')]);
    var status = el('p', { className: 'notice', hidden: '', tabindex: '-1', role: 'status' });
    article.appendChild(el('div', { className: 'decision__actions' }, [si, no]));
    article.appendChild(status);
    function run(promise, text) {
      if (si.disabled) return;
      si.disabled = no.disabled = true;
      promise().then(function () {
        message(status, text, 'ok');
        status.focus();
        onDone();
      }).catch(function (err) {
        si.disabled = no.disabled = false;
        message(status, err.message, 'error');
        status.focus();
      });
    }
    si.addEventListener('click', function () {
      run(function () {
        return api.archiveClosed(x.id, x.place_id);
      }, 'Luogo archiviato: non si vede più su mappa ed elenchi.');
    });
    no.addEventListener('click', function () {
      run(function () { return api.reject(x.id, 'Grazie: abbiamo controllato, risulta ancora aperto.'); }, 'Segnalazione chiusa: il luogo resta online.');
    });
    return article;
  }

  function loadPending() {
    var listP = $('mod-proposals');
    var listR = $('mod-reviews');
    api.pending().then(function (res) {
      var counts = { p: res.proposte.length, r: res.recensioni.length };
      function update() {
        setCount('mod-proposals-count', counts.p, 'in attesa', 'in attesa');
        setCount('mod-reviews-count', counts.r, 'in attesa', 'in attesa');
        if (counts.g != null) setCount('mod-owners-count', counts.g, 'in attesa', 'in attesa');
      }
      update();
      listP.textContent = '';
      listR.textContent = '';
      show($('mod-proposals-empty'), !counts.p);
      show($('mod-reviews-empty'), !counts.r);

      res.proposte.forEach(function (x) {
        if (x.tipo === 'correzione' && x.nota && x.nota.indexOf(OA.NOTA_CHIUSO) === 0) {
          listP.appendChild(el('li', {}, [aTendina(chiusoItem(x, function () { counts.p--; update(); }))]));
          return;
        }
        var article = el('article', { className: 'card mod-item', 'aria-labelledby': 'mod-p-' + x.id });
        var title = (x.tipo === 'nuovo' ? 'Nuovo luogo: ' : 'Correzione: ') + (x.dati.nome || '') + ', ' + (x.dati.citta || '');
        article.appendChild(el('h3', { id: 'mod-p-' + x.id, text: title }));
        article.appendChild(el('p', { className: 'place__meta', text: 'Inviata da ' + (x.autore_nome || 'utente') + ' il ' + dateIt(x.created_at) }));
        /* «Come lo sai?» scelto da chi segnala (proposte.fonte) */
        if (x.fonte && FONTI[x.fonte]) article.appendChild(el('p', { className: 'mod-item__fonte' }, [el('strong', { text: 'Come lo sa: ' }), document.createTextNode(FONTI[x.fonte])]));
        if (x.nota) article.appendChild(el('blockquote', { className: 'mod-item__note' }, [el('p', { text: x.nota })]));
        /* telefono di chi segnala, se l'ha messo nel profilo: per chiarire una segnalazione */
        var tel = el('p', { className: 'mod-item__tel', hidden: '' });
        article.appendChild(tel);
        if (api.authorPhone) api.authorPhone(x.id).then(function (n) {
          if (!n) return;
          tel.appendChild(el('strong', { text: 'Telefono di chi segnala: ' }));
          tel.appendChild(el('a', { href: 'tel:' + n.replace(/[^0-9+]/g, ''), text: n }));
          tel.hidden = false;
        }).catch(function () { /* senza telefono va bene lo stesso */ });
        article.appendChild(el('h4', { text: 'Giudizi con questi dati' }));
        article.appendChild(verdictPreview(x.dati, x.id));
        if (nessunoPuoEntrare(x.dati)) {
          article.appendChild(el('p', { className: 'notice notice--error', text: 'Con questi dati il luogo non è accessibile per nessuna esigenza: se approvi, sparisce da mappa ed elenchi.' }));
        }
        var diffBox = el('div', {}, [el('p', { className: 'place__meta', text: 'Caricamento del confronto…' })]);
        article.appendChild(el('h4', { text: x.tipo === 'nuovo' ? 'Dati proposti' : 'Cosa cambia' }));
        article.appendChild(diffBox);
        var geoNote = el('p', { className: 'notice notice--error', hidden: '' });
        article.appendChild(geoNote);
        farFromCity(x.dati).then(function (km) {
          if (!km) return;
          geoNote.textContent = 'Attenzione: il punto sulla mappa è a circa ' + km + ' km da ' + x.dati.citta + '. Controlla la posizione prima di approvare.';
          geoNote.hidden = false;
        });
        if (x.tipo === 'correzione') {
          Promise.all([
            api.getPlace(x.place_id),
            api.placeVersionAt ? api.placeVersionAt(x.place_id, x.created_at).catch(function () { return null; }) : null
          ]).then(function (r) {
            var p = r[0];
            diffBox.textContent = '';
            var u = p && r[1] ? unisci(x.dati, placeAsDati(r[1]), placeAsDati(p)) : null;
            if (u) {
              x.unito = u.dati;
              var avviso = el('div', { className: 'notice notice--error' }, [el('p', {
                text: 'La scheda è stata modificata dopo questa proposta. Se approvi, applichiamo solo ' +
                  (u.voci.length === 1 ? 'la voce cambiata' : 'le ' + u.voci.length + ' voci cambiate') +
                  ' da chi segnala: le altre modifiche restano come sono.'
              })]);
              if (u.conflitti.length) {
                avviso.appendChild(el('p', { text: 'Queste voci sono cambiate anche dopo e la proposta le riporterebbe a un altro valore: controllale qui sotto prima di approvare.' }));
                avviso.appendChild(el('ul', {}, u.conflitti.map(function (k) {
                  return el('li', { text: (LABELS[k] || k).replace(' – ', ': ') });
                })));
              }
              diffBox.appendChild(avviso);
            }
            diffBox.appendChild(p ? diffTable(u ? u.dati : x.dati, placeAsDati(p)) : el('p', { text: 'La scheda originale non esiste più.' }));
            if (p) diffBox.appendChild(el('p', {}, [el('a', { href: 'luogo.html?id=' + encodeURIComponent(p.id), text: 'Apri la scheda attuale' })]));
          });
        } else {
          diffBox.textContent = '';
          diffBox.appendChild(diffTable(x.dati, null));
          diffBox.appendChild(el('p', {}, [el('a', {
            href: 'https://www.openstreetmap.org/?mlat=' + x.dati.lat + '&mlon=' + x.dati.lng + '#map=18/' + x.dati.lat + '/' + x.dati.lng,
            rel: 'noopener', target: '_blank'
          }, [document.createTextNode('Controlla la posizione su OpenStreetMap'), el('span', { className: 'visually-hidden', text: ' (si apre in una nuova scheda)' })])]));
        }
        var photoTitle = el('h4', { text: 'Foto' });
        var photoBox = el('ul', { className: 'photos', role: 'list' });
        article.appendChild(photoTitle);
        article.appendChild(photoBox);
        api.proposalPhotos(x.id).then(function (rows) {
          if (!rows.length) {
            photoTitle.remove();
            photoBox.remove();
            return;
          }
          photoTitle.textContent = rows.length === 1 ? 'Foto (1): si pubblica con la scheda' : 'Foto (' + rows.length + '): si pubblicano con la scheda';
          rows.forEach(function (f, i) {
            var btn = el('button', { type: 'button', className: 'btn btn--secondary btn--small' }, [
              document.createTextNode('Non pubblicare'), el('span', { className: 'visually-hidden', text: ' la foto ' + (i + 1) })
            ]);
            var li = el('li', {}, [el('figure', { className: 'photo' }, [
              el('img', { src: f.url, alt: f.alt, loading: 'lazy' }),
              el('figcaption', { text: 'Descrizione: ' + f.alt })
            ]), btn]);
            btn.addEventListener('click', function () {
              api.moderatePhoto(f.id, 'respinta').then(function () {
                li.textContent = '';
                li.appendChild(el('p', { className: 'notice', role: 'status', text: 'Foto ' + (i + 1) + ' esclusa: non verrà pubblicata.' }));
              }).catch(function (err) { message($('mod-note'), err.message, 'error'); });
            });
            photoBox.appendChild(li);
          });
        }).catch(function () { photoTitle.textContent = 'Foto: non siamo riusciti a caricarle'; });
        article.appendChild(decisionForm('proposta', x, function () { counts.p--; update(); }));
        listP.appendChild(el('li', {}, [aTendina(article)]));
      });

      res.recensioni.forEach(function (r) {
        var place = r.places ? r.places.nome + ', ' + r.places.citta : 'Luogo';
        var article = el('article', { className: 'card mod-item', 'aria-labelledby': 'mod-r-' + r.id }, [
          el('h3', { id: 'mod-r-' + r.id, text: 'Recensione: ' + place }),
          el('p', { className: 'place__meta', text: 'Di ' + r.autore_nome + ' · ' + (OA.ESIGENZE[r.esigenza] ? OA.ESIGENZE[r.esigenza].nome : '') +
            (r.data_visita ? ' · visita del ' + dateIt(r.data_visita) : '') + ' · scritta il ' + dateIt(r.created_at) }),
          answersNode(r.risposte),
          r.testo ? el('blockquote', { className: 'mod-item__note' }, [el('p', { text: r.testo })]) : el('p', { className: 'place__meta', text: 'Solo risposte alle domande, senza testo.' }),
          decisionForm('recensione', r, function () { counts.r--; update(); })
        ]);
        listR.appendChild(el('li', {}, [aTendina(article)]));
      });

      var listG = $('mod-owners');
      var gs = res.gestori || [];
      counts.g = gs.length;
      update();
      listG.textContent = '';
      show($('mod-owners-empty'), !counts.g);
      var RUOLI = { titolare: 'Titolare', dipendente: 'Lavora nel luogo', altro: 'Altro ruolo' };
      gs.forEach(function (g) {
        var place = g.places ? g.places.nome + ', ' + g.places.citta : 'Luogo';
        listG.appendChild(el('li', {}, [aTendina(el('article', { className: 'card mod-item', 'aria-labelledby': 'mod-g-' + g.id }, [
          el('h3', { id: 'mod-g-' + g.id, text: 'Gestore: ' + place }),
          el('p', { className: 'place__meta', text: 'Chiesto da ' + (g.nome || 'utente') + ' · ' + (RUOLI[g.ruolo] || g.ruolo) + ' · il ' + dateIt(g.created_at) }),
          g.titolare ? el('dl', { className: 'facts mod-owner' }, [
            el('div', { className: 'facts__row' }, [el('dt', { text: 'Titolare' }), el('dd', { text: g.titolare })]),
            el('div', { className: 'facts__row' }, [el('dt', { text: 'Telefono' }), el('dd', {}, [el('a', { href: 'tel:' + g.telefono.replace(/[^0-9+]/g, ''), text: g.telefono })])]),
            el('div', { className: 'facts__row' }, [el('dt', { text: 'Email' }), el('dd', {}, [el('a', { href: 'mailto:' + g.email, text: g.email })])])
          ]) : el('p', {}, [el('strong', { text: 'Contatto da verificare: ' }), document.createTextNode(g.contatto)]),
          g.foto_url ? el('figure', { className: 'mod-owner__photo' }, [
            el('img', { src: g.foto_url, alt: 'Foto dell\'ingresso di ' + place + ', inviata da chi chiede di gestirlo', loading: 'lazy' }),
            el('figcaption', { className: 'place__meta', text: 'Foto dell\'ingresso: confrontala con la scheda e con le foto pubbliche del locale.' })
          ]) : (g.titolare ? el('p', { className: 'place__meta', text: 'Foto dell\'ingresso non disponibile.' }) : null),
          g.nota ? el('blockquote', { className: 'mod-item__note' }, [el('p', { text: g.nota })]) : null,
          el('p', {}, [el('a', { href: 'luogo.html?id=' + encodeURIComponent(g.place_id), text: 'Apri la scheda' })]),
          decisionForm('gestore', g, function () { counts.g--; update(); })
        ]))]));
      });
    }).catch(function (err) {
      message($('mod-note'), err.message, 'error');
    });
  }

  /* Verifiche sul posto chieste dai gestori */
  var RUOLI_GESTORE = { titolare: 'Titolare', dipendente: 'Lavora nel luogo', altro: 'Altro ruolo' };

  function loadChecks() {
    var list = $('mod-checks');
    if (!list) return;
    api.pendingVerifications().then(function (rows) {
      var n = rows.length;
      function update() { setCount('mod-checks-count', n, 'da organizzare', 'da organizzare'); }
      update();
      list.textContent = '';
      show($('mod-checks-empty'), !n);
      rows.forEach(function (v) {
        var place = v.places ? v.places.nome + ', ' + v.places.citta : 'Luogo';
        var idv = 'chk-' + v.id;
        var status = el('p', { className: 'notice', hidden: '', tabindex: '-1', role: 'status' });
        var risposta = el('textarea', { className: 'input', id: idv + '-r', name: 'risposta', rows: '2', maxlength: '500' });
        var buttons = [
          ['fissata', 'Fissata', 'btn--secondary', 'Verifica fissata: il gestore vede la data che hai scritto.'],
          ['fatta', 'Fatta: verificato sul posto', 'btn--primary', 'Fatto: la scheda ora è «Verificato sul posto».'],
          ['respinta', 'Non possibile', 'btn--secondary', 'Richiesta chiusa: il gestore vede il motivo.']
        ].map(function (b) {
          var btn = el('button', { type: 'button', className: 'btn btn--small ' + b[2], text: b[1] });
          btn.addEventListener('click', function () {
            if (b[0] === 'fissata' && !risposta.value.trim()) {
              message(status, 'Scrivi la data e l\'ora del sopralluogo nella risposta per il gestore.', 'error');
              status.focus();
              return;
            }
            api.decideVerification(v.id, b[0], risposta.value.trim()).then(function () {
              message(status, b[3], 'ok');
              status.focus();
              if (b[0] !== 'fissata') {
                [].forEach.call(article.querySelectorAll('button, textarea'), function (c) { c.disabled = true; });
                n--;
                update();
              }
            }).catch(function (err) { message(status, err.message, 'error'); status.focus(); });
          });
          return btn;
        });
        var article = el('article', { className: 'card mod-item', 'aria-labelledby': idv }, [
          el('h3', { id: idv, text: 'Verifica: ' + place }),
          el('p', { className: 'place__meta', text: 'Chiesta da ' + (v.nome || 'gestore') + ' il ' + dateIt(v.created_at) + (v.places && v.places.indirizzo ? ' · ' + v.places.indirizzo : '') }),
          el('p', {}, [el('strong', { text: v.stato === 'fissata' ? 'Fissata: ' : 'Quando passare: ' }), document.createTextNode(v.stato === 'fissata' && v.risposta ? v.risposta + ' (il gestore aveva indicato: ' + v.disponibilita + ')' : v.disponibilita)]),
          v.nota ? el('blockquote', { className: 'mod-item__note' }, [el('p', { text: v.nota })]) : null,
          el('ul', { className: 'place__meta', role: 'list' }, (v.gestori || []).map(function (g) {
            return el('li', { text: 'Contatto del gestore ' + (g.nome || '') + ' (' + (RUOLI_GESTORE[g.ruolo] || g.ruolo) + '): ' + g.contatto });
          })),
          el('p', {}, [el('a', { href: 'luogo.html?id=' + encodeURIComponent(v.place_id), text: 'Apri la scheda' }), document.createTextNode(' · '),
            el('a', { href: 'segnala.html?id=' + encodeURIComponent(v.place_id), text: 'Correggi le misure' })]),
          el('div', { className: 'field' }, [el('label', { className: 'field__label', 'for': idv + '-r', text: 'Risposta per il gestore (data del sopralluogo o motivo)' }), risposta]),
          el('div', { className: 'decision__actions' }, buttons),
          status
        ]);
        list.appendChild(el('li', {}, [aTendina(article)]));
      });
    }).catch(function (err) { message($('mod-note'), err.message, 'error'); });
  }

  /* Luoghi da OpenStreetMap da approvare: per città, 20 alla volta, uno per uno o selezionati in blocco */
  var OSM_PAGINA = 20;
  var OSM_SI = { yes: 'sì', limited: 'in parte', no: 'no' };

  function initOsmQueue() {
    var list = $('mod-osm');
    if (!list) return;
    var select = $('osm-citta');
    var status = $('osm-status');
    var more = $('osm-more');
    var shown = 0;
    var totale = 0;

    function say(text, kind) { message(status, text, kind); status.focus(); }

    function cities() {
      return api.osmCities().then(function (rows) {
        var tot = rows.reduce(function (a, r) { return a + r.n; }, 0);
        setCount('mod-osm-count', tot, 'da approvare', 'da approvare');
        var keep = select.value;
        select.textContent = '';
        select.appendChild(el('option', { value: '', text: 'Tutte le città (' + tot + ')' }));
        rows.forEach(function (r) { select.appendChild(el('option', { value: r.citta, text: r.citta + ' (' + r.n + ')' })); });
        if (keep && rows.some(function (r) { return r.citta === keep; })) select.value = keep;
      });
    }

    function decide(ids, approva, items) {
      if (!ids.length) return say('Seleziona almeno un luogo.', 'error');
      api.decideOsm(ids, approva).then(function (n) {
        items.forEach(function (li) { li.remove(); });
        shown -= items.length;
        totale -= items.length;
        say((approva ? 'Approvati: ' : 'Archiviati: ') + n + (n === 1 ? ' luogo.' : ' luoghi.') + (approva ? ' Ora sono sulla mappa, con il giudizio di OpenStreetMap.' : ''), 'ok');
        show($('mod-osm-empty'), !list.children.length && !totale);
        if (!list.children.length && totale > 0) load(false);
        cities();
      }).catch(function (err) { say(err.message, 'error'); });
    }

    function item(p) {
      var cb = el('input', { type: 'checkbox', id: 'osm-' + p.id, value: p.id });
      var q = encodeURIComponent(p.nome + ', ' + p.indirizzo + ', ' + p.citta);
      var yes = el('button', { type: 'button', className: 'btn btn--primary btn--small' }, [document.createTextNode('Approva'), el('span', { className: 'visually-hidden', text: ' ' + p.nome })]);
      var no = el('button', { type: 'button', className: 'btn btn--secondary btn--small' }, [document.createTextNode('Non approvare'), el('span', { className: 'visually-hidden', text: ' ' + p.nome })]);
      var li = el('li', { className: 'osm-item' }, [
        el('div', { className: 'osm-item__check' }, [cb, el('label', { 'for': 'osm-' + p.id }, [el('span', { className: 'visually-hidden', text: 'Seleziona ' }), el('strong', { text: p.nome })])]),
        el('p', { className: 'place__meta', text: (OA.CATEGORIE[p.categoria] || '') + ' · ' + p.indirizzo + ', ' + p.citta }),
        el('p', { className: 'osm-item__facts', text: 'Su OpenStreetMap: accesso in carrozzina ' + (OSM_SI[(p.osm || {}).wheelchair] || 'non indicato') +
          ' · bagno accessibile ' + (OSM_SI[(p.osm || {}).toilets_wheelchair] || 'non indicato') }),
        el('p', { className: 'osm-item__links' }, [
          p.osm && p.osm.ref ? el('a', { href: 'https://www.openstreetmap.org/' + p.osm.ref, rel: 'noopener', target: '_blank' }, [document.createTextNode('OpenStreetMap'), el('span', { className: 'visually-hidden', text: ' (si apre in una nuova scheda)' })]) : null,
          document.createTextNode(' · '),
          el('a', { href: 'https://www.google.com/maps/search/?api=1&query=' + q, rel: 'noopener', target: '_blank' }, [document.createTextNode('Google Maps e Street View'), el('span', { className: 'visually-hidden', text: ' (si apre in una nuova scheda)' })])
        ]),
        el('div', { className: 'decision__actions' }, [yes, no])
      ]);
      yes.addEventListener('click', function () { decide([p.id], true, [li]); });
      no.addEventListener('click', function () { decide([p.id], false, [li]); });
      return li;
    }

    function load(append) {
      if (!append) { list.textContent = ''; shown = 0; }
      api.pendingOsm(select.value || null, shown, OSM_PAGINA).then(function (res) {
        totale = res.totale;
        res.rows.forEach(function (p) { list.appendChild(item(p)); });
        shown += res.rows.length;
        show($('mod-osm-empty'), !totale);
        show(more, shown < totale);
        more.textContent = 'Mostra altri (' + (totale - shown) + ')';
      }).catch(function (err) { say(err.message, 'error'); });
    }

    function selected() {
      return [].slice.call(list.querySelectorAll('input[type="checkbox"]:checked'));
    }
    $('osm-all').addEventListener('click', function () {
      var boxes = [].slice.call(list.querySelectorAll('input[type="checkbox"]'));
      var all = boxes.every(function (b) { return b.checked; });
      boxes.forEach(function (b) { b.checked = !all; });
      say(all ? 'Selezione tolta.' : 'Selezionati ' + boxes.length + ' luoghi.', '');
    });
    $('osm-yes').addEventListener('click', function () {
      var cbs = selected();
      decide(cbs.map(function (c) { return c.value; }), true, cbs.map(function (c) { return c.closest('li'); }));
    });
    $('osm-no').addEventListener('click', function () {
      var cbs = selected();
      decide(cbs.map(function (c) { return c.value; }), false, cbs.map(function (c) { return c.closest('li'); }));
    });
    select.addEventListener('change', function () { load(false); });
    more.addEventListener('click', function () { load(true); });
    cities().then(function () { load(false); });
  }

  /* Import da OpenStreetMap (solo admin): file JSON di import_osm.py, a blocchi di 500 */
  function initPlaceState() {
    var form = $('state-form');
    var select = form.elements.luogo;
    var STATI = { pubblicato: 'pubblicata', 'in-revisione': 'in revisione', archiviato: 'archiviata' };
    api.allPlacesForModeration().then(function (rows) {
      select.textContent = '';
      select.appendChild(el('option', { value: '', text: 'Scegli una scheda…' }));
      rows.forEach(function (p) {
        select.appendChild(el('option', { value: p.id, text: p.nome + ', ' + p.citta + ' (' + (STATI[p.stato] || p.stato) + ')' }));
      });
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (isBusy(form)) return;
      if (showErrors(form, select.value ? [] : [{ input: select, text: 'Scegli la scheda da cambiare.' }])) return;
      var stato = form.querySelector('input[name="stato"]:checked').value;
      busy(form, true, 'Salvataggio…');
      api.setPlaceState(select.value, stato).then(function () {
        busy(form, false);
        var opt = select.options[select.selectedIndex];
        opt.textContent = opt.textContent.replace(/\([^)]*\)$/, '(' + STATI[stato] + ')');
        message($('state-note'), 'Scheda ora ' + STATI[stato] + '.', 'ok');
      }).catch(function (err) {
        busy(form, false);
        message($('state-note'), err.message, 'error');
      });
    });
  }

  A.pagine.moderazione = initModerazione;
})();
