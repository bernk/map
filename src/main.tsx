import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { flushWrites, openLibrary, useObjects } from './model/store';
import { registerServiceWorker } from './ui/appUpdate';

openLibrary();
registerServiceWorker();
// Write any queued edits right away when the page is hidden or closed (they'd otherwise wait a moment).
addEventListener('pagehide', () => void flushWrites());
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void flushWrites());

if (import.meta.env.DEV) (window as unknown as { objects: typeof useObjects }).objects = useObjects;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
