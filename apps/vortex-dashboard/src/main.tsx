import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.js';
import { ThemeProvider } from './lib/theme.js';
import './styles/theme.css';

// Set initial theme ASAP to prevent flash of wrong theme
try {
  const stored = localStorage.getItem('vortex.theme') as 'light' | 'dark' | 'vortex' | 'system' | null;
  const pref = stored ?? 'system';
  const resolved =
    pref === 'system'
      ? window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark'
      : (pref as string) === 'vortex' ? 'vortex' : (pref as string) === 'light' || (pref as string) === 'dark' ? pref as 'light'|'dark' : 'dark';
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.classList.add(resolved);
} catch {
  /* ignore */
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </React.StrictMode>,
);
