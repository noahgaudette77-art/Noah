import { StrictMode, startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
// the WHOOP-style layer, after the app's own rules (an @import below them would be dropped)
import './styles/whoop.css';
import App from './App';
import { startAutoBackup } from './lib/backup';
import { installSound } from './lib/sound';
import { installPress } from './motion/press';
import { installScroll } from './motion/scroll';

// the app's sense of touch: pressed states with their tick and haptic, the scroll-driven header, the sound model
installPress();
installScroll();
installSound();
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

// The first render is a transition: React builds the first screen in short slices instead of one long task, so
// the page stays responsive while it starts. Until it lands, index.html's own launch mark is on screen.
const root = createRoot(document.getElementById('root')!);
startTransition(() => {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
