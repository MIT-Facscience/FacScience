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
let releasedForCamera = false;
window.addEventListener("facsciences:release-for-camera", () => {
  releasedForCamera = true;
  // Also release photos, subscriptions and form state if Chrome keeps this
  // document in its back/forward cache while the camera page is active.
  root.unmount();
  const message = document.createElement("p");
  message.className = "site-startup";
  message.setAttribute("role", "status");
  message.textContent = "Préparation de l’appareil photo…";
  document.getElementById("root")!.replaceChildren(message);
});
window.addEventListener("pageshow", event => {
  if (event.persisted && releasedForCamera) window.location.reload();
});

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
