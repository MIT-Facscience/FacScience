import type { PublicRouteSetting } from "./admission-context";

export type RegistrationFlow = "l1" | "others";
export type RegistrationPeriods = Record<RegistrationFlow, PublicRouteSetting>;

export function registrationPeriods(routes: PublicRouteSetting[]): RegistrationPeriods {
  const registration = routes.find(route => route.path === "/admission/inscription")!;
  return {
    l1: routes.find(route => route.path === "/admission/inscription/l1") ?? registration,
    others: routes.find(route => route.path === "/admission/inscription/reinscription") ?? registration,
  };
}

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Indian/Antananarivo", day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function periodLabel(period?: PublicRouteSetting) {
  if (!period) return "";
  if (period.parentEnabled === false || period.configuredEnabled === false) return "Fermée";
  if (!period.enabled) {
    if (period.closesAt && Date.parse(period.closesAt) <= Date.now()) return "Période terminée";
    if (period.opensAt && Date.parse(period.opensAt) > Date.now())
      return "Ouverture le " + dateFormat.format(new Date(period.opensAt));
    return "Fermée";
  }
  return period.closesAt ? "Jusqu’au " + dateFormat.format(new Date(period.closesAt)) : "";
}
