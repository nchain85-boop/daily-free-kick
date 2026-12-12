// Installability and offline support: registers the service worker (production
// builds only) and drives the "Add to your home screen" card in the menu.

const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initPWA({ onInstalled } = {}) {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  const card = document.getElementById('install');
  const btn = document.getElementById('btn-install');
  const sub = document.getElementById('install-sub');
  if (!card || standalone()) return;

  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    card.hidden = false;
  });

  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    deferred = null;
    if (choice && choice.outcome === 'accepted') card.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    card.hidden = true;
    onInstalled?.();
  });

  // iOS Safari has no install prompt: explain the Share menu route instead.
  if (isIOS()) {
    card.classList.add('ios');
    sub.textContent = 'Tap the Share button, then “Add to Home Screen”. Plays full screen and offline.';
    card.hidden = false;
  }
}
