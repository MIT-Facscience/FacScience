import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.tsx";
import { AdmissionProvider } from "./pages/inscription/AdmissionProvider";
import {
  SiteErrorBoundary,
  SiteLoading,
} from "./components/site-error-boundary";
import "./index.css";
import "./i18n";

const root = createRoot(document.getElementById("root")!);
root.render(
  <StrictMode>
    <SiteErrorBoundary>
      <Suspense fallback={<SiteLoading />}>
        <BrowserRouter>
          <AdmissionProvider>
            <App />
          </AdmissionProvider>
        </BrowserRouter>
      </Suspense>
    </SiteErrorBoundary>
  </StrictMode>,
);
