// Pulsanti Accedi / Registrati / Pannello in alto a destra.
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const el = (id) => document.getElementById(id);
const loggedOut = ['nav-login','nav-register','mob-login','mob-register'];
const panelIds  = ['nav-panel','mob-panel'];
const logoutIds = ['nav-logout','mob-logout'];
const show = (id, on) => { const n = el(id); if (n) n.style.display = on ? '' : 'none'; };

function setState(state) {
  // state: 'out' | 'admin' | 'client' | 'registered'
  loggedOut.forEach(id => show(id, state === 'out'));
  logoutIds.forEach(id => show(id, state !== 'out'));

  const isPanel = state === 'admin' || state === 'client';
  panelIds.forEach(id => show(id, isPanel));

  if (isPanel) {
    const label = state === 'admin' ? 'Pannello Admin' : 'Pannello Cliente';
    const href  = state === 'admin' ? '/admin/dashboard.html' : '/client/dashboard.html';
    panelIds.forEach(id => { const n = el(id); if (n) { n.textContent = label; n.href = href; } });
  }
}

// Safe read of a user's OWN doc — permission errors treated as "not present"
async function ownDocExists(path, uid) {
  try {
    const snap = await getDoc(doc(db, path, uid));
    return snap.exists();
  } catch (_) {
    return false;
  }
}

setState('out');

onAuthStateChanged(auth, async (user) => {
  if (!user) { setState('out'); return; }
  if (await ownDocExists('admins', user.uid))       { setState('admin');  return; }
  if (await ownDocExists('clients', user.uid))      { setState('client'); return; }
  setState('registered'); // registrato ma senza ruolo: accede e basta
});

logoutIds.forEach(id => {
  const n = el(id);
  if (n) n.addEventListener('click', (e) => { e.preventDefault(); signOut(auth); });
});
