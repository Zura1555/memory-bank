import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SopAnswer } from "../src/server/sop-demo";
import { uploadReadiness, type PrivateSource } from "../src/shared/uploads";
import { usePrivateUploads } from "./uploads";

// Local SOP demo: the viewer uploads a PDF into Sources, then asks it questions here.
export const SAMPLE_SOP = { url: "/samples/anduin-subscription-sop-sample.pdf", name: "anduin-subscription-sop-sample.pdf" };
type Result = SopAnswer & { sourceId: string; name: string; ms: number };
const examples = [
  ["Final form QA", "What should I verify before handing off a configured subscription form?"],
  ["Conflicting sources", "The subscription PDF and configuration brief disagree on trustee signatures. What should I do?"],
  ["Exception handoff", "What should an exception handoff include?"],
  ["Paraphrase", "The brief says two trustees but the PDF says one"],
  ["Outside the SOP", "How do I verify the wire instructions?"],
] as const;

const readyPdfs = (sources: PrivateSource[]) => sources.filter((source) => source.mimeType === "application/pdf" && source.hasText);

const icons = {
  file: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  check: "m5 12 4 4 10-10",
  open: "M14 4h6v6m0-6-9 9M10 5H5v14h14v-5",
  alert: "M12 8v5m0 3h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0",
  quote: "M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6",
  spark: "M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6",
};
function Icon({ name, size = 16 }: { name: keyof typeof icons; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;
}

// Opens the private original in a new tab at one page. Chrome and Firefox PDF viewers honor #page=N.
async function openPdfAt(token: string | null, sourceId: string, page: number) {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  const response = await fetch(`/api/uploads/${encodeURIComponent(sourceId)}/original`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok || !tab) { tab?.close(); throw new Error("The PDF could not be opened. Allow pop-ups and try again."); }
  const url = URL.createObjectURL(await response.blob());
  tab.location.replace(`${url}#page=${page}`);
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

// Shown at the top of Sources in the demo build: the three steps and where the viewer is.
export function SopDemoGuide({ onAdd }: { onAdd: () => void }) {
  const library = usePrivateUploads();
  const [error, setError] = useState<string | null>(null);
  const sample = library.sources.find((source) => source.name === SAMPLE_SOP.name);
  const ready = readyPdfs(library.sources)[0];
  const stage = ready ? 3 : sample || library.uploading ? 2 : 1;
  async function uploadSample() {
    setError(null);
    onAdd();
    try {
      const response = await fetch(SAMPLE_SOP.url);
      if (!response.ok) throw new Error();
      await library.upload([new File([await response.blob()], SAMPLE_SOP.name, { type: "application/pdf" })]);
    } catch { setError("The sample PDF could not be loaded. Download it and add it with Add file instead."); }
  }
  return <section className="sop-guide" aria-label="Demo steps">
    <ol className="sop-guide-steps">
      {["Add the sample SOP", "Wait for it to be read", "Ask it a question"].map((label, index) => <li key={label} data-state={index + 1 < stage ? "done" : index + 1 === stage ? "current" : undefined}>
        <span aria-hidden="true">{index + 1 < stage ? <Icon name="check" size={13} /> : index + 1}</span>{label}
      </li>)}
    </ol>
    <div className="sop-guide-body">
      {stage === 1 && <><p>Add <strong>Subscription form QA &amp; exception handoff</strong>, a 3-page sample SOP. It's synthetic and <strong>not approved Anduin policy</strong>. It joins the case files below, privately.</p>
        <div className="sop-guide-actions"><button className="primary-button" type="button" onClick={() => void uploadSample()}>Upload the sample SOP<Icon name="arrow" /></button><a className="text-button" href={SAMPLE_SOP.url} download>Download it to upload yourself</a></div>
        <p className="field-hint">The button fetches the bundled PDF and uploads it exactly as if you had chosen it. Everything after that is the real upload pipeline.</p></>}
      {stage === 2 && <p role="status" className="sop-guide-working"><span className="sop-spinner" aria-hidden="true" />{sample && uploadReadiness(sample) === "Couldn't read" ? "The PDF couldn't be read. Open it below to see why." : "Reading the PDF's text on this machine…"}</p>}
      {stage === 3 && <div className="sop-guide-ready"><p><strong>{ready.name}</strong> is ready. Open it below to read its text, or ask it what to do.</p>
        <a className="primary-button" href={`/?sop&source=${ready.id}`}>Ask this SOP<Icon name="arrow" /></a></div>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
    </div>
  </section>;
}

export function SopDemo() {
  const library = usePrivateUploads();
  const pdfs = readyPdfs(library.sources);
  const [sourceId, setSourceId] = useState(() => new URLSearchParams(window.location.search).get("source") ?? "");
  const source = pdfs.find((item) => item.id === sourceId) ?? pdfs[0];
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<Result | "error" | "loading" | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!result || result === "loading") return;
    answer.current?.focus({ preventScroll: true });
    answer.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [result]);

  async function ask(text: string) {
    if (!source || !text.trim() || result === "loading") return;
    setQuestion(text);
    setResult("loading");
    setOpenError(null);
    const started = performance.now();
    try {
      const response = await fetch("/api/sop-demo/ask", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${library.token}` },
        body: JSON.stringify({ uploadId: source.id, question: text.trim() }),
      });
      if (!response.ok) throw new Error();
      setResult({ ...await response.json() as SopAnswer & { sourceId: string; name: string }, ms: Math.round(performance.now() - started) });
    } catch { setResult("error"); }
  }
  function submit(event: FormEvent) { event.preventDefault(); void ask(question); }

  const hero = (text: string) => <header className="sop-hero">
    <span className="sop-badge"><Icon name="alert" size={13} />Sample for review · not approved Anduin policy</span>
    <h1 id="sop-title">Ask the SOP</h1>
    <p>{text}</p>
  </header>;

  if (!source) return <section className="workflow sop-demo" aria-labelledby="sop-title">
    {hero(library.sources.some((item) => uploadReadiness(item) === "Reading file…") ? "Your PDF is still being read. This page will be ready in a moment." : "Add a PDF SOP in Sources first. Answers come only from that file.")}
    <a className="primary-button" href="/?sources">Go to Sources<Icon name="arrow" /></a>
  </section>;

  return <section className="workflow sop-demo" aria-labelledby="sop-title">
    {hero("Describe your situation. You get the steps to follow, quoted from your PDF, with a link to the page.")}
    <form className="sop-composer" onSubmit={submit}>
      <div className="sop-composer-head">
        <span className="sop-file"><span className="sop-file-icon"><Icon name="file" size={15} /></span>
          {pdfs.length > 1 ? <select aria-label="SOP document" value={source.id} onChange={(event) => { setSourceId(event.target.value); setResult(null); }}>
            {pdfs.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            : <strong>{source.name}</strong>}
        </span>
        <span className="sop-private"><Icon name="lock" size={12} />Private upload</span>
      </div>
      <label className="visually-hidden" htmlFor="sop-question">What's happening?</label>
      <textarea id="sop-question" value={question} maxLength={500} required disabled={result === "loading"} placeholder="What's happening? e.g. The brief and the PDF list different signers"
        onChange={(event) => { setQuestion(event.target.value); if (result !== "loading") setResult(null); }}
        onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void ask(question); } }} />
      <div className="sop-composer-foot">
        <span className="sop-composer-hint">Matches your words against this PDF only. No AI model. Don't enter client data.</span>
        <button type="submit" className="primary-button" disabled={!question.trim() || result === "loading"}>Find the steps<Icon name="arrow" /></button>
      </div>
    </form>
    <div className="sop-suggestions" role="group" aria-label="Example questions">
      <span>Try</span>
      {examples.map(([label, text]) => <button key={label} className="sop-chip" type="button" disabled={result === "loading"} onClick={() => void ask(text)}>{label}</button>)}
    </div>
    <div className="sop-result" ref={answer} tabIndex={-1} aria-live="polite" aria-busy={result === "loading"}>
      {result === "loading" && <div className="sop-skeleton" role="status"><span className="visually-hidden">Searching {source.name}…</span><i /><i /><i /><i /></div>}
      {result === "error" && <p className="notice notice-error" role="alert">The SOP couldn't be searched. Check that the file is still in Sources and try again.</p>}
      {result && typeof result === "object" && result.kind === "no_answer" && <div className="sop-abstain">
        <span className="sop-abstain-icon"><Icon name="alert" size={20} /></span>
        <div>
          <h2>Not covered by this SOP</h2>
          <p>{result.missing.length ? <>It never mentions {result.missing.map((word, index) => <span key={word}>{index ? ", " : ""}<q>{word}</q></span>)}, so it gives no answer rather than a guess.</> : "No section covers enough of your question, so it gives no answer rather than a guess."}</p>
          <p className="sop-meta">Covers final form QA, conflicting source documents, and exception handoff. Ask the responsible team for anything else · {result.ms} ms</p>
        </div>
      </div>}
      {result && typeof result === "object" && result.kind === "answer" && <article className="sop-answer" aria-labelledby="sop-answer-title">
        <header className="sop-answer-heading">
          <div className="sop-answer-tags"><span className="sop-page-tag">Page {result.page}</span><span>{result.section}</span></div>
          <h2 id="sop-answer-title">{result.title}</h2>
          <p>{result.intro}</p>
        </header>
        <h3 className="sop-label">What to do</h3>
        <ol className="sop-steps">
          {result.steps.map((step) => <li key={step.id} data-match={step.match || undefined}>
            <span className="sop-step-number" aria-hidden="true">{step.step}</span>
            <div>
              <h4>{step.title}{step.match && <span className="sop-match"><Icon name="spark" size={11} />Closest to your question</span>}</h4>
              <p>{step.text}</p>
            </div>
          </li>)}
        </ol>
        {result.done && <div className="sop-done"><span className="sop-done-icon"><Icon name="check" size={14} /></span><div><h3 className="sop-label">Done when</h3><p>{result.done.text}</p></div></div>}
        {result.example && <figure className="sop-example"><Icon name="quote" size={18} /><figcaption className="sop-label">Worked example from the SOP</figcaption><blockquote>{result.example.text}</blockquote></figure>}
        <footer className="sop-cite">
          <button type="button" className="secondary-button" onClick={() => void openPdfAt(library.token, result.sourceId, result.page).catch((failure: unknown) => setOpenError(failure instanceof Error ? failure.message : "The PDF could not be opened."))}><Icon name="open" />Open page {result.page} of the PDF</button>
          <span className="sop-meta">Quoted word for word from {result.name}, p. {result.page} · sample, not approved · {result.ms} ms</span>
        </footer>
        {openError && <p className="notice notice-error" role="alert">{openError}</p>}
      </article>}
    </div>
  </section>;
}
