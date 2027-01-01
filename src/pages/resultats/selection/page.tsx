import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowDownToLine, Check, ChevronLeft, ChevronRight, Loader2, RotateCcw, Search, SearchX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getCachedResults, getPortals, getResults } from "./api";
import type { Candidate, Filters, Portal, Results } from "./api";
import { useAdmission } from "@/pages/inscription/admission-context";

const initialFilters: Filters = { academic: true, portal: "all", status: "all", search: "", page: 1, size: 25 };
const selectStyle = "w-full min-w-0 border-slate-200 bg-white text-left shadow-none data-[size=default]:h-11 [&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:truncate";
const menuStyle = "max-w-[calc(100vw-2rem)] border-slate-200";
const optionStyle = "focus:bg-primary/5 focus:text-primary [&_[data-slot=select-item-text]]:whitespace-normal";

export default function SelectionResultsPage() {
  const { settings } = useAdmission();
  return settings ? <SelectionResults key={settings.idAnnee} year={settings.idAnnee} label={settings.anneeUniversitaire} /> : null;
}

function SelectionResults({ year, label }: { year: number; label: string }) {
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [search, setSearch] = useState("");
  const [portals, setPortals] = useState<Portal[]>([]);
  const [portalError, setPortalError] = useState(false);
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [reload, setReload] = useState(0);
  const exportRequest = useRef<AbortController | null>(null);
  const requestedFilters = useRef<Filters | null>(null);
  const requestedReload = useRef(reload);
  const { refresh } = useAdmission();
  const update = (values: Partial<Filters>) => { setExportError(""); setFilters(current => ({ ...current, ...values, page: 1 })); };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters(current => current.search === search ? current : { ...current, search, page: 1 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setPortalError(false);
    void getPortals().then(data => { if (active) setPortals(data); })
      .catch(() => { if (active) setPortalError(true); });
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    if (requestedFilters.current !== filters) setLoading(true);
    requestedFilters.current = filters;
    setError("");
    const fresh = requestedReload.current !== reload;
    requestedReload.current = reload;
    getCachedResults(filters, year, controller.signal, fresh)
      .then(data => { if (!controller.signal.aborted) setResults(data); })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) { setError(cause.message); setResults(null); void refresh(); }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, year, reload, refresh]);

  useEffect(() => {
    if (loading || !results || results.currentPage >= results.totalPages) return;
    const controller = new AbortController();
    // Fetch just the next page, after the current page is visible.
    const timer = window.setTimeout(() => {
      void getCachedResults({ ...filters, page: results.currentPage + 1 }, year, controller.signal).catch(() => {});
    }, 150);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [filters, year, results, loading]);

  useEffect(() => {
    const reloadResults = () => { if (!document.hidden && !exportRequest.current) setReload(value => value + 1); };
    const interval = window.setInterval(reloadResults, 30_000);
    window.addEventListener("focus", reloadResults);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", reloadResults); exportRequest.current?.abort(); };
  }, []);

  const pendingSearch = search !== filters.search;
  const busy = loading || pendingSearch;
  const visiblePortals = portals.filter(portal => portal.estAcademique === filters.academic);
  const hasFilters = !!search || filters.portal !== "all" || filters.status !== "all";
  const reset = () => { setSearch(""); update({ portal: "all", status: "all", search: "" }); };

  async function download() {
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setExportError("");
    try {
      const first = await getResults({ ...filters, page: 1, size: 100 }, year, controller.signal);
      const candidates = [...first.data];
      for (let page = 2; page <= first.totalPages; page++) {
        const next = await getResults({ ...filters, page, size: 100 }, year, controller.signal);
        if (next.totalItems !== first.totalItems) throw new Error("La liste a changé pendant l’export. Relancez le téléchargement.");
        candidates.push(...next.data);
      }
      if (controller.signal.aborted) return;
      if (!candidates.length) throw new Error("Aucun résultat à exporter.");
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      if (controller.signal.aborted) return;
      const doc = new jsPDF();
      doc.setFontSize(17);
      doc.text("Résultats de sélection", 14, 20);
      doc.setFontSize(10);
      const portal = portals.find(item => String(item.idPortail) === filters.portal);
      const details = [label, filters.academic ? "Formation académique" : "Formation professionnalisante", portal?.nomPortail,
        filters.status === "selected" ? "Sélectionnés" : filters.status === "redirected" ? "Réorientés" : undefined,
        filters.search ? 'Recherche : ' + filters.search : undefined, candidates.length + " résultat(s)"].filter(Boolean).join(" / ");
      const lines = doc.splitTextToSize(details, 180);
      doc.text(lines, 14, 29);
      autoTable(doc, {
        startY: 33 + lines.length * 4,
        head: [[...(filters.academic ? ["Rang"] : []), "N° bac", "Année du bac", "Nom et prénom", "Portail", "Statut"]],
        body: candidates.map(candidate => [ ...(filters.academic ? [candidate.rang ?? "—"] : []), candidate.bacNumber, candidate.anneeBacc,
          candidate.prenom, candidate.portail, candidate.statut ]),
        styles: { fontSize: 8 }, headStyles: { fillColor: [120, 3, 118] },
      });
      doc.save("Selection_" + label + "_" + (filters.academic ? "academique" : "professionnalisante") + ".pdf");
    } catch (cause) {
      if (!controller.signal.aborted) setExportError(cause instanceof Error ? cause.message : "L’export a échoué. Réessayez.");
    } finally {
      if (!controller.signal.aborted) { setExporting(false); exportRequest.current = null; }
    }
  }

  const resultCount = results?.totalItems ?? 0;
  const selectedPortal = portals.find(portal => String(portal.idPortail) === filters.portal);
  const selectedStatus = filters.status === "selected" ? "Sélectionnés" : "Réorientés";

  return (
    <main className="min-h-[70vh] bg-[#f8f7fa] px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-5 sm:mb-8">
          <div>
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Résultats de sélection
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Année universitaire <span className="ml-1 font-medium tabular-nums text-primary">{label}</span>
            </p>
          </div>
          <Button
            className="h-11 gap-2 rounded-lg px-4 shadow-none"
            onClick={() => void download()}
            disabled={busy || exporting || !resultCount}
          >
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <ArrowDownToLine className="size-4" />}
            {exporting ? "Export en cours…" : "Télécharger le PDF"}
          </Button>
        </header>

        <section aria-label="Résultats et filtres" className="rounded-xl border border-slate-200/80 bg-white shadow-[0_2px_8px_0_rgba(30,10,40,0.025)]">
          <Tabs
            value={filters.academic ? "academic" : "professional"}
            onValueChange={value => update({ academic: value === "academic", portal: "all", status: "all" })}
          >
            <TabsList aria-label="Type de formation" className="h-auto w-full justify-start gap-4 rounded-none rounded-t-xl border-b border-slate-100 bg-transparent px-4 py-0 sm:gap-7 sm:px-6">
              <TabsTrigger value="academic" className="h-14 flex-none rounded-none border-0 border-b-2 border-transparent bg-transparent px-0 text-[13px] font-medium text-slate-500 shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none sm:text-sm">
                Académique
              </TabsTrigger>
              <TabsTrigger value="professional" className="h-14 flex-none rounded-none border-0 border-b-2 border-transparent bg-transparent px-0 text-[13px] font-medium text-slate-500 shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none sm:text-sm">
                Professionnalisante
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="space-y-3 px-4 pt-5 sm:px-6">
            <div className={"grid min-w-0 gap-3 " + (filters.academic ? "sm:grid-cols-2 lg:grid-cols-[minmax(16rem,1fr)_minmax(14rem,20rem)_11rem]" : "sm:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]")}>
              <div className={"relative min-w-0 " + (filters.academic ? "sm:col-span-2 lg:col-span-1" : "")}>
                <Search className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-slate-400" aria-hidden="true" />
                <Input
                  aria-label="Rechercher par nom ou numéro de bac"
                  placeholder="Rechercher un nom ou un numéro de bac"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  className="h-11 rounded-lg border-slate-200 bg-slate-50/70 pr-10 pl-10 shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                />
                {search && (
                  <button type="button" aria-label="Effacer la recherche" onClick={() => setSearch("")} className="absolute top-1 right-1 rounded-md p-2.5 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-primary">
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <Select value={filters.portal} onValueChange={portal => update({ portal })} disabled={portalError}>
                <SelectTrigger aria-label="Portail" title={selectedPortal?.nomPortail} className={selectStyle}>
                  <SelectValue placeholder="Tous les portails" />
                </SelectTrigger>
                <SelectContent className={menuStyle}>
                  <SelectItem className={optionStyle} value="all">Tous les portails</SelectItem>
                  {visiblePortals.map(portal => (
                    <SelectItem className={optionStyle} key={portal.idPortail} value={String(portal.idPortail)}>{portal.nomPortail}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {filters.academic && (
                <Select value={filters.status} onValueChange={status => update({ status })}>
                  <SelectTrigger aria-label="Statut" className={selectStyle}><SelectValue /></SelectTrigger>
                  <SelectContent className={menuStyle}>
                    <SelectItem className={optionStyle} value="all">Tous les statuts</SelectItem>
                    <SelectItem className={optionStyle} value="selected">Sélectionnés</SelectItem>
                    <SelectItem className={optionStyle} value="redirected">Réorientés</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
            {hasFilters && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {selectedPortal && <span className="rounded-md bg-primary/5 px-2.5 py-1.5 text-primary">{selectedPortal.nomPortail}</span>}
                {filters.status !== "all" && <span className="rounded-md bg-primary/5 px-2.5 py-1.5 text-primary">{selectedStatus}</span>}
                <Button variant="ghost" className="h-8 gap-1.5 px-2 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900" onClick={reset}>
                  <RotateCcw className="size-3" />Réinitialiser les filtres
                </Button>
              </div>
            )}
          </div>

          {portalError && <p role="alert" className="px-4 pt-3 text-sm text-amber-800 sm:px-6">Les portails n’ont pas pu être chargés. <button className="underline" onClick={() => setReload(value => value + 1)}>Réessayer</button></p>}
          {exportError && <p role="alert" className="mx-4 mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 sm:mx-6">{exportError}</p>}
          <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-4 text-xs text-slate-500 sm:px-6" aria-live="polite">
            <span>{busy ? "Chargement des résultats…" : error ? "Résultats indisponibles" : <><span className="font-semibold tabular-nums text-slate-800">{resultCount.toLocaleString("fr-FR")}</span> {resultCount > 1 ? "résultats" : "résultat"}</>}</span>
            {!busy && !error && !!resultCount && <span className="tabular-nums">Page {results?.currentPage} sur {results?.totalPages}</span>}
          </div>

          {error ? (
            <div role="alert" className="flex min-h-64 flex-col items-center justify-center gap-4 border-t border-slate-100 px-6 text-center">
              <AlertCircle className="size-7 text-slate-400" />
              <p className="max-w-sm text-sm text-slate-600">{error}</p>
              <Button variant="outline" className="border-slate-200" onClick={() => { void refresh(); setReload(value => value + 1); }}>Réessayer</Button>
            </div>
          ) : busy ? (
            <div className="px-4 motion-safe:animate-pulse sm:px-6" aria-busy="true" aria-label="Chargement des résultats">
              {Array.from({ length: 7 }, (_, index) => <div key={index} className="flex h-16 items-center gap-6 border-t border-slate-100"><div className="h-3 w-16 rounded bg-slate-100" /><div className="h-3 w-1/3 rounded bg-slate-100" /><div className="ml-auto h-5 w-24 rounded bg-slate-100" /></div>)}
            </div>
          ) : !results?.data.length ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 border-t border-slate-100 px-6 text-center">
              <span className="mb-1 rounded-full bg-slate-50 p-4"><SearchX className="size-7 text-slate-400" /></span>
              <h2 className="font-medium text-slate-800">{hasFilters ? "Aucun résultat pour cette recherche" : "Aucun résultat publié pour " + label}</h2>
              {hasFilters && <Button variant="ghost" className="text-primary hover:bg-primary/5 hover:text-primary" onClick={reset}>Réinitialiser les filtres</Button>}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full table-fixed text-left text-sm">
                  <caption className="sr-only">Résultats de sélection {filters.academic ? "académique" : "professionnalisante"}, année {label}</caption>
                  <colgroup>
                    {filters.academic && <col className="w-[6%]" />}
                    <col className="w-[10%]" /><col className="w-[11%]" />
                    <col className={filters.academic ? "w-[28%]" : "w-[32%]"} />
                    <col className={filters.academic ? "w-[27%]" : "w-[29%]"} /><col className="w-[18%]" />
                  </colgroup>
                  <thead className="border-y border-slate-200/70 bg-[#f8f7fa] text-xs text-slate-500">
                    <tr>
                      {filters.academic && <th scope="col" className="py-3 pr-2 pl-4 font-medium sm:pl-6">Rang</th>}
                      <th scope="col" className="px-3 py-3 font-medium">N° bac</th>
                      <th scope="col" className="px-3 py-3 font-medium">Année du bac</th>
                      <th scope="col" className="px-3 py-3 font-medium">Candidat</th>
                      <th scope="col" className="px-3 py-3 font-medium">Portail</th>
                      <th scope="col" className="py-3 pr-4 pl-3 font-medium sm:pr-6">Résultat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {results.data.map((candidate, index) => (
                      <tr key={candidate.id + ":" + index} className="hover:bg-primary/[0.025]">
                        {filters.academic && <td className="py-4 pr-2 pl-4 tabular-nums text-slate-400 sm:pl-6">{candidate.rang ?? "—"}</td>}
                        <td className="px-3 py-4 tabular-nums text-slate-700">{candidate.bacNumber}</td>
                        <td className="px-3 py-4 tabular-nums text-slate-500">{candidate.anneeBacc}</td>
                        <td className="px-3 py-4 leading-snug font-medium break-words text-slate-900">{candidate.prenom}</td>
                        <td className="px-3 py-4 text-[13px] leading-relaxed break-words text-slate-500">{candidate.portail}</td>
                        <td className="py-4 pr-4 pl-3 sm:pr-6"><ResultStatus candidate={candidate} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-slate-100 border-t border-slate-100 md:hidden">
                {results.data.map((candidate, index) => (
                  <li key={candidate.id + ":" + index} className="space-y-3 px-4 py-5 sm:px-6">
                    <div className="flex items-start justify-between gap-4">
                      <p className="text-sm leading-relaxed font-medium break-words text-slate-900">{candidate.prenom}</p>
                      {filters.academic && candidate.rang != null && <span className="shrink-0 rounded-md bg-slate-50 px-2 py-1 text-xs tabular-nums text-slate-500">Rang {candidate.rang}</span>}
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      <div><dt className="text-slate-500">N° bac</dt><dd className="mt-1 tabular-nums text-slate-800">{candidate.bacNumber}</dd></div>
                      <div><dt className="text-slate-500">Année du bac</dt><dd className="mt-1 tabular-nums text-slate-800">{candidate.anneeBacc}</dd></div>
                    </dl>
                    <p className="text-xs leading-relaxed text-slate-500">{candidate.portail}</p>
                    <ResultStatus candidate={candidate} />
                  </li>
                ))}
              </ul>
            </>
          )}

          {!!resultCount && results && !error && (
            <footer className="flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-slate-100 px-4 py-4 sm:px-6">
              <Select value={String(filters.size)} onValueChange={size => update({ size: Number(size) })}>
                <SelectTrigger aria-label="Résultats par page" className="border-0 bg-transparent px-0 text-xs text-slate-500 shadow-none focus-visible:ring-primary/10"><SelectValue /></SelectTrigger>
                <SelectContent className={menuStyle}>{[10, 25, 50, 100].map(size => <SelectItem className={optionStyle} key={size} value={String(size)}>{size} par page</SelectItem>)}</SelectContent>
              </Select>
              <nav aria-label="Pagination des résultats" className="flex items-center gap-2">
                <span className="mr-1 text-xs tabular-nums text-slate-500 sm:mr-3">{(results.currentPage - 1) * results.pageSize + 1}–{Math.min(results.currentPage * results.pageSize, resultCount)} sur {resultCount}</span>
                <Button variant="outline" size="icon" aria-label="Page précédente" className="size-10 rounded-lg border-slate-200 shadow-none hover:bg-primary/5 hover:text-primary" disabled={busy || results.currentPage <= 1} onClick={() => setFilters(current => ({ ...current, page: results.currentPage - 1 }))}><ChevronLeft className="size-4" /></Button>
                <Button variant="outline" size="icon" aria-label="Page suivante" className="size-10 rounded-lg border-slate-200 shadow-none hover:bg-primary/5 hover:text-primary" disabled={busy || results.currentPage >= results.totalPages} onClick={() => setFilters(current => ({ ...current, page: results.currentPage + 1 }))}><ChevronRight className="size-4" /></Button>
              </nav>
            </footer>
          )}
        </section>
      </div>
    </main>
  );
}

function ResultStatus({ candidate }: { candidate: Candidate }) {
  const selected = candidate.statut === "Sélectionné(e)";
  return selected ? (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">
      <Check aria-hidden="true" className="size-3" />Sélectionné(e)
    </span>
  ) : (
    <span className="inline-flex items-start gap-1.5 text-xs leading-relaxed text-amber-900">
      <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-amber-500" />{candidate.statut}
    </span>
  );
}
