import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import "./inscription-landing.css";

export function InscriptionLayout({
  academicYear,
  hideHeader = false,
  children,
}: {
  academicYear?: string;
  hideHeader?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="registration-page" aria-busy={!academicYear}>
      <div className="registration-container">
        {!hideHeader && (
          <header className="registration-heading">
            <div className="registration-title">
              <h1>Inscription</h1>
              <p className="registration-year">
                <span className="registration-year-label">Année universitaire </span>
                {academicYear ? (
                  <span>{academicYear}</span>
                ) : (
                  <span className="registration-year-placeholder" aria-label="Chargement de l’année universitaire" />
                )}
              </p>
            </div>
            <Link className="registration-authorized" to="/admission/inscription/autorises">
              Étudiants autorisés
            </Link>
          </header>
        )}
        {children}
      </div>
    </main>
  );
}
