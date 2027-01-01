import { BACKEND_ADMIN_URL } from "@/lib/api";

export type Portal = { idPortail: number; nomPortail: string; estAcademique: boolean };
export type Candidate = { id: string; bacNumber: string; prenom: string; anneeBacc: string; portail: string; rang: number | null; statut: string };
export type Results = { data: Candidate[]; currentPage: number; totalPages: number; totalItems: number; pageSize: number; idAnnee: number };
export type Filters = { academic: boolean; portal: string; status: string; search: string; page: number; size: number };

const cache = new Map<string, { data: Results; expires: number }>();
const pending = new Map<string, { promise: Promise<Results>; controller: AbortController; users: number; timer?: ReturnType<typeof setTimeout> }>();
const cacheDuration = 15_000;

export async function getResults(filters: Filters, year: number, signal: AbortSignal, fresh = true): Promise<Results> {
  const response = await fetch(BACKEND_ADMIN_URL + "/api/Selection/list-result", {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal,
    body: JSON.stringify({ idAnnee: year, estAcademique: filters.academic, idPortail: filters.portal === "all" ? undefined : Number(filters.portal),
      status: filters.status, searchTerm: filters.search.trim(), pageNumber: filters.page, pageSize: filters.size, fresh }),
  });
  if (response.status === 409) throw new Error("L’année active a changé. Actualisez les résultats.");
  if (!response.ok) throw new Error("Impossible de charger les résultats. Réessayez.");
  const data: Results = await response.json();
  if (data.idAnnee !== year || !Array.isArray(data.data)) throw new Error("Les résultats ont changé. Actualisez la page.");
  return data;
}

// Short-lived, year-scoped memory only. Exports always use getResults for fresh data.
export function getCachedResults(filters: Filters, year: number, signal: AbortSignal, fresh = false): Promise<Results> {
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  const key = JSON.stringify([year, filters.academic, filters.portal, filters.status, filters.search.trim(), filters.page, filters.size]);
  const cached = cache.get(key);
  if (!fresh && cached && cached.expires > Date.now()) return Promise.resolve(cached.data);
  const pendingKey = fresh ? `${key}:fresh` : key;
  let entry = pending.get(pendingKey);
  if (!entry) {
    const controller = new AbortController();
    entry = { controller, users: 0, promise: getResults(filters, year, controller.signal, fresh).then(data => {
      if (cache.size >= 32) cache.delete(cache.keys().next().value!);
      cache.set(key, { data, expires: Date.now() + cacheDuration });
      return data;
    }).finally(() => { pending.delete(pendingKey); }) };
    pending.set(pendingKey, entry);
  }
  const request = entry;
  clearTimeout(request.timer);
  request.users++;
  return new Promise<Results>((resolve, reject) => {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      signal.removeEventListener("abort", abort);
      request.users--;
      // Let a remount subscribe before cancelling a shared request (React StrictMode).
      if (!request.users) request.timer = setTimeout(() => request.controller.abort(), 0);
    };
    const abort = () => { release(); reject(new DOMException("Aborted", "AbortError")); };
    signal.addEventListener("abort", abort, { once: true });
    request.promise.then(value => { if (!released) { release(); resolve(value); } }, error => { if (!released) { release(); reject(error); } });
  });
}

let portalCache: { data: Portal[]; expires: number } | null = null;
let portalRequest: Promise<Portal[]> | null = null;
export function getPortals(): Promise<Portal[]> {
  if (portalCache && portalCache.expires > Date.now()) return Promise.resolve(portalCache.data);
  if (portalRequest) return portalRequest;
  portalRequest = fetch(BACKEND_ADMIN_URL + "/api/Selection/list-portail", { method: "POST" })
    .then(response => { if (!response.ok) throw new Error(); return response.json(); })
    .then((data: Portal[]) => {
      if (!Array.isArray(data)) throw new Error();
      portalCache = { data, expires: Date.now() + 60_000 };
      return data;
    }).finally(() => { portalRequest = null; });
  return portalRequest;
}
