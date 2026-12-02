import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initI18n } from './lib/i18n';

initI18n();
console.log('%cMasroufi%c — designed & built by Fatma Salah', 'color:#2dd4bf;font-weight:700;font-size:14px', 'color:#9db3b2');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
