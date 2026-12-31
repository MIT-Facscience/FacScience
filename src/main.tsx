import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { AdmissionProvider } from './pages/inscription/AdmissionProvider'
import './index.css';
import "./i18n";

function mount() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <AdmissionProvider>
          <App />
        </AdmissionProvider>
      </BrowserRouter>
    </StrictMode>,
  )
}

// Keep the styled HTML preview visible while the full site stylesheet loads.
const stylesheet = document.querySelector<HTMLLinkElement>('link[data-registration-styles]');
if (stylesheet?.media === 'print') {
  stylesheet.addEventListener('load', mount, { once: true });
  stylesheet.addEventListener('error', mount, { once: true });
} else {
  mount();
}
