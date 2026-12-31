import { ArrowRight, GraduationCap, RefreshCcw } from "lucide-react";

export type RegistrationFlow = "l1" | "others";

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
}: {
  onSelect?: (flow: RegistrationFlow) => void;
  onIntent?: () => void;
  disabled?: boolean;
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
        {choices.map(({ value, title, description, icon: Icon }) => (
          <button
            key={value}
            type="button"
            disabled={disabled}
            onClick={() => onSelect?.(value)}
            onPointerEnter={onIntent}
            onFocus={onIntent}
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
            </div>
            <ArrowRight
              className="registration-choice-arrow"
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </section>
  );
}
