import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { PlatformAdminApp } from './components/control/PlatformAdminApp';

const isPlatformAdmin =
  window.location.pathname.startsWith('/admin') ||
  window.location.hostname.toLowerCase().startsWith('admin.');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isPlatformAdmin ? <PlatformAdminApp /> : <App />}
  </StrictMode>
);
