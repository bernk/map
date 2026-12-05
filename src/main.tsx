import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { flushWrites, openLibrary, saveSnapshot } from './model/store';
import { registerServiceWorker } from './ui/appUpdate';

openLibrary();
registerServiceWorker();
// Write any queued edits right away when the page is hidden or closed (they'd otherwise wait a moment).
// Then save the startup snapshot, so the next start is quick.
const hidden = () => void flushWrites().then(saveSnapshot, () => {});
addEventListener('pagehide', hidden);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && hidden());

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') import('./testHooks');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
