import { useState } from "react";
import { BookOpen, Download, LoaderCircle } from "lucide-react";
import FuriganaResults from "./FuriganaResults";
import { applyDemoReviews } from "./demo-reviews";
import { downloadDictionary } from "./dictionary-export";
import { analyzeEpub } from "./epub";
import type { EpubAnalysis } from "./epub";
import { fetchTestEpub, testEpubFileName, testEpubTitle, testEpubUrl } from "./test-epub";
import "./App.css";

export default function HostedDemo() {
  const [analysis, setAnalysis] = useState<EpubAnalysis>();
  const [busy, setBusy] = useState<"reading" | "exporting">();
  const [error, setError] = useState("");

  async function runDemo() {
    setBusy("reading");
    setError("");
    try {
      setAnalysis(applyDemoReviews(await analyzeEpub(await fetchTestEpub())));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The demo could not be loaded.");
    } finally {
      setBusy(undefined);
    }
  }

  async function exportDemo(results: EpubAnalysis) {
    setBusy("exporting");
    setError("");
    try {
      await downloadDictionary([{ title: testEpubTitle, analysis: results }]);
    } catch {
      setError("The dictionary could not be exported. Try downloading it again.");
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <h1>EPUB Name Dictionary</h1>
      </header>
      <section className="workspace" aria-labelledby="demo-book-title">
        <header className="workspace-header hosted-demo-header">
          <div className="workspace-title">
            <h2 id="demo-book-title">{testEpubTitle}</h2>
            <p>A short fictional story in Japanese. The demo reads its Furigana in your browser and uses a prepared AI review.</p>
          </div>
          <div className="workspace-actions">
            <button type="button" className="process-button" disabled={Boolean(busy) || Boolean(analysis)} onClick={() => void runDemo()}>
              {busy === "reading" ? "Reading EPUB…" : analysis ? "Demo ready" : "Try the demo EPUB"}
              {busy === "reading" ? <LoaderCircle className="spinner" size={17} aria-hidden="true" /> : <BookOpen size={17} aria-hidden="true" />}
            </button>
            {analysis && (
              <button type="button" className="export-button" disabled={Boolean(busy)} onClick={() => void exportDemo(analysis)}>
                {busy === "exporting" ? "Exporting…" : "Export as Dictionary"}
                <Download size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>
        <div className="book-panel hosted-demo-body">
          <p className="hosted-demo-links">
            <a href={testEpubUrl} download={testEpubFileName}>Download demo EPUB</a>
            <a href="https://github.com/schauerstoff/epub-name-dictionary#run-locally-recommended">Run locally with Ollama for your own books</a>
          </p>
          {error && <p className="analysis-error" role="alert">{error}</p>}
          {analysis && <FuriganaResults analysis={analysis} prepared />}
        </div>
      </section>
    </main>
  );
}
