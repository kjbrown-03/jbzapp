import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';
import { setSessionLostHandler } from './lib/api';
import { useSession } from './store/session';

// Refresh token mort : on retombe sur l'ecran de connexion sans recharger.
setSessionLostHandler(() => useSession.getState().setUser(null));

// `registerType: 'autoUpdate'` : la nouvelle version s'installe seule.
registerSW({ immediate: true });

const container = document.getElementById('root');
if (!container) throw new Error('Element #root introuvable');

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
