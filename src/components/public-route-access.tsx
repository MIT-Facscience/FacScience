import { usePublicRouteAccess } from "@/lib/use-public-route-access";
import { Fragment, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAdmission } from "@/pages/inscription/admission-context";

export function PublicRouteAccess({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { routes, settings, loading, refresh } = useAdmission();
  const enabled = usePublicRouteAccess()(pathname);
  const { t } = useTranslation("navigation");
  const previewRegistration = loading && pathname.replace(/\/+$/, "").toLowerCase() === "/admission/inscription";
  if (previewRegistration) return children;

  if (loading || !routes) return <main className="flex min-h-[65vh] items-center justify-center px-6 pt-28 text-center">
    {loading ? <p role="status">{t("publicPages.loading")}</p> : <div>
      <p role="alert">{t("publicPages.error")}</p>
      <button className="mt-4 underline" onClick={() => void refresh()}>{t("publicPages.retry")}</button>
    </div>}
  </main>;
  if (!enabled && pathname.replace(/\/+$/, "").toLowerCase() !== "/admission/inscription") return <main className="flex min-h-[65vh] items-center justify-center px-6 pt-28 text-center">
    <div><h1 className="text-2xl font-semibold">{t("publicPages.closed")}</h1>
      <p className="mt-3 text-muted-foreground">{t("publicPages.description")}</p></div>
  </main>;
  return pathname.toLowerCase().startsWith("/admission/")
    ? <Fragment key={settings?.idAnnee}>{children}</Fragment>
    : children;
}
