import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { useObjects } from './model/store';

if (import.meta.env.DEV) (window as unknown as { objects: typeof useObjects }).objects = useObjects;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
