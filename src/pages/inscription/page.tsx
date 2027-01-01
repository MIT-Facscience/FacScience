import { lazy, Suspense, useEffect, useState } from "react";
import { Loader } from "@/components/ui/loader";
import { InscriptionLayout } from "./InscriptionLayout";
import { readRegistrationDraft } from "./registration-draft";
import type { RegistrationPeriods } from "./registration-periods";
import {
  InscriptionChoices,
  type RegistrationFlow,
} from "./InscriptionChoices";

const loadInscriptionForm = () => import("./InscriptionForm");
const InscriptionForm = lazy(loadInscriptionForm);

export default function InscriptionPage({
  academicYear,
  periods,
}: {
  academicYear: string;
  periods: RegistrationPeriods;
}) {
  const [draft] = useState(() => readRegistrationDraft(academicYear));
  const [flow, setFlow] = useState<RegistrationFlow | null>(draft?.flow ?? null);
  const [isComplete, setIsComplete] = useState(false);

  useEffect(() => {
    if (draft) return;
    window.history.replaceState(
      {
        ...window.history.state,
        step: "selection",
        formStep: 0,
        mode: "choice",
        flow: null,
      },
      "",
    );
  }, [draft]);

  function start(value: RegistrationFlow) {
    if (!periods[value].enabled) return;
    const step = value === "others" ? "others-form" : "l1-form";
    window.history.pushState(
      {
        ...window.history.state,
        step,
        formStep: 0,
        mode: "choice",
        flow: value,
      },
      "",
    );
    setFlow(value);
  }

  return (
    <InscriptionLayout academicYear={academicYear} hideHeader={isComplete}>
      {flow ? (
        <Suspense
          fallback={
            <div
              role="status"
              className="mx-auto flex min-h-64 max-w-2xl items-center justify-center gap-3 rounded-xl border border-slate-200/80 bg-white text-sm text-slate-500"
            >
              <Loader className="text-primary" />
              Chargement du formulaire…
            </div>
          }
        >
          <InscriptionForm
            academicYear={academicYear}
            initialFlow={flow}
            initialDraft={draft}
            onCompletionChange={setIsComplete}
            periods={periods}
          />
        </Suspense>
      ) : (
        <InscriptionChoices periods={periods} onSelect={start} onIntent={() => { void loadInscriptionForm().catch(() => {}); }} />
      )}
    </InscriptionLayout>
  );
}
