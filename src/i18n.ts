import i18n, { type BackendModule } from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

interface TranslationJSON {
  [key: string]: string | TranslationJSON;
}

type TranslationModule = { default: TranslationJSON };
const navigation = import.meta.glob<TranslationModule>("./assets/i18n/navigation/*.json", { eager: true });
const pages = import.meta.glob<TranslationModule>([
  "./assets/i18n/**/*.json",
  "!./assets/i18n/navigation/*.json",
]);
const resources: Record<string, Record<string, TranslationJSON>> = {};
for (const [path, module] of Object.entries(navigation)) {
  const language = path.match(/\/([a-z]{2})\.json$/)?.[1];
  if (language) resources[language] = { navigation: module.default };
}

// Keep site navigation ready; fetch each page's translations only when that page uses them.
const backend: BackendModule = {
  type: "backend",
  init() {},
  read(language, namespace, callback) {
    const load = pages['./assets/i18n/' + namespace + '/' + language + '.json'];
    if (!load) { callback(new Error("Translation unavailable"), false); return; }
    load().then(module => callback(null, module.default))
      .catch(error => callback(error, false));
  },
};

i18n
  .use(backend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    partialBundledLanguages: true,
    ns: ["navigation"],
    defaultNS: "navigation",
    supportedLngs: ["fr", "en", "mg"],
    load: "languageOnly",
    fallbackLng: "fr",
    interpolation: { escapeValue: false },
  });

export default i18n;
