import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import App from './App';
import { startAutoBackup } from './lib/backup';
import { installPressBloom } from './lib/fx';

installPressBloom();
// PREVIEW ONLY: ?skin=next anywhere in the URL turns on the preview skin for this tab (skin=live turns it off)
try {
  const u = location.href;
  if (u.includes('skin=next')) sessionStorage.setItem('tempo-skin', 'next');
  if (u.includes('skin=live')) sessionStorage.removeItem('tempo-skin');
  if (sessionStorage.getItem('tempo-skin') === 'next') document.documentElement.classList.add('next');
} catch { /* private mode */ }
import { registerSW } from 'virtual:pwa-register';

// Offline copy for the gym, but never a stale one: when a new version is published the page swaps to it
// by itself, and it checks for one whenever the app comes back to the foreground.
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void reg.update(); });
    setInterval(() => void reg.update(), 30 * 60 * 1000);
  },
});
void updateSW;

startAutoBackup();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
