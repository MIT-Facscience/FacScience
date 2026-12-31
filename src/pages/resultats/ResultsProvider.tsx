import type { ReactNode } from "react";
import { ResultsContext } from "./ResultatContext";
import { useAdmission } from "@/pages/inscription/admission-context";

export function ResultsProvider({ children }: { children: ReactNode }) {
  const { routes, loading } = useAdmission();
  const showResults = routes?.some(route => route.path === "/resultats/selection" && route.enabled) ?? false;
  return <ResultsContext.Provider value={{ showResults, loading }}>{children}</ResultsContext.Provider>;
}
