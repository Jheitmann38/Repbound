import { createRoot } from 'react-dom/client';
import { StoreProvider } from './data/store.tsx';
import { App } from './App.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StoreProvider>
    <App />
  </StoreProvider>,
);

// Service worker: offline shell. Updates never activate mid-workout; the user taps "Update now".
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        const announce = (w: ServiceWorker | null) => {
          if (w && navigator.serviceWorker.controller) window.dispatchEvent(new CustomEvent('repbound:update', { detail: w }));
        };
        if (reg.waiting) announce(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          w?.addEventListener('statechange', () => {
            if (w.state === 'installed') announce(w);
          });
        });
      })
      .catch(() => undefined);
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      location.reload();
    });
  });
}
