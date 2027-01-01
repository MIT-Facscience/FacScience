import { createContext, useContext } from "react";

export interface AdmissionSettings {
  idAnnee: number;
  anneeUniversitaire: string;
  inscriptionsOuvertes: boolean;
}

export interface PublicRouteSetting {
  path: string;
  label: string;
  enabled: boolean;
  configuredEnabled?: boolean;
  opensAt?: string | null;
  closesAt?: string | null;
  parentPath?: string | null;
  parentEnabled?: boolean | null;
}

interface AdmissionContextValue {
  routes: PublicRouteSetting[] | null;
  settings: AdmissionSettings | null;
  loading: boolean;
  error: boolean;
  refresh: () => Promise<void>;
}

export const AdmissionContext = createContext<AdmissionContextValue | null>(null);

export function useAdmission() {
  const context = useContext(AdmissionContext);
  if (!context) throw new Error("useAdmission requires AdmissionProvider");
  return context;
}
