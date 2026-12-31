function apiUrl(service: string, configuredUrl: string | undefined) {
  if (import.meta.env.DEV && configuredUrl) {
    return new URL(`/__api/${service}`, window.location.origin).href;
  }
  return configuredUrl?.replace(/\/+$/, "");
}

export const BACKEND_URL = apiUrl("facsciences", import.meta.env.VITE_BACKEND_FACSCIENCES);
export const BACKEND_ADMIN_URL = apiUrl("admin", import.meta.env.VITE_BACKEND_ADMIN || "/admin");
export const BACKEND_PREINSCRIPTION_URL = apiUrl("preinscription", import.meta.env.VITE_BACKEND_PREINSCRIPTION);
export const BACKEND_WEBSERVICES_URL = apiUrl("webservices", import.meta.env.VITE_BACKEND_WEBSERVICES);
