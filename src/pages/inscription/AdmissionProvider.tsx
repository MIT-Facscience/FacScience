import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { requestAdmissionSettings } from "./admission-request";
import { AdmissionContext } from "./admission-context";
import type { AdmissionSettings, PublicRouteSetting } from "./admission-context";

export function AdmissionProvider({ children }: { children: ReactNode }) {
  const [routes, setRoutes] = useState<PublicRouteSetting[] | null>(null);
  const [settings, setSettings] = useState<AdmissionSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    let responseMissingYear = false;
    setError(false);
    try {
      const response = await requestAdmissionSettings();
      responseMissingYear = response?.status === 404;
      if (!response?.ok) throw new Error("Admission settings unavailable");
      const data = response.data;
      if (!data || typeof data !== "object" || !("idAnnee" in data) || !("anneeUniversitaire" in data) || !("routes" in data) ||
          typeof data.idAnnee !== "number" || typeof data.anneeUniversitaire !== "string" ||
          !Array.isArray(data.routes) || !data.routes.every((r: PublicRouteSetting) =>
            typeof r.path === "string" && typeof r.enabled === "boolean")) {
        throw new Error("Invalid public route settings");
      }
      const inscription = data.routes.find((r: PublicRouteSetting) => r.path === "/admission/inscription");
      if (!inscription) throw new Error("Missing inscription settings");
      if (!controller.signal.aborted) {
        setRoutes(data.routes);
        setSettings({ idAnnee: data.idAnnee, anneeUniversitaire: data.anneeUniversitaire,
          inscriptionsOuvertes: inscription.enabled });
      }
    } catch {
      if (!controller.signal.aborted) {
        if (responseMissingYear) { setRoutes(null); setSettings(null); }
        setError(true);
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const reload = () => { void refresh(); };
    reload();
    window.addEventListener("focus", reload);
    const interval = window.setInterval(() => { if (!document.hidden) reload(); }, 10_000);
    return () => {
      request.current?.abort();
      window.removeEventListener("focus", reload);
      window.clearInterval(interval);
    };
  }, [refresh]);

  useEffect(() => {
    const next = routes?.flatMap(route => [route.opensAt, route.closesAt])
      .filter((date): date is string => !!date)
      .map(date => new Date(date).getTime()).filter(time => time > Date.now())
      .sort((a, b) => a - b)[0];
    if (!next) return;
    const timer = window.setTimeout(() => void refresh(), Math.min(next - Date.now() + 100, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [routes, refresh]);

  return (
    <AdmissionContext.Provider value={{ settings, routes, loading, error, refresh }}>
      {children}
    </AdmissionContext.Provider>
  );
}
