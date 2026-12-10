// Dati dal pannello admin: vetrina clienti, banner promo, visibilita' delle
// sezioni, moduli contatti e partner. Spostato qui dall'HTML, invariato: e'
// codice gia' collaudato, non c'era ragione di riscriverlo insieme alla
// grafica.
window.addEventListener('load', async () => {
  const [{ db }, { collection, addDoc, serverTimestamp, doc, getDoc, getDocs }] = await Promise.all([
    import('./firebase-config.js'),
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js'),
  ]);

  // ── VETRINA CLIENTI (gestita dal pannello admin) ──────────────
  (async () => {
    const escV = (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    // Sulle card dei clienti resta solo il link al sito: il sito pubblico
    // parla di creazione siti web, i profili social non c'entrano. I social
    // si riconoscono dal dominio e non dall'etichetta, cosi' restano
    // nascosti comunque sia stato scritto il nome del link, e un indirizzo
    // che ha 'ig' o 'fbclid' solo nei parametri di tracciamento non viene
    // scambiato per un social.
    const SOCIAL = ['instagram.com', 'tiktok.com', 'facebook.com', 'fb.com',
      'threads.net', 'threads.com', 'x.com', 'twitter.com', 'youtube.com',
      'youtu.be', 'linkedin.com', 'pinterest.com', 'pinterest.it',
      'snapchat.com', 'wa.me', 'whatsapp.com', 't.me', 'telegram.me'];
    const social = (l) => {
      try {
        const host = new URL(l.url, 'https://x').hostname.toLowerCase().replace(/^www\./, '');
        return SOCIAL.some(d => host === d || host.endsWith('.' + d));
      } catch {
        return SOCIAL.some(d => (l.url || '').toLowerCase().includes(d));
      }
    };
    try {
      const snap = await getDocs(collection(db, 'showcase'));
      const items = snap.docs.map(d => d.data())
        .filter(v => v && (v.nome || v.logo))
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
      if (!items.length) return;

      // Il sito del cliente, fotografato: sta in img/vetrina con il nome del
      // dominio. Non c'e' un elenco da tenere aggiornato — se il file c'e'
      // la foto compare, se manca la scheda resta quella di prima.
      const dominio = (links) => {
        for (const l of links) {
          try { return new URL(l.url, 'https://x').hostname.toLowerCase().replace(/^www\./, ''); }
          catch { /* link scritto male: si passa al successivo */ }
        }
        return '';
      };

      const wrap = document.getElementById('clienti-scroll');
      wrap.innerHTML = items.map(v => {
        const links = (v.links || []).filter(l => l && l.url && !social(l)).slice(0, 4);
        const host = dominio(links);
        return `<article class="cliente">
            ${host ? `<div class="cliente-scatto" data-scatto="img/vetrina/${escV(host)}.webp"></div>` : ''}
            <div class="cliente-corpo">
              <div class="cliente-logo">${v.logo ? `<img src="${escV(v.logo)}" alt="${escV(v.nome)}" loading="lazy">` : ''}</div>
              <h3>${escV(v.nome || '')}</h3>
              ${v.descrizione ? `<p>${escV(v.descrizione)}</p>` : ''}
              ${links.length ? `<div class="cliente-link">${links.map(l =>
                `<a href="${escV(l.url)}" target="_blank" rel="noopener noreferrer">${escV(l.label || 'Apri')}</a>`
              ).join('')}</div>` : ''}
            </div>
          </article>`;
      }).join('');

      // Le foto si caricano una per una e compaiono solo quando sono
      // arrivate davvero: se il file non c'e' il riquadro sparisce e la
      // scheda resta valida lo stesso.
      wrap.querySelectorAll('.cliente-scatto').forEach(box => {
        const src = box.getAttribute('data-scatto');
        const nome = box.closest('.cliente')?.querySelector('h3')?.textContent || '';
        const img = new Image();
        img.decoding = 'async';
        img.alt = nome ? 'Il sito di ' + nome : '';
        // L'immagine va messa nella pagina PRIMA di darle l'indirizzo:
        // un'immagine staccata dal documento con loading="lazy" non parte
        // mai, e il riquadro resterebbe vuoto per sempre.
        box.appendChild(img);
        img.loading = 'lazy';
        img.addEventListener('load', () => box.classList.add('carico'));
        img.addEventListener('error', () => box.remove());
        img.src = src;
      });

      document.getElementById('clienti').style.display = '';
      // ── Vetrina: scorrimento con le frecce ──────────────────────
      // Niente rotazioni ne' movimenti legati allo scroll della pagina: due
      // frecce che spostano di una scheda per volta, e si spengono ai bordi.
      const prec = document.getElementById('clienti-prev');
      const succ = document.getElementById('clienti-next');
      if (prec && succ) {
        const passo = () => {
          const card = wrap.querySelector('.cliente');
          if (!card) return wrap.clientWidth;
          const gap = parseFloat(getComputedStyle(wrap).columnGap) || 0;
          // offsetWidth e non il rettangolo a schermo: e' la larghezza di
          // layout, immune a eventuali trasformazioni
          return card.offsetWidth + gap;
        };
        const aggiorna = () => {
          const max = wrap.scrollWidth - wrap.clientWidth;
          const scorribile = max > 2;
          prec.hidden = succ.hidden = !scorribile;
          prec.disabled = wrap.scrollLeft <= 2;
          succ.disabled = wrap.scrollLeft >= max - 2;
        };
        prec.addEventListener('click', () => wrap.scrollBy({ left: -passo(), behavior: 'smooth' }));
        succ.addEventListener('click', () => wrap.scrollBy({ left:  passo(), behavior: 'smooth' }));
        wrap.addEventListener('scroll', aggiorna, { passive: true });
        window.addEventListener('resize', aggiorna);
        aggiorna();
      }
    } catch (_) { /* vetrina non disponibile: la sezione resta nascosta */ }
  })();

  // ── CONFIG: promo + site settings in parallel ─────────────────
  const [promoSnap, siteSnap] = await Promise.all([
    getDoc(doc(db, 'config', 'promo')),
    getDoc(doc(db, 'config', 'site')),
  ]).catch(() => [null, null]);

  // ── SITE SETTINGS (visibilità sezioni) ────────────────────────
  if (siteSnap?.exists()) {
    const { partnerVisible } = siteSnap.data();
    if (partnerVisible === false) {
      const sec = document.getElementById('partner');
      if (sec) sec.style.display = 'none';
      document.querySelectorAll('a[href="#partner"]').forEach(el => {
        const li = el.closest('li');
        if (li) li.remove(); else el.remove();
      });
    }
  }

  // ── PROMO BANNER ──────────────────────────────────────────────
  (async () => {
    try {
      const snap = promoSnap;
      if (!snap?.exists()) return;
      const { enabled, startDate, endDate, noExpiry } = snap.data();
      if (!enabled) return;
      const now = new Date();
      if (!noExpiry) {
        if (!endDate) return;
        const end = new Date(endDate);
        if (end <= now) return;
        if (startDate && new Date(startDate) > now) return;
      }
      const bar = document.getElementById('promo-bar');
      const nav = document.querySelector('nav');
      const barCd = document.getElementById('bar-cd');
      if (noExpiry && barCd) barCd.style.display = 'none';
      bar.style.display = 'block';
      const barH = bar.offsetHeight;
      if (nav) nav.style.top = barH + 'px';
      document.body.style.paddingTop = barH + 'px';
      document.body.classList.add('promo-active');
      const svc = document.getElementById('service');
      if (svc) { svc.value = 'social'; document.getElementById('service-group').style.display = 'none'; }
      if (!noExpiry) {
        const end = new Date(endDate);
        const pad = n => String(n).padStart(2,'0');
        const pkgCd = document.getElementById('pkg-countdown');
        if (pkgCd) pkgCd.style.display = '';
        let pkgVisible = true;
        if (pkgCd && 'IntersectionObserver' in window) {
          new IntersectionObserver(([e]) => { pkgVisible = e.isIntersecting; }, { threshold: 0 }).observe(pkgCd);
        }
        const tick = () => {
          const diff = end - new Date();
          if (diff <= 0) {
            clearInterval(timer);
            bar.style.display = 'none';
            if (pkgCd) pkgCd.style.display = 'none';
            if (nav) nav.style.top = '';
            document.body.style.paddingTop = '';
            document.body.classList.remove('promo-active');
            const sg = document.getElementById('service-group');
            if (sg) sg.style.display = '';
            return;
          }
          const d = Math.floor(diff / 86400000);
          const h = Math.floor((diff % 86400000) / 3600000);
          const m = Math.floor((diff % 3600000) / 60000);
          const s = Math.floor((diff % 60000) / 1000);
          document.getElementById('bar-cd-days').textContent  = pad(d);
          document.getElementById('bar-cd-hours').textContent = pad(h);
          document.getElementById('bar-cd-mins').textContent  = pad(m);
          document.getElementById('bar-cd-secs').textContent  = pad(s);
          if (pkgCd && pkgVisible) {
            document.getElementById('pkg-cd-days').textContent  = pad(d);
            document.getElementById('pkg-cd-hours').textContent = pad(h);
            document.getElementById('pkg-cd-mins').textContent  = pad(m);
            document.getElementById('pkg-cd-secs').textContent  = pad(s);
          }
        };
        tick();
        const timer = setInterval(tick, 1000);
      }
    } catch(e) { console.warn('promo', e); }
  })();

  const pForm = document.getElementById('partner-form');
  const pBtn  = document.getElementById('partner-submit');
  const pSucc = document.getElementById('partner-success');

  // Contact form
  const cForm = document.getElementById('contact-form');
  const cSucc = document.getElementById('form-success');
  if (cForm) {
    cForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cBtn = cForm.querySelector('button[type="submit"]');
      const cBtnText = cBtn.querySelector('.btn-text');
      cBtnText.textContent = 'Invio in corso…';
      cBtn.style.opacity = '.7';
      cBtn.style.pointerEvents = 'none';
      try {
        const contactName = document.getElementById('name').value.trim();
        await addDoc(collection(db, 'contacts'), {
          name:      contactName,
          email:     document.getElementById('email').value.trim(),
          phone:     document.getElementById('contact-phone').value.trim(),
          service:   document.getElementById('service').value,
          message:   document.getElementById('message').value.trim(),
          status:    'new',
          createdAt: serverTimestamp(),
        });
        fetch('https://astra-notify.jacopopelliccione.workers.dev/api/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'contact', name: contactName }),
        }).catch(() => {});
        cSucc.classList.add('show');
        cForm.reset();
        setTimeout(() => cSucc.classList.remove('show'), 6000);
      } catch (err) {
        console.error('Contact form error:', err);
        cBtnText.textContent = 'Errore. Riprova.';
        setTimeout(() => { cBtnText.textContent = 'Invia messaggio'; }, 3000);
      }
      cBtn.style.opacity = '';
      cBtn.style.pointerEvents = '';
      if (!cSucc.classList.contains('show')) cBtnText.textContent = 'Invia messaggio';
    });
  }

  if (pForm) {
    pForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btnText = pBtn.querySelector('.btn-text');
      btnText.textContent = 'Invio in corso…';
      pBtn.style.opacity = '.7';
      pBtn.style.pointerEvents = 'none';
      try {
        const partnerCompany = document.getElementById('p-company').value.trim();
        await addDoc(collection(db, 'partners'), {
          companyName: partnerCompany,
          email:       document.getElementById('p-email').value.trim(),
          message:     document.getElementById('p-message').value.trim(),
          status:      'pending',
          createdAt:   serverTimestamp(),
        });
        fetch('https://astra-notify.jacopopelliccione.workers.dev/api/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'partner', companyName: partnerCompany }),
        }).catch(() => {});
        pSucc.classList.add('show');
        pForm.reset();
        setTimeout(() => pSucc.classList.remove('show'), 6000);
      } catch (err) {
        console.error('Partner form error:', err);
        btnText.textContent = 'Errore. Riprova.';
        setTimeout(() => { btnText.textContent = 'Invia candidatura'; }, 3000);
      }
      pBtn.style.opacity = '';
      pBtn.style.pointerEvents = '';
      if (!pSucc.classList.contains('show')) btnText.textContent = 'Invia candidatura';
    });
  }
});
