import { InscriptionChoices } from "./InscriptionChoices";
import { InscriptionLayout } from "./InscriptionLayout";

export function InscriptionPreview() {
  return (
    <InscriptionLayout>
      <InscriptionChoices disabled />
    </InscriptionLayout>
  );
}
