import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { Menu } from "lucide-react";
import { InscriptionPreview } from "./InscriptionPreview";

// No academic year or opening state is frozen into the generated HTML.
export function renderRegistrationPreview() {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={["/admission/inscription"]}>
      <div data-registration-preview>
        <header className="registration-nav-preview">
          <a href="/">
            <img src="/fac-science.jpg" width={40} height={40} alt="Logo Faculté des Sciences" />
            <span>
              <strong>Faculté des Sciences</strong>
              <small>Université d’Antananarivo</small>
            </span>
          </a>
          <Menu size={24} aria-hidden="true" />
        </header>
        <InscriptionPreview />
      </div>
    </MemoryRouter>,
  );
}
