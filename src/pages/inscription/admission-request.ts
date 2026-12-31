import { BACKEND_ADMIN_URL } from "@/lib/api";

interface AdmissionResponse {
  ok: boolean;
  status: number;
  data: unknown;
}

declare global {
  interface Window {
    __facScienceAdmission?: Promise<AdmissionResponse | null>;
  }
}

let pending = window.__facScienceAdmission;
delete window.__facScienceAdmission;

// Share the early HTML request and overlapping refreshes, including StrictMode.
export function requestAdmissionSettings() {
  pending ??= fetch(`${BACKEND_ADMIN_URL}/api/Settings/public-routes`, { cache: "no-store" })
    .then(async response => ({
      ok: response.ok,
      status: response.status,
      data: response.ok ? await response.json() as unknown : null,
    }))
    .catch(() => null);
  const request = pending;
  void request.finally(() => { if (pending === request) pending = undefined; });
  return request;
}
