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

  /* ── Barra di avanzamento e bordo dell'intestazione ─────────────── */
  const avanzamento = document.getElementById('avanzamento');
  const intestazione = document.getElementById('intestazione');
  let inCoda = false;

  function allaLettura() {
    inCoda = false;

    if (intestazione) {
      intestazione.classList.toggle('staccata', window.scrollY > 8);
    }

    if (avanzamento && !calmo.matches) {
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
  window.addEventListener('resize', allaScroll);
  allaLettura();

  /* ── Passo del metodo che si sta leggendo ───────────────────────────
     Il numero del passo attivo si accende. Serve a rendere leggibile una
     sequenza mentre la si scorre, invece di lasciarla un elenco piatto. */
  const passi = document.querySelectorAll('.passo');
  if (passi.length && !calmo.matches && 'IntersectionObserver' in window) {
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
