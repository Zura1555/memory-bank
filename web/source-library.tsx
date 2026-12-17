import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@base-ui/react/button";
import { Dialog } from "@base-ui/react/dialog";
import type { PassageView, SourceCatalogEntry } from "../src/shared/protocol";
import { expiryDate, uploadReadiness, uploadStateLabels, type PrivateSource, type PrivateSourceDetail, type SourceIndexStatus } from "../src/shared/uploads";
import { isPassage } from "../src/ui/passage";
import { QuotedText, isStructuralPassage, loadPassage, passageLabel } from "./passage-text";
import { UploadPicker, usePrivateUploads } from "./uploads";
import { SopDemoGuide } from "./sop-demo";
const demo = Boolean(import.meta.env.VITE_SOP_DEMO);
import "./sources.css";

type Resource = { key: string; title: string; caseId: string; group: string; type: string; date: string; status: string; privateSource?: PrivateSource; corpusSource?: SourceCatalogEntry };
const tabs = ["Overview", "Content", "Related", "Notes", "Activity"] as const;
type Tab = typeof tabs[number];
type MapViewport = { caseId: string; left: number; top: number };
const dateLabel = (date: string) => date ? new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Not stated";
function fileLabel(type: string) {
  if (type.includes("pdf")) return "PDF";
  if (type.includes("wordprocessing")) return "DOCX";
  if (type.includes("spreadsheet")) return "XLSX";
  if (type.includes("presentation")) return "PPTX";
  if (type.startsWith("image/")) return "Image";
  return ({ "text/html": "Webpage", "text/markdown": "MD", "text/plain": "TXT", "text/csv": "CSV" } as Record<string, string>)[type] ?? type;
}
function Icon({ name }: { name: "add" | "close" | "search" | "open" | "download" | "lock" | "public" | "note" | "move" | "delete" | "left" | "right" | "sort" | "more" }) {
  const paths = { add: "M12 5v14M5 12h14", close: "m6 6 12 12M6 18 18 6", search: "m21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0", open: "M14 3h7v7m0-7L10 14M10 3H3v18h18v-7", download: "M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4", lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zm7 4v3", public: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18", note: "M14 3H4v18h16V9m-6-6v6h6M8 13h8m-8 4h5", move: "M3 7V4h7l2 3h9v13H3zm6 7h8m-3-3 3 3-3 3", delete: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7", left: "m15 5-7 7 7 7", right: "m9 5 7 7-7 7", sort: "M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4", more: "M5 12h.01M12 12h.01M19 12h.01" };
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
function FileIcon({ type }: { type: string }) {
  const label = fileLabel(type);
  return <span className={`source-file source-file-${label.toLowerCase()}`} aria-hidden="true"><svg width="30" height="36" viewBox="0 0 30 36" fill="none"><path d="M5 1h14l7 7v24a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3Z" fill="currentColor" /><path d="M19 1v7h7" fill="white" fillOpacity=".35" /></svg><span>{label === "Image" ? "IMG" : label.slice(0, 4)}</span></span>;
}
function Status({ value }: { value: string }) {
  return <span className={`source-status source-status-${value.toLowerCase().replace(/[^a-z]+/gu, "-").replace(/-$/u, "")}`}>{value}</span>;
}
function Visibility({ privateSource }: { privateSource: boolean }) {
  return <span className={`source-visibility ${privateSource ? "is-private" : "is-public"}`}><Icon name={privateSource ? "lock" : "public"} />{privateSource ? "Private" : "Public · fictional"}</span>;
}

export function SourceLibrary({ sources, indexStatus, loading, error, onSearchMeaning }: {
  sources: SourceCatalogEntry[]; indexStatus: Record<string, SourceIndexStatus> | null;
  loading: boolean; error: boolean; onSearchMeaning: (query: string) => void;
}) {
  const library = usePrivateUploads();
  const { focusedId, setFocusedId } = library;
  const [query, setQuery] = useState("");
  const [space, setSpace] = useState("");
  const [caseId, setCaseId] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("recent");
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>("Overview");
  const [relatedView, setRelatedView] = useState<"list" | "map">("list");
  const mapViewport = useRef<MapViewport | null>(null);
  const [showUpload, setShowUpload] = useState(() => new URLSearchParams(window.location.search).has("add"));
  const [pointerMotion, setPointerMotion] = useState(false);
  const [bulkAction, setBulkAction] = useState<{ kind: "delete" | "move"; open: boolean }>({ kind: "move", open: false });
  const [targetCase, setTargetCase] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [focusPassage, setFocusPassage] = useState<string | null>(null);
  const textMatches = useDocumentTextMatches(sources, query, caseId);
  const detailElement = useRef<HTMLElement>(null);
  const libraryHeading = useRef<HTMLHeadingElement>(null);
  const caseOptions = useMemo(() => [...new Map(sources.map((source) => [source.caseId, source.caseTitle])).entries()], [sources]);
  const resources = useMemo<Resource[]>(() => {
    const caseTitles = new Map(caseOptions);
    return [
      ...library.sources.map((source) => ({ key: `private:${source.id}`, title: source.name, caseId: source.caseId ?? "", group: caseTitles.get(source.caseId ?? "") ?? "Unassigned", type: source.mimeType, date: source.createdAt, status: uploadReadiness(source), privateSource: source })),
      ...sources.map((source) => ({ key: `corpus:${source.versionId}`, title: source.title, caseId: source.caseId, group: source.caseTitle, type: source.mimeType, date: source.statedDate ?? "", status: source.availability === "available" ? indexStatus?.[source.versionId] === "indexed" ? "Indexed" : indexStatus?.[source.versionId] === "partial" ? "Partially indexed" : indexStatus?.[source.versionId] === "pending" ? "Not yet searchable" : "Readable" : source.availability === "incomplete" ? "Needs review" : "Unavailable", corpusSource: source })),
    ];
  }, [sources, library.sources, indexStatus, caseOptions]);
  const filtered = resources.filter((source) => (!space || Boolean(source.privateSource) === (space === "private")) && (!caseId || source.caseId === caseId) && (!type || fileLabel(source.type) === type) && (!status || source.status === status)
    && `${source.title} ${source.group} ${source.corpusSource?.versionId ?? ""} ${source.privateSource?.sourceUrl ?? ""}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => sort === "name" ? a.title.localeCompare(b.title) : sort === "oldest" ? a.date.localeCompare(b.date) || a.title.localeCompare(b.title) : b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  const current = resources.find((source) => source.key === selected) ?? null;
  const checkedResources = resources.filter((source) => checked.includes(source.key));
  const allPrivate = checkedResources.length > 0 && checkedResources.every((source) => source.privateSource);
  const reset = () => { setQuery(""); setSpace(""); setCaseId(""); setType(""); setStatus(""); };
  const activeFilters = Boolean(query || space || caseId || type || status);
  const select = (key: string, nextTab?: Tab, passageId: string | null = null) => {
    setFocusPassage(passageId);
    setSelected(key);
    setTab(nextTab ?? (resources.find((resource) => resource.key === key)?.corpusSource?.availability === "available" ? "Content" : "Overview"));
  };
  const close = () => {
    const key = selected;
    setSelected(null);
    requestAnimationFrame(() => {
      const row = key ? document.querySelector<HTMLButtonElement>(`[data-source-key="${CSS.escape(key)}"]`) : null;
      (row ?? libraryHeading.current)?.focus({ preventScroll: true });
    });
  };
  useEffect(() => {
    if (focusedId) { setSelected(`private:${focusedId}`); setTab("Overview"); setFocusedId(null); }
  }, [focusedId, setFocusedId]);
  useEffect(() => {
    if (current) {
      detailElement.current?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 1199px)").matches) detailElement.current?.scrollIntoView({ block: "start" });
    }
  }, [current?.key]);
  if (checkedResources.length !== checked.length) setChecked(checkedResources.map((source) => source.key));
  if (selected && !current) setSelected(null);
  async function runBulk() {
    if (!allPrivate || busy) return;
    setBusy(true); setActionError(null);
    try {
      for (const resource of checkedResources) {
        if (bulkAction.kind === "delete") await library.remove(resource.privateSource!.id);
        else await library.update(resource.privateSource!.id, { caseId: targetCase || null });
        setChecked((items) => items.filter((key) => key !== resource.key));
      }
      setBulkAction((current) => ({ ...current, open: false }));
    } catch (failure) { setActionError(failure instanceof Error ? failure.message : "The action could not be completed. Completed changes were retained."); }
    finally { setBusy(false); }
  }
  return <section className={`sources-workspace${current ? " has-source" : ""}`} aria-label="Source library"
    onPointerDownCapture={() => setPointerMotion(true)}
    onClickCapture={(event) => setPointerMotion(event.detail > 0)}
    onKeyDownCapture={() => setPointerMotion(false)}>
    <div className="sources-collection">
      <header className="sources-heading"><h1 id="sources-title" ref={libraryHeading} tabIndex={-1}>Sources</h1>
        <Button className={demo ? "secondary-button sources-add" : "primary-button sources-add"} onClick={() => setShowUpload(true)}><Icon name="add" />Add file</Button></header>
      {demo && <SopDemoGuide onAdd={() => setShowUpload(true)} />}
      <div className="sources-toolbar" role="search" aria-label="Filter sources">
        <label className="sources-query"><Icon name="search" /><span className="visually-hidden">Search sources</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search titles, cases, and document text…" /></label>
        <label><span className="visually-hidden">Source collection</span><select aria-label="Source collection" value={space} onChange={(event) => setSpace(event.target.value)}><option value="">All sources</option><option value="public">Fictional case files</option><option value="private">Private uploads</option></select></label>
        <label><span className="visually-hidden">Case</span><select aria-label="Case" value={caseId} onChange={(event) => setCaseId(event.target.value)}><option value="">All cases</option>{caseOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>
        {activeFilters && <button className="text-button sources-reset" type="button" onClick={reset}>Reset filters</button>}
        <details className="sources-more-filters"><summary>More filters &amp; sort{(type || status) && ` (${Number(Boolean(type)) + Number(Boolean(status))} active)`}</summary><div>
          <label>File type<select value={type} onChange={(event) => setType(event.target.value)}><option value="">All types</option>{[...new Set(resources.map((source) => fileLabel(source.type)))].sort().map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Processing status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{[...new Set(resources.map((source) => source.status))].sort().map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Sort by<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Most recent</option><option value="oldest">Oldest first</option><option value="name">Title A–Z</option></select></label>
        </div></details>
      </div>
      {library.error && <p className="notice notice-error" role="alert">{library.error} <button className="text-button" onClick={() => void library.refresh()}>Refresh</button></p>}
      {error && <p className="notice notice-error" role="alert">The public source inventory could not be verified. Reload to try again. Private files remain separate.</p>}
      <div className="sources-list-summary" role="status">{loading ? "Loading fictional case files…" : activeFilters ? `${filtered.length} of ${resources.length} sources` : `${error ? "Case files unavailable" : `${sources.length} example case files`} · ${library.sources.length} private upload${library.sources.length === 1 ? "" : "s"}. Ask searches all of them.`}</div>
      {checkedResources.length > 0 && <div className="sources-selection"><strong>{checkedResources.length} selected</strong><button className="text-button" onClick={() => setChecked([])}>Clear selection</button><button className="secondary-button" disabled={!allPrivate} onClick={() => { setBulkAction({ kind: "move", open: true }); setActionError(null); }}>Move to case</button><button className="secondary-button source-danger" disabled={!allPrivate} onClick={() => { setBulkAction({ kind: "delete", open: true }); setActionError(null); }}>Delete</button>{!allPrivate && <small>Example case files can't be moved or deleted.</small>}</div>}
      <div className="sources-table-wrap"><table className="sources-table"><caption className="visually-hidden">Source documents</caption><thead><tr>
        <th className="source-check"><input aria-label="Select all visible sources" type="checkbox" checked={filtered.length > 0 && filtered.every((source) => checked.includes(source.key))} ref={(element) => { if (element) element.indeterminate = filtered.some((source) => checked.includes(source.key)) && !filtered.every((source) => checked.includes(source.key)); }} onChange={(event) => setChecked(event.target.checked ? [...new Set([...checked, ...filtered.map((source) => source.key)])] : checked.filter((key) => !filtered.some((source) => source.key === key)))} /></th>
        <th scope="col" className="source-title-cell" aria-sort={sort === "name" ? "ascending" : "none"}><button onClick={() => setSort(sort === "name" ? "recent" : "name")}>Document <Icon name="sort" /></button></th><th scope="col" className="source-date-cell" aria-sort={sort === "recent" ? "descending" : sort === "oldest" ? "ascending" : "none"}><button onClick={() => setSort(sort === "recent" ? "oldest" : "recent")}>Date <Icon name="sort" /></button><small className="source-date-note">Stated in the file</small></th><th className="source-menu-cell"><span className="visually-hidden">Actions</span></th>
      </tr></thead><tbody>{filtered.map((resource) => <tr key={resource.key} data-selected={selected === resource.key || undefined}>
        <td className="source-check"><input type="checkbox" aria-label={`Select ${resource.title}`} checked={checked.includes(resource.key)} onChange={(event) => setChecked(event.target.checked ? [...checked, resource.key] : checked.filter((key) => key !== resource.key))} /></td>
        <td className="source-title-cell"><button className="source-title-button" data-source-key={resource.key} aria-pressed={selected === resource.key} onClick={() => select(resource.key)}><FileIcon type={resource.type} /><span><strong>{resource.title}</strong><small>{fileLabel(resource.type)} · {resource.privateSource ? `Private · until ${expiryDate(resource.privateSource)}` : resource.group}</small></span></button>
          {(resource.privateSource || resource.corpusSource?.availability !== "available") && <Status value={resource.status} />}</td>
        <td className="source-date-cell"><time dateTime={resource.date || undefined}>{dateLabel(resource.date)}</time>{resource.privateSource && <small>Added</small>}</td>
        <td className="source-menu-cell"><details className="source-row-menu"><summary aria-label={`Actions for ${resource.title}`}><Icon name="more" /></summary><div><button onClick={() => select(resource.key, "Content")}>Open content</button>{resource.privateSource && <><button onClick={() => void library.download(resource.privateSource!)}>Download original</button><button onClick={() => select(resource.key, "Notes")}>Edit notes</button></>}{resource.corpusSource?.availability === "available" && <a href={`/api/evidence/originals/${encodeURIComponent(resource.corpusSource.versionId)}`}>Download original</a>}</div></details></td>
      </tr>)}</tbody></table></div>
      {filtered.length === 0 && !loading && (!error || activeFilters) && !(query.trim() && textMatches?.length) && <div className="sources-empty"><Icon name="search" /><h2>{query.trim() ? textMatches === null ? `Searching inside documents for “${query.trim()}”…` : `Nothing matches “${query.trim()}”` : activeFilters ? "No sources found" : "No sources yet"}</h2><p>{query.trim() ? "Titles, case names, and document text were searched. Try a shorter phrase or clear your filters." : activeFilters ? "Try a different search or clear your filters." : "Add a private file or webpage to read its content here."}</p><div className="sources-empty-actions">{query.trim() && textMatches !== null && <button className="primary-button" onClick={() => onSearchMeaning(query.trim())}>Search by meaning instead</button>}<button className="secondary-button" onClick={activeFilters ? reset : () => setShowUpload(true)}>{activeFilters ? "Reset filters" : "Add private source"}</button></div></div>}
      {query.trim() && textMatches && textMatches.length > 0 && <section className="sources-text-matches" aria-labelledby="text-matches-title">
        <h2 id="text-matches-title">Inside documents <span className="muted">· {textMatches.length} passage{textMatches.length === 1 ? "" : "s"} mention “{query.trim()}”</span></h2>
        <ul>{textMatches.slice(0, 12).map(({ source, passage, index }) => <li key={passage.passageId}><button type="button" onClick={() => select(`corpus:${source.versionId}`, "Content", passage.passageId)}>
          <span className="sources-text-match-title"><strong>{source.title}</strong><small>{source.caseTitle} · passage {index + 1}</small></span>
          <span className="sources-text-match-excerpt"><Highlight text={snippet(passage.excerpt, query.trim())} query={query.trim()} /></span>
        </button></li>)}</ul>
        {textMatches.length > 12 && <p className="field-hint">Showing the first 12. Narrow the search or pick a case to see more.</p>}
      </section>}
      <footer className="sources-library-footer"><Icon name="lock" /><p>Private files stay in this browser, out of the public corpus, and are deleted after 7 days.</p></footer>
    </div>
    {current && <aside className="source-detail-panel" ref={detailElement} tabIndex={-1} aria-label="Source details" onKeyDown={(event) => { if (event.key === "Escape" && !(event.target instanceof HTMLTextAreaElement)) { event.stopPropagation(); close(); } }}><SourceDetail key={current.key} resource={current} sources={sources} caseOptions={caseOptions} tab={tab} setTab={setTab} relatedView={relatedView} setRelatedView={setRelatedView} mapViewport={mapViewport} close={close} select={select} pointerMotion={pointerMotion} focusPassage={focusPassage} /></aside>}
    <Dialog.Root open={showUpload} onOpenChange={setShowUpload}><Dialog.Portal className="source-dialog-portal" data-pointer-motion={pointerMotion || undefined}><Dialog.Backdrop className="evidence-backdrop" /><Dialog.Popup className="source-upload-dialog"><div className="source-modal-heading"><Dialog.Title>Add files</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close upload"><Icon name="close" /></Dialog.Close></div><UploadPicker /><div className="source-upload-receipts">{library.sources.slice(0, 5).map((source) => <UploadReceipt key={source.id} source={source} onOpen={() => { setShowUpload(false); select(`private:${source.id}`, "Content"); }} />)}</div></Dialog.Popup></Dialog.Portal></Dialog.Root>
    <Dialog.Root open={bulkAction.open} onOpenChange={(open) => { if (!open && !busy) setBulkAction((current) => ({ ...current, open: false })); }}><Dialog.Portal className="source-dialog-portal" data-pointer-motion={pointerMotion || undefined}><Dialog.Backdrop className="evidence-backdrop" /><Dialog.Popup className="source-upload-dialog"><Dialog.Title>{bulkAction.kind === "delete" ? "Delete selected sources?" : "Move selected sources to a case"}</Dialog.Title><Dialog.Description>{bulkAction.kind === "delete" ? "Originals, extracted text, and notes will be removed. Existing downloaded copies and submitted requests are not deleted." : "This organizes private uploads only. It does not publish them or turn them into checked historical evidence."}</Dialog.Description>{bulkAction.kind === "move" && <label className="source-form-field">Case<select value={targetCase} onChange={(event) => setTargetCase(event.target.value)}><option value="">Unassigned</option>{caseOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>}{actionError && <p className="notice notice-error" role="alert">{actionError}</p>}<div className="source-modal-actions"><button className="secondary-button" disabled={busy} onClick={() => setBulkAction((current) => ({ ...current, open: false }))}>Cancel</button><button className={bulkAction.kind === "delete" ? "secondary-button source-danger" : "primary-button"} disabled={busy || !allPrivate} onClick={() => void runBulk()}>{busy ? "Working…" : bulkAction.kind === "delete" ? "Delete sources" : "Move sources"}</button></div></Dialog.Popup></Dialog.Portal></Dialog.Root>
    {!demo && <details className="sources-search-disclosure"><summary>Search inside your uploads by topic</summary><PrivateSourceSearch onSelect={(id) => select(`private:${id}`, "Content")} /></details>}
  </section>;
}

// Upload progress as three stages, so a viewer sees where the file is and what failed.
function UploadReceipt({ source, onOpen }: { source: PrivateSource; onOpen: () => void }) {
  const readiness = uploadReadiness(source);
  const failed = readiness === "Couldn't read";
  const stages = [
    ["Saved privately", "done"],
    [failed ? "Couldn't read the text" : readiness === "Ready to use" ? "Text read" : "Reading text…", failed ? "failed" : readiness === "Ready to use" ? "done" : "current"],
    ...(failed ? [] : [["Ready in your library", readiness === "Ready to use" ? "done" : undefined] as const]),
  ] as const;
  return <div className="source-upload-receipt" data-state={failed ? "failed" : readiness === "Ready to use" ? "ready" : "working"}>
    <div className="source-upload-receipt-head"><FileIcon type={source.mimeType} /><span>{source.name}<small>{fileLabel(source.mimeType)} · {(source.size / 1024).toFixed(1)} KiB · private until {expiryDate(source)}</small></span><Status value={readiness} /></div>
    <div className="source-upload-progress" aria-hidden="true" />
    <ol className="source-upload-stages">{stages.map(([label, state]) => <li key={label} data-state={state}>{label}</li>)}</ol>
    {failed && source.error && <p className="notice notice-error">{source.error}</p>}
    {readiness === "Ready to use" && <div className="source-upload-receipt-actions"><button className="secondary-button" type="button" onClick={onOpen}>Open in library</button>{demo && source.mimeType === "application/pdf" && <a className="primary-button" href={`/?sop&source=${source.id}`}>Ask this SOP</a>}</div>}
  </div>;
}

function SourceDetail({ resource, sources, caseOptions, tab, setTab, relatedView, setRelatedView, mapViewport, close, select, pointerMotion, focusPassage }: { focusPassage: string | null; resource: Resource; sources: SourceCatalogEntry[]; caseOptions: [string, string][]; tab: Tab; setTab: (tab: Tab) => void; relatedView: "list" | "map"; setRelatedView: (view: "list" | "map") => void; mapViewport: RefObject<MapViewport | null>; close: () => void; select: (key: string, tab?: Tab) => void; pointerMotion: boolean }) {
  const library = usePrivateUploads();
  const { detail: loadDetail, token } = library;
  const [detail, setDetail] = useState<PrivateSourceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<{ kind: "move" | "delete"; open: boolean }>({ kind: "move", open: false });
  const [targetCase, setTargetCase] = useState("");
  const [notes, setNotes] = useState(resource.privateSource?.notes ?? "");
  const [notesBase, setNotesBase] = useState(resource.privateSource?.notes ?? "");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [documentQuery, setDocumentQuery] = useState("");
  const tabId = useId();
  const privateSource = resource.privateSource;
  const corpusSource = resource.corpusSource;
  // Public case files are read-only and have no notes or activity of their own.
  const visibleTabs = privateSource ? tabs : tabs.filter((name) => name !== "Notes" && name !== "Activity");
  const processing = ["Extracting", "Indexing"].includes(resource.status);
  const activityRows = useMemo(() => {
    const occurrences = new Map<string, number>();
    return (privateSource?.activity ?? []).map((event) => {
      const identity = JSON.stringify([event.at, event.state, event.message]);
      const occurrence = occurrences.get(identity) ?? 0;
      occurrences.set(identity, occurrence + 1);
      return { event, key: `${identity}:${occurrence}` };
    });
  }, [privateSource?.activity]);
  const savedNotes = privateSource?.notes ?? "";
  const notesConflict = savedNotes !== notesBase && notes !== savedNotes;
  if (savedNotes !== notesBase && (notes === notesBase || notes === savedNotes)) {
    setNotes(savedNotes);
    setNotesBase(savedNotes);
  }
  useEffect(() => {
    setDetail(null); setError(null);
    if (!privateSource) return;
    const controller = new AbortController();
    void loadDetail(privateSource.id, controller.signal).then((source) => { if (!controller.signal.aborted) setDetail(source); }).catch((failure: unknown) => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Content could not be retrieved."); });
    return () => controller.abort();
  }, [privateSource?.id, privateSource?.updatedAt, privateSource?.state, loadDetail, token]);
  const related = sources.filter((source) => source.caseId === resource.caseId && source.versionId !== corpusSource?.versionId);
  async function save(changes: { notes?: string; caseId?: string | null }) {
    if (!privateSource || busy) return;
    setBusy(true); setError(null); setSaved(false);
    try { await library.update(privateSource.id, changes.notes !== undefined ? { ...changes, previousNotes: notesBase } : changes); if (changes.notes !== undefined) setNotesBase(changes.notes); setAction((current) => ({ ...current, open: false })); setSaved(true); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Your changes could not be saved."); }
    finally { setBusy(false); }
  }
  const openContent = () => {
    setTab("Content");
    document.getElementById(`${tabId}-Content`)?.focus();
  };
  return <>
    <header className="source-detail-heading"><FileIcon type={resource.type} /><div><h2>{resource.title}</h2><p>{privateSource ? `Private to this browser · until ${expiryDate(privateSource)}` : `${resource.group} · Fictional case file`}</p></div><button className="icon-button" aria-label="Close source details" onClick={close}><Icon name="close" /></button></header>
    <div className="source-detail-actions">{privateSource ? <>
        {privateSource.hasText && (demo ? privateSource.mimeType === "application/pdf" && <a className="primary-button" href={`/?sop&source=${privateSource.id}`}>Ask this SOP</a>
          : <a className="primary-button" href="/" onClick={() => window.dispatchEvent(new CustomEvent("memory-bank:attach-source", { detail: privateSource.id }))}>Use in Ask</a>)}
        {privateSource.mimeType === "text/html"
          ? <button className="secondary-button" onClick={() => void library.download(privateSource)}><Icon name="download" />Download original</button>
          : <button className="secondary-button" onClick={() => void library.download(privateSource, true)}><Icon name="open" />Open original</button>}
      </> : <>{tab !== "Content" && <button className="primary-button" onClick={openContent} disabled={corpusSource!.availability !== "available"}>Read source passages</button>}{corpusSource!.availability === "available" && <a className="secondary-button" href={`/api/evidence/originals/${encodeURIComponent(corpusSource!.versionId)}`}><Icon name="download" />Download original</a>}</>}</div>
    <div className="source-detail-tabs" role="tablist" aria-label="Source detail sections">{visibleTabs.map((name, index) => <button role="tab" key={name} id={`${tabId}-${name}`} aria-controls={`${tabId}-panel`} aria-selected={tab === name} tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)} onKeyDown={(event) => {
      const next = event.key === "ArrowRight" ? (index + 1) % visibleTabs.length : event.key === "ArrowLeft" ? (index + visibleTabs.length - 1) % visibleTabs.length : event.key === "Home" ? 0 : event.key === "End" ? visibleTabs.length - 1 : null;
      if (next !== null) { event.preventDefault(); setTab(visibleTabs[next]); event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus(); }
    }}>{name}</button>)}</div>
    <div className="source-detail-body" data-reading={tab === "Content" || undefined} role="tabpanel" id={`${tabId}-panel`} aria-labelledby={`${tabId}-${tab}`} tabIndex={0}>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {tab === "Overview" && <>
        {privateSource ? <dl className="source-overview-grid">
          <div><dt>Status</dt><dd><Status value={resource.status} /></dd></div>
          <div><dt>Expires</dt><dd>{dateLabel(privateSource.expiresAt)}</dd></div>
          <div><dt>Added</dt><dd>{dateLabel(privateSource.createdAt)}</dd></div>
          <div><dt>File</dt><dd>{fileLabel(resource.type)} · {(privateSource.size / 1024).toFixed(1)} KiB</dd></div>
          <div><dt>Case</dt><dd>{resource.group}</dd></div>
          {privateSource.sourceUrl && <div><dt>Webpage</dt><dd><a href={privateSource.sourceUrl} target="_blank" rel="noreferrer">{new URL(privateSource.sourceUrl).hostname}</a></dd></div>}
        </dl> : <>
        <section className="source-about"><h3>About this source</h3><p>{`A fictional case file from ${resource.group}. It's evidence, not advice.`}</p></section>
        <dl className="source-overview-grid"><div><dt>Version</dt><dd>{corpusSource!.versionId}</dd></div><div><dt>File type</dt><dd>{fileLabel(resource.type)}</dd></div><div><dt>Case</dt><dd>{resource.group}<small>Example case file</small></dd></div><div><dt>Date in the file</dt><dd>{dateLabel(resource.date)}</dd></div><div><dt>Passages</dt><dd>{`${corpusSource!.passages.length} passages`}</dd></div><div><dt>Original file</dt><dd>{corpusSource!.availability === "available" ? "Available" : corpusSource!.availability.replace(/^./, (c) => c.toUpperCase())}<small>{corpusSource!.availability === "available" ? "Unchanged since it was added" : ""}</small></dd></div><div><dt>Visibility</dt><dd><Visibility privateSource={false} /><small>Fictional examples, not real client records</small></dd></div></dl></>}
        {privateSource?.error && <p className="notice notice-error">{privateSource.hasText ? "The text was read, so you can use this file in Ask. It couldn't be added to topic search. Choose Try again to retry." : privateSource.error}</p>}
        {corpusSource && corpusSource.availability !== "available" && <p className="notice notice-warning">{corpusSource.exclusionReasons.join(" ")}</p>}
        {privateSource && <div className="source-action-row"><button className="secondary-button" onClick={() => setTab("Notes")}><Icon name="note" />{privateSource.notes ? "Edit notes" : "Add note"}</button><button className="secondary-button" disabled={processing} onClick={() => { setTargetCase(resource.caseId); setAction({ kind: "move", open: true }); }}><Icon name="move" />Move to case</button><button className="secondary-button source-danger" onClick={() => setAction({ kind: "delete", open: true })}><Icon name="delete" />Delete source</button>{["pending", "failed", "needs_review"].includes(privateSource.state) && <button className="secondary-button" onClick={() => void library.process(privateSource.id)}>Try again</button>}</div>}
      </>}
      {tab === "Content" && (privateSource ? detail ? detail.text ? <>{detail.warning && <p className="notice notice-warning">{detail.warning}</p>}<label className="source-document-search"><Icon name="search" /><span className="visually-hidden">Search in this document</span><input type="search" placeholder="Search in this document…" value={documentQuery} onChange={(event) => setDocumentQuery(event.target.value)} /></label><article className="source-private-content">{documentQuery && !detail.text.toLocaleLowerCase().includes(documentQuery.toLocaleLowerCase()) ? <p role="status">No matching text in this document.</p> : <pre><Highlight text={detail.text} query={documentQuery} /></pre>}</article></> : <p role="status">{resource.status === "Reading file…" ? "Reading file…" : "No text could be read from this file. Open the original instead."}</p> : !error && <p role="status">Loading private content…</p> : <CorpusReader source={corpusSource!} focusPassage={focusPassage} />)}
      {tab === "Related" && <>
        <div className="source-related-heading"><h3>Case connections</h3><div className="source-related-view" role="group" aria-label="Related sources view">{(["list", "map"] as const).map((view) => <button key={view} type="button" aria-pressed={relatedView === view} onClick={() => setRelatedView(view)}>{view === "list" ? "List" : "Map"}</button>)}</div></div>
        <p className="source-reading-note">Other files from the same case. Being listed here doesn't mean they fit your request.</p>
        {relatedView === "map" && resource.caseId ? <SourceMap resource={resource} related={related} select={select} mapViewport={mapViewport} /> : related.length ? <ul className="source-related-list">{related.map((source) => <li key={source.versionId}><button onClick={() => select(`corpus:${source.versionId}`)}><FileIcon type={source.mimeType} /><span><strong>{source.title}</strong><small title={source.versionId}>{source.passages.length} passages</small></span><Icon name="right" /></button></li>)}</ul> : <p>No related sources have been established{privateSource && !privateSource.caseId ? ". Assign a case to organize this private file alongside its public case documents." : "."}</p>}
      </>}
      {tab === "Notes" && (privateSource ? <form className="source-notes-form" onSubmit={(event) => { event.preventDefault(); void save({ notes }); }}><label htmlFor={`${tabId}-notes`}>Private source notes</label><p className="field-hint">Notes share this source’s access and expiry. They are not evidence and are not sent to Ask.</p><textarea id={`${tabId}-notes`} maxLength={4000} value={notes} onChange={(event) => { setNotes(event.target.value); setSaved(false); }} placeholder="Add context, questions, or things to review…" />{notesConflict && <p className="notice notice-warning" role="alert">These notes changed in another tab. Your draft has been kept. Copy it before loading the newer saved notes. <button className="text-button" type="button" onClick={() => { setNotes(savedNotes); setNotesBase(savedNotes); }}>Load latest notes</button></p>}<div><small>{notes.length} / 4,000</small><button className="primary-button" type="submit" disabled={busy || processing || notesConflict || notes === privateSource.notes}>{busy ? "Saving…" : "Save notes"}</button></div>{processing && <p className="field-hint">Notes can be saved once processing finishes.</p>}{saved && <p role="status">Notes saved.</p>}</form> : <p>Example case files can't be edited. You can add notes to your own uploads.</p>)}
      {tab === "Activity" && (privateSource ? <ol className="source-activity-list">{activityRows.map(({ event, key }) => <li key={key}><strong>{uploadStateLabels[event.state]}</strong><time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time><p>{event.message}</p></li>)}</ol> : <><h3>Retained source version</h3><p>{corpusSource!.versionId}</p><p className="field-hint">Source-stated date: {dateLabel(resource.date)}. No upload, author, or processing history is inferred for this curated document.</p><Status value={resource.status} /></>)}
    </div>
    <Dialog.Root open={action.open} onOpenChange={(open) => { if (!open && !busy) setAction((current) => ({ ...current, open: false })); }}><Dialog.Portal className="source-dialog-portal" data-pointer-motion={pointerMotion || undefined}><Dialog.Backdrop className="evidence-backdrop" /><Dialog.Popup className="source-upload-dialog"><Dialog.Title>{action.kind === "delete" ? "Delete this source?" : "Move to case"}</Dialog.Title><Dialog.Description>{action.kind === "delete" ? `Remove ${resource.title}, its extracted content, and notes. Downloaded copies and previously submitted requests are not deleted.` : "Organize this private file under a case. It stays private and does not become historical evidence."}</Dialog.Description>{action.kind === "move" && <label className="source-form-field">Case<select value={targetCase} onChange={(event) => setTargetCase(event.target.value)}><option value="">Unassigned</option>{caseOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>}{error && <p className="notice notice-error" role="alert">{error}</p>}<div className="source-modal-actions"><button className="secondary-button" disabled={busy} onClick={() => setAction((current) => ({ ...current, open: false }))}>Cancel</button><button className={action.kind === "delete" ? "secondary-button source-danger" : "primary-button"} disabled={busy} onClick={() => {
      if (action.kind === "move") void save({ caseId: targetCase || null });
      else if (privateSource) { setBusy(true); setError(null); void library.remove(privateSource.id).then(close).catch((failure: unknown) => setError(failure instanceof Error ? failure.message : "The source could not be deleted.")).finally(() => setBusy(false)); }
    }}>{busy ? "Working…" : action.kind === "delete" ? "Delete source" : "Move source"}</button></div></Dialog.Popup></Dialog.Portal></Dialog.Root>
  </>;
}

function SourceMap({ resource, related, select, mapViewport }: { resource: Resource; related: SourceCatalogEntry[]; select: (key: string, tab?: Tab) => void; mapViewport: RefObject<MapViewport | null> }) {
  const captionId = useId();
  const nodes = [...related, ...(resource.corpusSource ? [resource.corpusSource] : [])].sort((a, b) => a.versionId.localeCompare(b.versionId));
  const rings = Math.max(1, Math.ceil(nodes.length / 6));
  const size = 360 + (rings - 1) * 280;
  const height = size + (resource.privateSource && nodes.length ? 120 : 0);
  const center = size / 2;
  const positions = nodes.map((source, index) => {
    const ring = Math.floor(index / 6);
    const count = Math.min(6, nodes.length - ring * 6);
    const angle = -Math.PI / 2 + (index % 6) * 2 * Math.PI / count;
    const radius = 120 + ring * 140;
    return { key: `corpus:${source.versionId}`, title: source.title, detail: `${source.passages.length} passages`, rawId: source.versionId, x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius };
  });
  if (resource.privateSource) positions.push({ key: resource.key, title: resource.title, detail: "Private upload", rawId: resource.privateSource.id, x: center, y: nodes.length ? size + 60 : 60 });
  return <figure className="source-map">
    <div className="source-map-scroll" role="region" aria-label="Case connection map" aria-describedby={captionId} tabIndex={0}
      ref={(element) => { const saved = mapViewport.current; if (element && saved?.caseId === resource.caseId) { element.scrollLeft = saved.left; element.scrollTop = saved.top; } }}
      onScroll={(event) => { mapViewport.current = { caseId: resource.caseId, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop }; }}>
      <div className="source-map-canvas" style={{ width: size, height }}>
        <svg width={size} height={height} aria-hidden="true">
          {Array.from({ length: rings }, (_, ring) => <circle className="source-map-orbit" key={ring} cx={center} cy={center} r={120 + ring * 140} />)}
          {positions.map((node) => <line key={node.key} className={`source-map-link${node.key.startsWith("private:") ? " is-private" : ""}`} x1={center} y1={center} x2={node.x} y2={node.y} />)}
        </svg>
        <div className="source-map-case" style={{ left: center, top: center }} title={resource.group}><span>Case</span><strong>{resource.group}</strong></div>
        {positions.map((node) => <button key={node.key} type="button" className="source-map-node" style={{ left: node.x, top: node.y }} aria-pressed={node.key === resource.key} aria-label={`${node.title} · ${node.detail}${node.key === resource.key ? " · Current source" : ""}`} title={`${node.title}\n${node.detail}\n${node.rawId}`} onClick={() => select(node.key, "Related")}><span className="source-map-dot" aria-hidden="true" /><strong>{node.title}</strong><small>{node.key === resource.key ? "Current source" : "View source"}{node.key.startsWith("private:") && " · Private"}</small></button>)}
      </div>
    </div>
    <figcaption id={captionId}>Lines mean “belongs to case” only. Select a document to explore it.{resource.privateSource && " The dashed line is a private case assignment, not published evidence."}</figcaption>
  </figure>;
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return text;
  const parts: ReactNode[] = [];
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), "giu");
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    parts.push(text.slice(start, match.index), <mark key={match.index}>{match[0]}</mark>);
    start = match.index + match[0].length;
  }
  parts.push(text.slice(start));
  return parts;
}
// Searches the text of every readable public passage; passages load once and are cached.
function useDocumentTextMatches(sources: SourceCatalogEntry[], query: string, caseId: string) {
  const [passages, setPassages] = useState<{ source: SourceCatalogEntry; passage: PassageView; index: number }[] | null>(null);
  const wanted = query.trim().length >= 3;
  useEffect(() => {
    if (!wanted || passages || !sources.length) return;
    let active = true;
    void Promise.all(sources.filter((source) => source.availability === "available").flatMap((source) =>
      source.passages.map(async (ref, index) => { const passage = await loadPassage(ref); return passage ? [{ source, passage, index }] : []; })))
      .then((items) => { if (active) setPassages(items.flat()); });
    return () => { active = false; };
  }, [wanted, passages, sources]);
  if (!wanted) return [];
  if (!passages) return null;
  const needle = query.trim().toLocaleLowerCase();
  return passages.filter(({ source, passage }) => (!caseId || source.caseId === caseId) && passage.excerpt.toLocaleLowerCase().includes(needle));
}

function snippet(text: string, query: string) {
  const at = text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (at < 0 || text.length <= 180) return text;
  const start = Math.max(0, at - 70);
  return `${start > 0 ? "…" : ""}${text.slice(start, start + 180).trim()}${start + 180 < text.length ? "…" : ""}`;
}

function CorpusReader({ source, focusPassage }: { source: SourceCatalogEntry; focusPassage: string | null }) {
  const [passages, setPassages] = useState<PassageView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  useEffect(() => {
    if (source.availability !== "available") return;
    setPassages(null); setError(null);
    let active = true;
    void Promise.all(source.passages.map(async (ref) => {
      const body = await loadPassage(ref);
      if (!body) throw new Error("A retained passage could not be loaded. The reader has not substituted another source.");
      if (!isPassage(body, ref) || body.sourceKind !== ref.sourceKind) throw new Error("A passage did not match this exact source version; its content was withheld.");
      return body;
    })).then((items) => {
      if (!active) return;
      setPassages(items);
      // Open on the requested passage, else the first passage with real content rather than the disclaimer or title.
      setSelected(items.find((item) => item.passageId === focusPassage)?.passageId ?? items.find((item) => !isStructuralPassage(item.excerpt))?.passageId ?? items[0]?.passageId ?? "");
    }).catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : "Passages are unavailable."); });
    return () => { active = false; };
  }, [source.versionId, source.availability, source.passages, focusPassage]);
  const matches = passages?.filter((passage) => `${passage.excerpt} ${passage.passageId}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())) ?? [];
  const current = matches.find((passage) => passage.passageId === selected) ?? matches[0];
  const index = current ? matches.indexOf(current) : -1;
  if (source.availability !== "available") return <p className="notice notice-warning">{source.exclusionReasons.join(" ") || "This source is unavailable for inspection."}</p>;
  if (error) return <p className="notice notice-error" role="alert">{error}</p>;
  if (!passages) return <p role="status">Loading exact retained passages…</p>;
  const name = (passage: PassageView) => passageLabel(passage, passages.indexOf(passage));
  return <div className="source-reader">
    <div className="source-reader-toolbar">
      <label className="source-document-search"><Icon name="search" /><span className="visually-hidden">Search in this document</span><input type="search" placeholder="Search in this document…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="source-reader-pagination">
        <button className="icon-button" aria-label="Previous passage" disabled={index <= 0} onClick={() => setSelected(matches[index - 1].passageId)}><Icon name="left" /></button>
        <span role="status">{index + 1} / {matches.length}</span>
        <button className="icon-button" aria-label="Next passage" disabled={index < 0 || index >= matches.length - 1} onClick={() => setSelected(matches[index + 1].passageId)}><Icon name="right" /></button>
      </div>
    </div>
    <div className="source-reader-layout">
      <nav aria-label="Document passages"><h3>Contents</h3>
        <label className="source-reader-jump"><span className="visually-hidden">Jump to passage</span><select value={current?.passageId ?? ""} onChange={(event) => setSelected(event.target.value)}>
          {matches.map((passage) => <option key={passage.passageId} value={passage.passageId}>{passages.indexOf(passage) + 1}. {name(passage)}</option>)}
        </select></label>
        <ol>{matches.map((passage) => <li key={passage.passageId} data-structural={isStructuralPassage(passage.excerpt) || undefined}><button
          aria-current={current?.passageId === passage.passageId ? "true" : undefined} onClick={() => setSelected(passage.passageId)}>
          <span className="source-reader-number">{passages.indexOf(passage) + 1}</span><span>{name(passage)}</span>
          {typeof passage.location.page === "number" && <small>p. {passage.location.page}</small>}
        </button></li>)}</ol></nav>
      {current ? <article className="source-reader-document">
        <p className="eyebrow">Passage {passages.indexOf(current) + 1} of {passages.length}{current.passageId === focusPassage ? " · matches your search" : ""}</p>
        <div className="source-reader-document-heading"><h3>{name(current)}</h3></div>
        <blockquote>{query ? <Highlight text={current.excerpt} query={query} /> : <QuotedText text={current.excerpt} />}</blockquote>
        <details className="passage-record"><summary>File details</summary>
          <dl className="source-location">
            <div><dt>Version</dt><dd>{source.versionId}</dd></div><div><dt>Passage</dt><dd>{current.passageId}</dd></div>
            <div><dt>Text type</dt><dd>{current.sourceKind.replaceAll("_", " ")}</dd></div>
            {Object.entries(current.location).map(([key, value]) => <div key={key}><dt>{key.replace(/([a-z])([A-Z])/g, "$1 $2")}</dt><dd>{Array.isArray(value) ? value.join(", ") : value === null ? "Not stated" : String(value)}</dd></div>)}
          </dl>
        </details>
      </article> : <p className="sources-reader-empty" role="status">{query ? "No matching passages. Try another phrase." : "No inspectable passages are retained."}</p>}
    </div>
  </div>;
}

function PrivateSourceSearch({ onSelect }: { onSelect: (id: string) => void }) {
  const library = usePrivateUploads();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ sourceId: string; name: string; chunk: number; excerpt: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    setResults(null); setError(null); setBusy(false);
    return () => controller.current?.abort();
  }, [library.token]);
  useEffect(() => {
    setResults((items) => items?.filter((item) => library.sources.some((source) => source.id === item.sourceId && Date.parse(source.expiresAt) > Date.now())) ?? null);
  }, [library.sources]);
  const visibleResults = results?.filter((item) => library.sources.some((source) => source.id === item.sourceId && Date.parse(source.expiresAt) > Date.now())) ?? null;
  if (!library.sources.length) return <p className="field-hint">Add private sources and wait for confirmed indexing to search their content by meaning.</p>;
  return <form className="private-source-search" aria-label="Search private source content" onSubmit={async (event) => {
    event.preventDefault(); if (busy || !query.trim()) return;
    setBusy(true); setError(null); setResults(null);
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    try {
      const response = await fetch("/api/uploads/search", { method: "POST", signal: request.signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${library.token}` }, body: JSON.stringify({ query: query.trim() }) });
      if (!response.ok) throw new Error(`Private search is unavailable (HTTP ${response.status}). Indexed sources remain available for browsing.`);
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || !("results" in body) || !Array.isArray(body.results) || !body.results.every((item) => item && typeof item === "object" && typeof item.sourceId === "string" && library.sources.some((source) => source.id === item.sourceId) && typeof item.excerpt === "string" && typeof item.name === "string" && Number.isSafeInteger(item.chunk))) throw new Error("Private search returned unverified results; they were not shown.");
      if (!request.signal.aborted) setResults(body.results);
    } catch (failure) { if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : "Private search failed."); }
    finally { if (!request.signal.aborted) setBusy(false); }
  }}><p className="field-hint">On submit, Cloudflare Workers AI embeds this query and searches this browser’s private namespace. Similarity is not a checked recommendation.</p><div className="source-semantic-controls"><label>Private search<input type="search" value={query} maxLength={1024} onChange={(event) => setQuery(event.currentTarget.value)} placeholder="Describe what you need…" /></label><Button className="secondary-button" type="submit" disabled={busy || !query.trim()}>{busy ? "Searching…" : "Search private sources"}</Button></div>{error && <p className="notice notice-error" role="alert">{error}</p>}{visibleResults && <div role="status">{visibleResults.length} private passage matches</div>}{visibleResults?.map((result) => <article className="private-search-match" key={`${result.sourceId}-${result.chunk}`}><button type="button" className="text-button" onClick={() => onSelect(result.sourceId)}>{result.name} · chunk {result.chunk + 1}</button><blockquote>{result.excerpt}</blockquote></article>)}</form>;
}
