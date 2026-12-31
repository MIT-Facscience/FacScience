import { matchPath } from "react-router-dom";
import { useAdmission } from "@/pages/inscription/admission-context";

function canonicalPath(path: string) {
  const normalized = path.replace(/\/+$/, "") || "/";
  if (normalized === "/presentation") return "/presentation/histoire";
  if (normalized === "/admission" || normalized === "/admission/inscription/6e9f2a8b3d1c4e5g7h8i")
    return "/admission/inscription";
  return normalized;
}

export function usePublicRouteAccess() {
  const { routes } = useAdmission();
  return (path: string) => {
    if (!routes) return false;
    const route = routes.find(item => matchPath(item.path, canonicalPath(path)));
    return route?.enabled ?? !canonicalPath(path).toLowerCase().startsWith("/admission/");
  };
}
