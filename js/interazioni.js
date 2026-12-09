/* Interazioni allo scorrimento.
 *
 * Regola che mi sono dato: ogni effetto deve dire qualcosa di vero sulla
 * pagina — a che punto sono, cosa e' appena entrato, quale passo sto
 * leggendo. Niente che si muova solo per far vedere che sa muoversi.
 *
 * Tutto parte da IntersectionObserver e da requestAnimationFrame: nessun
 * calcolo pesante agganciato all'evento di scroll, che e' il modo piu'
 * rapido per rendere una pagina a scatti sui telefoni.
 */

(function () {
  'use strict';

  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ── Anno nel piede ─────────────────────────────────────────────── */
  const anno = document.getElementById('anno');
  if (anno) anno.textContent = String(new Date().getFullYear());

  /* ── Comparsa degli elementi ────────────────────────────────────────
     Una volta sola: ricomparire a ogni passaggio e' fastidioso quando si
     torna indietro a rileggere qualcosa. */
  const daMostrare = document.querySelectorAll('.comparsa');

  if (calmo.matches || !('IntersectionObserver' in window)) {
    daMostrare.forEach((el) => el.classList.add('vista'));
  } else {
    const osservatore = new IntersectionObserver(
      (voci) => {
        voci.forEach((voce) => {
          if (!voce.isIntersecting) return;
          voce.target.classList.add('vista');
          osservatore.unobserve(voce.target);
        });
      },
      // Il margine negativo in basso fa partire la comparsa quando
      // l'elemento e' entrato per davvero, non appena sfiora il bordo.
      { threshold: 0.1, rootMargin: '0px 0px -40px 0px' },
    );
    daMostrare.forEach((el) => osservatore.observe(el));
  }


  /* ── Il filetto sotto i titoli si disegna quando entrano ─────────── */
  document.querySelectorAll('.rigato').forEach((titolo) => {
    if (calmo.matches || !('IntersectionObserver' in window)) {
      titolo.classList.add('vista');
      return;
    }
    const o = new IntersectionObserver(
      (v) => {
        if (!v[0].isIntersecting) return;
        titolo.classList.add('vista');
        o.disconnect();
      },
      { threshold: 0.4 },
    );
    o.observe(titolo);
  });

  /* ── Sezione agganciata: si scorre in giu', le schede vanno di lato ──
     L'altezza della sezione dipende da quanto e' larga la pista: cosi' il
     percorso verticale e quello orizzontale finiscono insieme, senza un
     tratto morto alla fine. */
  const sezioneOriz = document.querySelector('.orizzontale');
  const pista = document.getElementById('pista');
  const riempimentoPista = document.getElementById('pista-riempimento');
  // Dipende solo dalla larghezza. Le schede si muovono soltanto mentre si
  // scorre — se la mano si ferma, si fermano — quindi non e' il genere di
  // movimento che "riduci animazioni" deve spegnere. Il CSS lo da' gia' per
  // assunto: tenerlo spento qui lasciava la sezione agganciata e immobile.
  const agganciabile = () => window.innerWidth > 640;

  function misuraPista() {
    if (!sezioneOriz || !pista) return 0;
    if (!agganciabile()) {
      sezioneOriz.style.height = '';
      pista.style.transform = '';
      return 0;
    }
    const corsa = Math.max(0, pista.scrollWidth - window.innerWidth + 24);
    // Un po' di respiro in cima e in fondo: la sezione resta ferma un
    // istante prima di iniziare a spostare le schede.
    sezioneOriz.style.height = `${window.innerHeight + corsa + window.innerHeight * 0.3}px`;
    return corsa;
  }

  let corsaPista = misuraPista();

  function muoviPista() {
    if (!sezioneOriz || !pista || !agganciabile() || corsaPista <= 0) return;
    const r = sezioneOriz.getBoundingClientRect();
    const percorribile = sezioneOriz.offsetHeight - window.innerHeight;
    const quota = Math.min(1, Math.max(0, -r.top / percorribile));
    pista.style.transform = `translate3d(${-quota * corsaPista}px,0,0)`;
    if (riempimentoPista) riempimentoPista.style.width = `${quota * 100}%`;
  }

  /* ── Metodo: la linea si riempie fino al passo che si sta leggendo ── */
  const passiBlocco = document.getElementById('metodo-passi');
  const riempimentoMetodo = document.getElementById('metodo-riempimento');

  function riempiMetodo() {
    if (!passiBlocco || !riempimentoMetodo) return;
    const r = passiBlocco.getBoundingClientRect();
    const meta = window.innerHeight * 0.52;
    const quota = Math.min(1, Math.max(0, (meta - r.top) / r.height));
    riempimentoMetodo.style.height = `${quota * 100}%`;
    passiBlocco.classList.toggle('pronto', quota > 0 && quota < 1);
  }

  /* ── Parallasse: la finestra del codice resta un po' indietro ─────── */
  const conParallasse = document.querySelectorAll('.parallasse');

  function muoviParallasse() {
    if (calmo.matches) return;
    conParallasse.forEach((el) => {
      const fattore = parseFloat(el.dataset.parallasse || '0.08');
      const r = el.getBoundingClientRect();
      // Solo mentre e' in vista: fuori non serve calcolare niente
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      const dal_centro = r.top + r.height / 2 - window.innerHeight / 2;
      el.style.transform = `translate3d(0, ${-dal_centro * fattore}px, 0)`;
    });
  }

  /* ── Barra di avanzamento e bordo dell'intestazione ─────────────── */
  const avanzamento = document.getElementById('avanzamento');
  const intestazione = document.getElementById('intestazione');
  let inCoda = false;

  function allaLettura() {
    inCoda = false;

    if (intestazione) {
      intestazione.classList.toggle('staccata', window.scrollY > 8);
    }

    muoviPista();
    riempiMetodo();
    muoviParallasse();

    if (avanzamento) {
      const percorribile = document.documentElement.scrollHeight - window.innerHeight;
      const quota = percorribile > 0 ? window.scrollY / percorribile : 0;
      avanzamento.style.transform = `scaleX(${Math.min(1, Math.max(0, quota))})`;
    }
  }

  function allaScroll() {
    if (inCoda) return;
    inCoda = true;
    requestAnimationFrame(allaLettura);
  }

  window.addEventListener('scroll', allaScroll, { passive: true });
  window.addEventListener('resize', () => {
    corsaPista = misuraPista();
    allaScroll();
  });
  allaLettura();

  /* ── Passo del metodo che si sta leggendo ───────────────────────────
     Il numero del passo attivo si accende. Serve a rendere leggibile una
     sequenza mentre la si scorre, invece di lasciarla un elenco piatto. */
  const passi = document.querySelectorAll('.passo');
  if (passi.length && 'IntersectionObserver' in window) {
    const lettore = new IntersectionObserver(
      (voci) => {
        voci.forEach((voce) => {
          voce.target.classList.toggle('attivo', voce.isIntersecting);
        });
      },
      // Fascia stretta al centro dello schermo: e' attivo un passo alla
      // volta, quello che l'occhio sta davvero guardando.
      { rootMargin: '-45% 0px -45% 0px' },
    );
    passi.forEach((p) => lettore.observe(p));
  }

  /* ── Scorrimento morbido tenendo conto dell'intestazione ────────────
     L'intestazione e' appiccicata in alto: senza compensare la sua altezza
     il titolo di sezione finisce coperto. */
  document.querySelectorAll('a[href^="#"]').forEach((collegamento) => {
    collegamento.addEventListener('click', (evento) => {
      const id = collegamento.getAttribute('href');
      if (!id || id === '#') return;
      const meta = document.querySelector(id);
      if (!meta) return;

      evento.preventDefault();
      // L'intestazione e' appiccicata; la barra promo, quando e' accesa, le
      // sta sopra e scorre via, quindi non va sommata.
      const alto = intestazione ? intestazione.offsetHeight : 0;
      const y = meta.getBoundingClientRect().top + window.scrollY - alto - 8;
      window.scrollTo({ top: y, behavior: calmo.matches ? 'auto' : 'smooth' });
    });
  });


  /* ── Il codice in apertura si scrive da solo ─────────────────────────
     Mostra il mestiere invece di raccontarlo. Il testo sta in un attributo
     dell'HTML: se JavaScript non parte, lo si stampa tutto insieme e la
     pagina resta identica. */
  const riquadroCodice = document.getElementById('codice');
  if (riquadroCodice) {
    const sorgente = riquadroCodice.dataset.codice || '';

    const scriviTutto = () => {
      riquadroCodice.innerHTML = sorgente;
    };

    if (calmo.matches || !('IntersectionObserver' in window)) {
      scriviTutto();
    } else {
      // Si scrive carattere per carattere ma rispettando i tag: inserire
      // mezzo tag nel DOM lo spezzerebbe. Quindi si avanza sul sorgente e
      // si riscrive ogni volta la parte gia' battuta, saltando i tag interi.
      let i = 0;
      const velocita = 9; // millisecondi per carattere

      const batti = () => {
        if (i >= sorgente.length) {
          riquadroCodice.classList.remove('batte');
          return;
        }
        // salta il tag o l'entita' tutta intera
        if (sorgente[i] === '<') i = sorgente.indexOf('>', i) + 1;
        else if (sorgente[i] === '&') i = sorgente.indexOf(';', i) + 1;
        else i++;

        riquadroCodice.innerHTML = sorgente.slice(0, i);
        setTimeout(batti, velocita);
      };

      const avvio = new IntersectionObserver(
        (v) => {
          if (!v[0].isIntersecting) return;
          avvio.disconnect();
          riquadroCodice.classList.add('batte');
          batti();
        },
        { threshold: 0.3 },
      );
      avvio.observe(riquadroCodice);
    }
  }

  /* ── Alone che segue il puntatore sulle schede ───────────────────────
     Solo dove c'e' un puntatore vero: sul telefono non ha senso e
     costerebbe calcoli a ogni tocco. */
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches && !calmo.matches) {
    document.querySelectorAll('.carta').forEach((carta) => {
      carta.addEventListener('pointermove', (e) => {
        const r = carta.getBoundingClientRect();
        carta.style.setProperty('--mx', `${e.clientX - r.left}px`);
        carta.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    });
  }

  /* ── Banner dei cookie ──────────────────────────────────────────── */
  const banner = document.getElementById('cookie-banner');
  if (banner) {
    let scelta = null;
    try {
      scelta = localStorage.getItem('cookie_consent');
    } catch (e) {
      // Navigazione privata o archiviazione bloccata: si mostra comunque il
      // banner, semplicemente la scelta non resta memorizzata.
    }

    if (!scelta) {
      setTimeout(() => {
        banner.style.transform = 'translateY(0)';
      }, 900);
    }

    const chiudi = (valore) => {
      try {
        localStorage.setItem('cookie_consent', valore);
      } catch (e) {
        /* niente da fare: la scelta vale solo per questa visita */
      }
      banner.style.transform = 'translateY(100%)';
    };

    document.getElementById('cookie-accept')?.addEventListener('click', () => chiudi('all'));
    document.getElementById('cookie-reject')?.addEventListener('click', () => chiudi('necessary'));
  }
})();
