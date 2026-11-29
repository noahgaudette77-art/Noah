import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import App from './App';
import { registerSW } from 'virtual:pwa-register';
import { toast } from './components/ui';
import { getState } from './logic/store';
import { applyUpdate, markWaiting, setUpdater, updateWaiting } from './lib/version';

// Offline copy for the gym, never a stale one and never a reload mid-set: a new version offers itself in a toast,
// and if it is still waiting when the app goes to the background with no session running, it applies itself there.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    markWaiting();
    toast('A new version of Tempo is ready.', { label: 'Update', run: applyUpdate });
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    setUpdater(updateSW, reg);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void reg.update();
      else if (updateWaiting() && !getState().active) applyUpdate();
    });
    setInterval(() => void reg.update(), 30 * 60 * 1000);
  },
});
setUpdater(updateSW);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
