import { ArrowRight, GraduationCap, LockKeyhole, RefreshCcw } from "lucide-react";
import { periodLabel, type RegistrationFlow, type RegistrationPeriods } from "./registration-periods";

export type { RegistrationFlow } from "./registration-periods";

const choices = [
  {
    value: "l1",
    title: "Première inscription en L1",
    description: "Académique ou professionnalisante",
    icon: GraduationCap,
  },
  {
    value: "others",
    title: "Réinscription",
    description: "L2, L3, master et redoublement",
    icon: RefreshCcw,
  },
] as const;

export function InscriptionChoices({
  onSelect,
  onIntent,
  disabled = false,
  periods,
}: {
  onSelect?: (flow: RegistrationFlow) => void;
  onIntent?: () => void;
  disabled?: boolean;
  periods?: RegistrationPeriods;
}) {
  return (
    <section
      aria-label="Choisir une inscription"
      className="registration-options"
    >
      <h2 className="registration-options-title">
        Choisir une inscription
      </h2>
      <div className="registration-choices">
        {choices.map(({ value, title, description, icon: Icon }) => {
          const period = periods?.[value];
          const closed = period?.enabled === false;
          const label = periodLabel(period);
          const ActionIcon = closed ? LockKeyhole : ArrowRight;
          return (
            <button
              key={value}
              type="button"
              disabled={disabled || closed}
              data-availability={closed ? "closed" : "open"}
              onClick={() => { if (!closed) onSelect?.(value); }}
              onPointerEnter={closed ? undefined : onIntent}
              onFocus={closed ? undefined : onIntent}
              className="registration-choice"
            >
              <Icon className="registration-choice-icon" strokeWidth={1.7} aria-hidden="true" />
              <div className="registration-choice-text">
                <span className="registration-choice-title">
                  {title}
                </span>
                <span className="registration-choice-description">
                  {description}
                </span>
                {label && <span className="registration-choice-period">{label}</span>}
              </div>
              <ActionIcon
                className="registration-choice-arrow"
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
