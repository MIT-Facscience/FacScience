import { usePublicRouteAccess } from "@/lib/use-public-route-access";
import { ChevronDown, Menu } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import PrimaryButton from "./ui/PrimaryButton";
import { useTranslation } from "react-i18next";
import { useAdmission } from "@/pages/inscription/admission-context";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// const SHOW_RESULTS = import.meta.env.VITE_SHOW_RESULTS === 'true';

const presentationItems = [
  { key: "history", to: "/presentation/histoire" },
  { key: "organigram", to: "/presentation/organigramme" },
  { key: "vision", to: "/presentation/vision" },
  { key: "directory", to: "/presentation/annuaires" },
];

const rechercheItems = [
  { key: "labs", to: "/recherche/laboratoires" },
  { key: "publications", to: "/recherche/publications" },
];

const resultItems = [
  { key: "selection", to: "/resultats/selection" },
  { key: "licenceAndMaster", to: "/resultats/LicenceEtMaster" }
];


export default function Navigation() {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const isRegistration = location.pathname.startsWith("/admission/inscription");
  const { i18n, t } = useTranslation("navigation");
  const { settings } = useAdmission();
  const isPageEnabled = usePublicRouteAccess();
  const admissionItems = [
    ...(settings?.inscriptionsOuvertes
      ? [{ key: "inscription", to: "/admission/inscription" }]
      : []),
    { key: "preinscription", to: "/admission/preinscription" },
    { key: "modalites", to: "/admission/modalite" },
    { key: "authorizedList", to: "/admission/inscription/autorises" },
    { key: "bankReferences", to: "/admission/references" },
  ];

  const isActive = (path: string) => location.pathname === path;
  const isActiveParent = (base: string) => location.pathname.startsWith(base);

  const changeLanguage = (lang: string) => {
    i18n.changeLanguage(lang);
  };

  return (
    <div className="ps-no-print min-h-16 bg-gradient-to-br from-slate-50 via-purple-50/30 to-amber-50/20">
      <header className="fixed top-0 left-0 right-0 z-50 w-full">
        <div className="bg-white/95 backdrop-blur-xl border-b border-purple-200/30 shadow-sm">
          <div className="container mx-auto px-4 md:px-6 xl:px-8">
            <div className={`flex items-center justify-between ${isRegistration ? "h-16 sm:h-18" : "h-18"}`}>
              {/* Logo */}
              <Link to="/" className="flex items-center space-x-3">
                <img
                  src="/fac-science.jpg"
                  alt="Logo Faculté des Sciences"
                  width={40}
                  height={40}
                  className="rounded-full"
                />
                <div className="lg:hidden xl:block">
                  <h1 className="text-base sm:text-lg font-semibold text-sidebar-foreground tracking-tight">
                    {t("title")}
                  </h1>
                  <h3 className={`${isRegistration ? "hidden sm:block" : ""} text-xs sm:text-sm font-medium text-muted-foreground tracking-tight`}>
                    {t("universityName")}
                  </h3>
                </div>
              </Link>

              {/* Desktop Nav */}
              <nav className="hidden lg:flex items-center space-x-1">
                {/* Présentation Dropdown */}
                <div hidden={!presentationItems.some(item => isPageEnabled(item.to))} className="relative group">
                  <button
                    className={`flex items-center space-x-1 px-3 xl:px-4 py-3 rounded-lg text-sm lg:text-base font-medium tracking-wide transition-all duration-300 group-hover:bg-muted ${isActiveParent("/presentation")
                      ? "text-primary bg-accent-foreground"
                      : "text-sidebar-primary hover:text-ring"
                      }`}
                  >
                    <span>{t("about")}</span>
                    <ChevronDown className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-180 text-primary" />
                  </button>
                  <div className="absolute top-full left-0 mt-1 w-80 bg-card backdrop-blur-xl rounded-2xl shadow-lg border border-purple-200/30 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0">
                    <div className="p-6 space-y-1">
                      {presentationItems.filter(item => isPageEnabled(item.to)).map((item, index) => (
                        <a
                          key={item.to}
                          href={item.to}
                          className={`block px-4 py-3 rounded-xl text-sm lg:text-base font-medium transition-all duration-200 border-l-2 ${isActive(item.to)
                            ? "bg-purple-100 text-focus border-focus"
                            : "text-slate-600 hover:text-primary hover:bg-gradient-to-r hover:from-purple-50 hover:to-amber-50/30 border-transparent hover:border-secondary"
                            }`}
                          style={{ transitionDelay: `${index * 50}ms` }}
                        >
                          {t(`aboutItems.${item.key}`)}
                        </a>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Recherche Dropdown */}
                <div hidden={!rechercheItems.some(item => isPageEnabled(item.to))} className="relative group">
                  <button
                    className={`flex items-center space-x-1 px-3 xl:px-4 py-3 rounded-lg text-sm lg:text-base font-medium tracking-wide transition-all duration-300 group-hover:bg-muted ${isActiveParent("/recherche")
                      ? "text-primary bg-accent-foreground"
                      : "text-sidebar-primary hover:text-ring"
                      }`}
                  >
                    <span>{t("research")}</span>
                    <ChevronDown className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-180 text-primary" />
                  </button>
                  <div className="absolute top-full left-0 mt-1 w-80 bg-card backdrop-blur-xl rounded-2xl shadow-lg border border-purple-200/30 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0">
                    <div className="p-6 space-y-1">
                      {rechercheItems.filter(item => isPageEnabled(item.to)).map((item, index) => (
                        <a
                          key={item.to}
                          href={item.to}
                          className={`block px-4 py-3 rounded-xl text-sm lg:text-base font-medium transition-all duration-200 border-l-2 ${isActive(item.to)
                            ? "bg-purple-100 text-focus border-focus"
                            : "text-slate-600 hover:text-primary hover:bg-gradient-to-r hover:from-purple-50 hover:to-amber-50/30 border-transparent hover:border-secondary"
                            }`}
                          style={{ transitionDelay: `${index * 50}ms` }}
                        >
                          {t(`researchItems.${item.key}`)}
                        </a>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Formation */}
                {isPageEnabled("/formation") && (<a
                  href="/formation"
                  className={`px-3 xl:px-4 py-3 rounded-lg text-sm lg:text-base font-medium tracking-wide transition-all duration-300 relative group ${isActive("/formation")
                    ? "text-primary bg-purple-50/70"
                    : "text-slate-700 hover:text-primary hover:bg-purple-50/50"
                    }`}
                >
                  {t("training")}
                  <div className="absolute bottom-1 left-1/2 transform -translate-x-1/2 w-0 h-px bg-gradient-to-r from-purple-400 to-amber-400 transition-all duration-300 group-hover:w-8"></div>
                </a>)}

                {/* Actualités */}
                {isPageEnabled("/actualites") && (<a
                  href="/actualites"
                  className={`px-3 xl:px-4 py-3 rounded-lg text-sm lg:text-base font-medium tracking-wide transition-all duration-300 relative group ${isActive("/actualites")
                    ? "text-primary bg-purple-50/70"
                    : "text-slate-700 hover:text-primary hover:bg-purple-50/50"
                    }`}
                >
                  {t("news")}
                  <div className="absolute bottom-1 left-1/2 transform -translate-x-1/2 w-0 h-px bg-gradient-to-r from-purple-400 to-amber-400 transition-all duration-300 group-hover:w-8"></div>
                </a>)}


                <div hidden={!resultItems.some(item => isPageEnabled(item.to))} className="relative group">
                  <button
                    className={`flex items-center space-x-1 px-3 xl:px-4 py-3 rounded-lg text-sm lg:text-base font-medium tracking-wide transition-all duration-300 group-hover:bg-muted ${isActiveParent("/resultats")
                      ? "text-primary bg-accent-foreground"
                      : "text-sidebar-primary hover:text-ring"
                      }`}
                  >
                    <span>{t("results")}</span>
                    {/* <p>ici reg</p> */}
                    <ChevronDown className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-180 text-primary" />
                  </button>
                  <div className="absolute top-full left-0 mt-1 w-80 bg-card backdrop-blur-xl rounded-2xl shadow-lg border border-purple-200/30 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0">
                    <div className="p-6 space-y-1">
                      {resultItems.filter(item => isPageEnabled(item.to)).map((item, index) => (
                        <a
                          key={item.to}
                          href={item.to}
                          className={`block px-4 py-3 rounded-xl text-sm lg:text-base font-medium transition-all duration-200 border-l-2 ${isActive(item.to)
                            ? "bg-purple-100 text-focus border-focus"
                            : "text-slate-600 hover:text-primary hover:bg-gradient-to-r hover:from-purple-50 hover:to-amber-50/30 border-transparent hover:border-secondary"
                            }`}
                          style={{ transitionDelay: `${index * 50}ms` }}
                        >
                          {t(`resultsItems.${item.key}`)}
                        </a>
                      ))}
                    </div>
                  </div>
                </div>


                <div hidden={!admissionItems.some(item => isPageEnabled(item.to))} className="relative group">
                  <button
                    className={`flex items-center space-x-1 px-3 xl:px-4 py-3 rounded-lg text-sm lg:text-base font-medium tracking-wide transition-all duration-300 group-hover:bg-muted ${isActiveParent("/admission")
                      ? "text-primary bg-accent-foreground"
                      : "text-sidebar-primary hover:text-ring"}`}
                  >
                    <span>{t("admission")}</span>
                    <ChevronDown className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-180 text-primary" />
                  </button>
                  <div className="absolute top-full right-0 mt-1 w-80 bg-card rounded-2xl shadow-lg border border-purple-200/30 opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-all duration-300">
                    <div className="p-6 space-y-1">
                      {admissionItems.filter(item => isPageEnabled(item.to)).map((item) => (
                        <Link
                          key={item.to}
                          to={item.to}
                          className={`block px-4 py-3 rounded-xl text-sm lg:text-base font-medium transition-all border-l-2 ${isActive(item.to)
                            ? "bg-purple-100 text-focus border-focus"
                            : "text-slate-600 hover:text-primary hover:bg-purple-50 border-transparent"}`}
                        >
                          {t(`admissionItems.${item.key}`, { annee: settings?.anneeUniversitaire })}
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Language Selector */}
                <Select value={i18n.language} onValueChange={changeLanguage}>
                  <SelectTrigger className="w-fit h-9 bg-white border border-purple-200 text-sm font-medium text-slate-700 focus:ring-0 focus:outline-none mx-2">
                    <SelectValue placeholder={t("language")} />
                  </SelectTrigger>
                  <SelectContent className="bg-white border border-purple-200 rounded-lg shadow-md">
                    <SelectItem value="fr">FR</SelectItem>
                    <SelectItem value="en">EN</SelectItem>
                    <SelectItem value="mg">MG</SelectItem>
                  </SelectContent>
                </Select>

                {/* Contact */}
                {isPageEnabled("/contact") && (<Link to="/contact">
                  <PrimaryButton>{t("contact")}</PrimaryButton>
                </Link>)}
              </nav>

              {/* Mobile Menu Button */}
              <button
                aria-label="Ouvrir le menu"
                aria-expanded={isOpen}
                className="lg:hidden p-2.5 text-sidebar-primary hover:text-primary hover:bg-muted rounded-lg transition-colors"
                onClick={() => setIsOpen(!isOpen)}
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Menu Panel */}
        {isOpen && (
          <div
            className="lg:hidden fixed inset-0 z-40 bg-slate-900/20 backdrop-blur-sm"
            onClick={() => setIsOpen(false)}
          >
            <div
              className="absolute right-0 top-0 w-full h-full bg-card backdrop-blur-xl shadow-2xl border-l border-border overflow-y-auto max-h-screen"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-5 space-y-8 h-screen overflow-auto">
                {/* Header */}
                <div className="flex items-center justify-between pb-6 border-b border-purple-200/50">
                  <Link to="/" className="flex items-center space-x-3">
                    <img
                      src="/fac-science.jpg"
                      alt="Logo Faculté des Sciences"
                      width={40}
                      height={40}
                      className="rounded-full"
                    />
                    <div>
                      <h1 className="text-xl font-semibold text-sidebar-foreground tracking-tight">
                        {t("title")}
                      </h1>
                      <h3 className="text-sm font-medium text-muted-foreground tracking-tight">
                        {t("universityName")}
                      </h3>
                    </div>
                  </Link>
                  <button
                    aria-label="Fermer le menu"
                    onClick={() => setIsOpen(false)}
                    className="p-1.5 text-slate-500 hover:text-purple-600 transition-colors"
                  >
                    ×
                  </button>
                </div>

                {/* Language Selector Mobile */}
                <div className="pb-4 border-b border-purple-200/50">
                  <Select value={i18n.language} onValueChange={changeLanguage}>
                    <SelectTrigger className="w-full h-12 bg-white border border-purple-200 text-base font-medium text-slate-700">
                      <SelectValue placeholder={t("language")} />
                    </SelectTrigger>
                    <SelectContent className="bg-white border border-purple-200 rounded-lg shadow-md">
                      <SelectItem value="fr">FR</SelectItem>
                      <SelectItem value="en">EN</SelectItem>
                      <SelectItem value="mg">MG</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Sections */}
                {[
                  {
                    title: t("about"),
                    items: presentationItems,
                    base: "/presentation",
                    namespace: "aboutItems"
                  },
                  {
                    title: t("research"),
                    items: rechercheItems,
                    base: "/recherche",
                    namespace: "researchItems"
                  },
                  {
                    title: t("results"),
                    items: resultItems,
                    base: "/resultats",
                    namespace: "resultsItems"
                  },
                  {
                    title: t("admission"),
                    items: admissionItems,
                    base: "/admission",
                    namespace: "admissionItems"
                  },
                ].filter(section => section.items.some(item => isPageEnabled(item.to))).map((section) => (
                  <div key={section.title} className="space-y-3">
                    <h3
                      className={`font-semibold text-sm tracking-wide uppercase border-b pb-2 ${isActiveParent(section.base)
                        ? "text-primary"
                        : "text-sidebar-primary border-focus"
                        }`}
                    >
                      {section.title}
                    </h3>
                    <div className="space-y-1 ml-2">
                      {section.items.filter(item => isPageEnabled(item.to)).map((item) => (
                        <a
                          key={item.to}
                          href={item.to}
                          className={`block py-2 text-sm font-medium transition-all duration-200 ${isActive(item.to)
                            ? "text-secondary border-l-1 font-semibold pl-2 border-chart-4"
                            : "text-muted-foreground hover:text-primary hover:pl-2"
                            }`}
                          onClick={() => setIsOpen(false)}
                        >
                          {t(`${section.namespace}.${item.key}`, { annee: settings?.anneeUniversitaire })}
                        </a>
                      ))}
                    </div>
                  </div>
                ))}

                {/* Direct Links */}
                <div className="space-y-3 pt-6 border-t border-border">
                  {[
                    {
                      name: t("training"),
                      path: "/formation",
                      base: "/formation",
                    },
                    {
                      name: t("news"),
                      path: "/actualites",
                      base: "/actualites",
                    },
                    {
                      name: t("contact"),
                      path: "/contact",
                      base: "/contact",
                      special: true,
                    },
                  ].filter(link => isPageEnabled(link.path)).map((link) => (
                    <a
                      key={link.name}
                      href={link.path}
                      className={`block p-4 rounded-xl transition-all duration-200 font-medium border ${isActive(link.path)
                        ? "bg-purple-100 text-primary border-ring"
                        : link.special
                          ? "bg-gradient-to-r from-border to-primary text-white border-primary hover:from-purple-500 hover:to-purple-600"
                          : "bg-gradient-to-r from-purple-50 to-purple-100 text-slate-800 border-border hover:from-purple-100 hover:to-purple-200"
                        }`}
                      onClick={() => setIsOpen(false)}
                    >
                      {link.name}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </header>
    </div>
  );
}
