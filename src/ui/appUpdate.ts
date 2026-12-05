import { flushWrites } from '../model/store';
import { toast } from './toasts';

/**
 * Registers the service worker that keeps the app usable offline (production builds only), and offers
 * new versions: a deploy installs in the background, then a message offers to reload into it. Nothing
 * switches versions under you mid-task.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      const offer = (w: ServiceWorker) => {
        toast('A new version of Waymark is ready.', 'info', 0, {
          key: 'app-update',
          action: { label: 'Reload', run: () => switchTo(w) },
        });
      };
      // Only offer an update when replacing a running version, not on the first install.
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
        });
      });
      // Long-lived tabs: look for a new version when the app comes back to the foreground, at most hourly.
      let lastCheck = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > 3_600_000) {
          lastCheck = Date.now();
          reg.update().catch(() => {});
        }
      });
    } catch (err) {
      console.warn('Offline support unavailable:', err);
    }
  });
}

async function switchTo(w: ServiceWorker) {
  await flushWrites().catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  w.postMessage({ type: 'SKIP_WAITING' });
}
