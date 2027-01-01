import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LockKeyhole, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAdmission } from "./admission-context";
import InscriptionPage from "./page";
import { InscriptionPreview } from "./InscriptionPreview";
import { registrationPeriods } from "./registration-periods";

export default function InscriptionAccess() {
  const { settings, routes, loading, error, refresh } = useAdmission();
  const { t } = useTranslation("navigation");
  if (loading || (!settings && !error)) return <InscriptionPreview />;

  const registrationsEnabled = routes?.find(route => route.path === "/admission/inscription")?.configuredEnabled
    ?? settings?.inscriptionsOuvertes;
  if (!settings || !registrationsEnabled) {
    const unavailable = !settings;
    const Icon = unavailable ? AlertCircle : LockKeyhole;
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-5 px-6 py-16 text-center">
        <Icon className="size-12 text-primary" aria-hidden="true" />
        <h1 className="text-2xl font-bold">
          {t(unavailable ? "registrationStatus.unavailableTitle" : "registrationStatus.closedTitle")}
        </h1>
        <p className="text-muted-foreground" role={unavailable ? "alert" : undefined}>
          {unavailable
            ? t("registrationStatus.unavailable")
            : t("registrationStatus.closed", { annee: settings.anneeUniversitaire })}
        </p>
        {unavailable ? (
          <Button onClick={() => { void refresh(); }}>{t("registrationStatus.retry")}</Button>
        ) : (
          <Button asChild><Link to="/contact">{t("contact")}</Link></Button>
        )}
      </div>
    );
  }

  return <InscriptionPage key={settings.idAnnee} academicYear={settings.anneeUniversitaire} periods={registrationPeriods(routes!)} />;
}
