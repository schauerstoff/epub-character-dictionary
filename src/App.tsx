import { useRef, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CircleAlert,
  Download,
  FileText,
  LibraryBig,
  LoaderCircle,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import FuriganaResults from "./FuriganaResults";
import { analyzeEpub } from "./epub";
import type { EpubAnalysis } from "./epub";
import { countExportableCharacters, downloadDictionary } from "./dictionary-export";
import { reviewAnalysisWithOllama } from "./ollama";
import "./App.css";

type Book = {
  id: number;
  file: File;
  title: string;
  status: "queued" | "reading" | "ready" | "processing" | "processed" | "error";
  analysis?: EpubAnalysis;
  error?: string;
};

const statusLabels: Record<Book["status"], string> = {
  queued: "Queued",
  reading: "Reading…",
  ready: "Ready",
  processing: "Processing…",
  processed: "Processed",
  error: "Could not process book",
};

const ollamaEndpointKey = "epub-character-dictionary.ollamaEndpoint";
const ollamaModelKey = "epub-character-dictionary.ollamaModel";
const defaultOllamaEndpoint = "http://localhost:11434";
const defaultOllamaModel = "qwen3.5:9b";

function readSetting(key: string, fallback: string) {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function hasSavedAiSettings() {
  try {
    return Boolean(window.localStorage.getItem(ollamaEndpointKey)?.trim() && window.localStorage.getItem(ollamaModelKey)?.trim());
  } catch {
    return false;
  }
}

function writeSetting(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Local storage is optional; the settings still work for this session.
  }
}

function isValidOllamaEndpoint(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export default function App() {
  const fileInput = useRef<HTMLInputElement>(null);
  const tabList = useRef<HTMLDivElement>(null);
  const nextBookId = useRef(0);
  const dragDepth = useRef(0);
  const workInProgress = useRef(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [selectedId, setSelectedId] = useState<number>();
  const [editingTitleId, setEditingTitleId] = useState<number>();
  const [isDragging, setIsDragging] = useState(false);
  const [importError, setImportError] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [ollamaEndpoint, setOllamaEndpoint] = useState(() => readSetting(ollamaEndpointKey, defaultOllamaEndpoint));
  const [ollamaModel, setOllamaModel] = useState(() => readSetting(ollamaModelKey, defaultOllamaModel));
  const [aiSettingsReady, setAiSettingsReady] = useState(hasSavedAiSettings);
  const [aiSettingsMessage, setAiSettingsMessage] = useState("");
  const [aiSettingsError, setAiSettingsError] = useState("");

  const readyCount = books.filter((book) => book.status === "ready").length;
  const processedCount = books.filter((book) => book.status === "processed").length;
  const exportBooks = books.flatMap((book) => book.status === "processed" && book.analysis
    ? [{ title: book.title || book.file.name, analysis: book.analysis }]
    : []);
  const exportableCount = countExportableCharacters(exportBooks);
  const isImporting = books.some((book) => book.status === "queued" || book.status === "reading");
  const isProcessing = books.some((book) => book.status === "processing");
  const isBusy = isImporting || isProcessing;

  function updateBook(id: number, update: Partial<Pick<Book, "title" | "status" | "analysis" | "error">>) {
    setBooks((current) => current.map((book) => book.id === id ? { ...book, ...update } : book));
  }

  function removeBook(id: number) {
    const book = books.find((entry) => entry.id === id);
    if (!book || !window.confirm(`Remove "${book.title || book.file.name}" from the Books list?`)) return;
    const index = books.findIndex((book) => book.id === id);
    const remaining = books.filter((book) => book.id !== id);
    setBooks(remaining);
    setEditingTitleId((current) => current === id ? undefined : current);
    if (selectedId === id) setSelectedId(remaining[Math.min(index, remaining.length - 1)]?.id);
  }

  async function importBooks(files: File[]) {
    if (workInProgress.current || files.length === 0) return;

    const incoming = files
      .filter((file) => /\.epub$/i.test(file.name))
      .map((file): Book => ({
        id: nextBookId.current++,
        file,
        title: file.name.replace(/\.epub$/i, "") || file.name,
        status: "queued",
      }));

    setImportError(incoming.length < files.length ? "Only .epub files can be added." : "");
    if (incoming.length === 0) return;

    workInProgress.current = true;
    setBooks((current) => [...current, ...incoming]);
    setSelectedId((current) => current ?? incoming[0].id);

    for (const { id, file } of incoming) {
      updateBook(id, { status: "reading" });
      try {
        if (file.size === 0) {
          updateBook(id, { status: "error", error: "This file is empty." });
          continue;
        }
        await file.slice(0, 1).arrayBuffer();
        updateBook(id, { status: "ready" });
      } catch {
        updateBook(id, { status: "error", error: "The browser could not open this file." });
      }
    }
    workInProgress.current = false;
  }

  async function processAll() {
    if (workInProgress.current || readyCount === 0 || !aiSettingsReady) return;
    workInProgress.current = true;

    try {
      for (const book of books.filter((entry) => entry.status === "ready")) {
        updateBook(book.id, { status: "processing" });
        try {
          const analysis = await analyzeEpub(book.file);
          const reviewedAnalysis = await reviewAnalysisWithOllama(
            analysis,
            {
              bookTitle: book.title || book.file.name,
              endpoint: ollamaEndpoint,
              model: ollamaModel,
            },
            { onAnalysisChange: (nextAnalysis) => updateBook(book.id, { analysis: nextAnalysis }) },
          );
          updateBook(book.id, { status: "processed", analysis: reviewedAnalysis });
        } catch (error) {
          console.error("[local-ai] EPUB processing stopped", { book: book.title || book.file.name, error });
          updateBook(book.id, {
            status: "error",
            error: error instanceof Error ? error.message : "This EPUB could not be processed.",
          });
        }
      }
    } finally {
      workInProgress.current = false;
    }
  }

  async function loadTestEpub() {
    if (workInProgress.current) return;
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}furigana-test-book.epub`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const file = new File([blob], "Furigana Test Book.epub", { type: "application/epub+zip" });
      await importBooks([file]);
    } catch {
      setImportError("The test EPUB could not be loaded.");
    }
  }

  async function exportAsDictionary() {
    if (isExporting || exportableCount === 0) return;
    setIsExporting(true);
    setExportError("");
    try {
      await downloadDictionary(exportBooks);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "The dictionary could not be exported.");
    } finally {
      setIsExporting(false);
    }
  }

  function setAiParameters() {
    const endpoint = ollamaEndpoint.trim();
    const model = ollamaModel.trim();
    if (!isValidOllamaEndpoint(endpoint)) {
      setAiSettingsReady(false);
      setAiSettingsMessage("");
      setAiSettingsError("Enter a valid Ollama URL, such as http://localhost:11434.");
      return;
    }
    if (!model) {
      setAiSettingsReady(false);
      setAiSettingsMessage("");
      setAiSettingsError("Enter an Ollama model name.");
      return;
    }
    writeSetting(ollamaEndpointKey, endpoint);
    writeSetting(ollamaModelKey, model);
    setOllamaEndpoint(endpoint);
    setOllamaModel(model);
    setAiSettingsReady(true);
    setAiSettingsError("");
    setAiSettingsMessage("AI parameters saved. Process All will now run the local AI review automatically.");
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);
    void importBooks(Array.from(event.dataTransfer.files));
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number;
    switch (event.key) {
      case "ArrowDown":
        nextIndex = (index + 1) % books.length;
        break;
      case "ArrowUp":
        nextIndex = (index + books.length - 1) % books.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = books.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    setSelectedId(books[nextIndex].id);
    tabList.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <h1>EPUB Character Dictionary</h1>
      </header>

      <section className="upload-section" aria-labelledby="upload-title">
        <div
          className={`upload-zone${isDragging && !isBusy ? " is-dragging" : ""}`}
          onDragEnter={(event) => {
            event.preventDefault();
            if (!event.dataTransfer.types.includes("Files")) return;
            dragDepth.current += 1;
            setIsDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => {
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setIsDragging(false);
          }}
          onDrop={handleDrop}
        >
          <div className="upload-icon" aria-hidden="true"><Upload size={24} /></div>
          <div className="upload-copy">
            <h2 id="upload-title">Add EPUBs</h2>
            <p id="upload-hint">Drop one or more .epub files here. They stay in your browser.</p>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept=".epub,application/epub+zip"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void importBooks(files);
            }}
          />
          <button
            type="button"
            className="choose-button"
            disabled={isBusy}
            aria-describedby="upload-hint"
            onClick={() => fileInput.current?.click()}
          >
            Choose files
          </button>
          <button
            type="button"
            className="choose-button test-button"
            disabled={isBusy}
            onClick={() => void loadTestEpub()}
          >
            Use test EPUB
          </button>
        </div>
        {importError && <p role="alert" className="import-error">{importError}</p>}
        <section className="ai-settings-panel" aria-labelledby="ai-settings-title">
          <div>
            <h3 id="ai-settings-title">AI Settings</h3>
            <p>Ollama is required for character extraction. The EPUB and its text stay in your browser; only the review request goes to your local Ollama instance.</p>
          </div>
          <div className="local-ai-settings">
            <label>
              Ollama URL
              <input
                value={ollamaEndpoint}
                onChange={(event) => {
                  setOllamaEndpoint(event.target.value);
                  setAiSettingsReady(false);
                  setAiSettingsMessage("");
                  setAiSettingsError("");
                }}
                disabled={isBusy}
              />
            </label>
            <label>
              Model
              <input
                value={ollamaModel}
                onChange={(event) => {
                  setOllamaModel(event.target.value);
                  setAiSettingsReady(false);
                  setAiSettingsMessage("");
                  setAiSettingsError("");
                }}
                disabled={isBusy}
              />
            </label>
            <button
              type="button"
              className="process-button"
              disabled={isBusy}
              onClick={setAiParameters}
            >
              Set parameters
            </button>
          </div>
          {aiSettingsError && <p className="ai-error" role="alert">{aiSettingsError}</p>}
          {aiSettingsMessage && <p className="ai-settings-success" role="status">{aiSettingsMessage}</p>}
        </section>
      </section>

      <section className="workspace" aria-labelledby="library-title">
        <header className="workspace-header">
          <div className="workspace-title">
            <h2 id="library-title">Library</h2>
            <p aria-live="polite">
              {isImporting && "Reading EPUBs… "}
              {isProcessing && "Extracting and reviewing EPUBs… "}
              {processedCount > 0 ? `${processedCount} processed · ${readyCount} ready` : `${readyCount} of ${books.length} EPUBs ready`}
            </p>
          </div>
          <div className="workspace-actions">
            <button
              type="button"
              className="process-button"
              disabled={isBusy || readyCount === 0 || !aiSettingsReady}
              title={!aiSettingsReady ? "Set the AI parameters first" : undefined}
              onClick={() => void processAll()}
            >
              {isProcessing ? "Processing…" : "Process All"}
              {isProcessing
                ? <LoaderCircle className="spinner" size={17} aria-hidden="true" />
                : <ArrowRight size={17} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="export-button"
              disabled={isBusy || isExporting || exportableCount === 0}
              title={exportableCount === 0 ? "Run the local AI review first" : `Export ${exportableCount} confirmed character${exportableCount === 1 ? "" : "s"}`}
              onClick={() => void exportAsDictionary()}
            >
              {isExporting ? "Exporting…" : "Export as Dictionary"}
              {isExporting ? <LoaderCircle className="spinner" size={17} aria-hidden="true" /> : <Download size={17} aria-hidden="true" />}
            </button>
          </div>
        </header>
        {exportError && <p className="export-error" role="alert">{exportError}</p>}

        <div className="workspace-body">
          <aside className="book-sidebar" aria-label="Books">
            <div className="sidebar-heading">
              <h3>Books</h3>
              <span>{books.length}</span>
            </div>
            {books.length > 0 ? (
              <div ref={tabList} role="tablist" aria-label="Books" aria-orientation="vertical">
                {books.map((book, index) => (
                  <div key={book.id} className={`book-tab-row${book.id === selectedId ? " is-selected" : ""}`} role="presentation">
                    <button
                      id={`book-tab-${book.id}`}
                      type="button"
                      role="tab"
                      aria-selected={book.id === selectedId}
                      aria-controls={`book-panel-${book.id}`}
                      tabIndex={book.id === selectedId ? 0 : -1}
                      className="book-tab"
                      onClick={() => setSelectedId(book.id)}
                      onKeyDown={(event) => handleTabKey(event, index)}
                    >
                      <FileText size={18} aria-hidden="true" />
                      <span className="book-tab-copy">
                        <span className="book-tab-name" title={book.title || book.file.name}>{book.title || book.file.name}</span>
                        <span className={`book-tab-status status-${book.status}`}>{statusLabels[book.status]}</span>
                      </span>
                    </button>
                    <button
                      className="remove-book-button"
                      type="button"
                      aria-label={`Remove ${book.title || book.file.name}`}
                      title="Remove book"
                      disabled={isBusy || book.status === "processing"}
                      onClick={() => removeBook(book.id)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ) : <p className="sidebar-empty">No EPUBs added yet.</p>}
          </aside>

          {books.length === 0 && (
            <div className="book-panel empty-panel">
              <div className="empty-icon"><LibraryBig size={34} strokeWidth={1.5} aria-hidden="true" /></div>
              <h3>Your library is empty</h3>
              <p>Choose EPUB files to see their details here.</p>
            </div>
          )}

          {books.map((book) => (
            <div
              key={book.id}
              id={`book-panel-${book.id}`}
              role="tabpanel"
              aria-labelledby={`book-tab-${book.id}`}
              hidden={book.id !== selectedId}
              tabIndex={book.id === selectedId ? 0 : -1}
              className="book-panel"
            >
              {book.id === selectedId && (
                <>
                  <div className="detail-heading">
                    <div className="detail-icon"><BookOpen size={28} strokeWidth={1.6} aria-hidden="true" /></div>
                    <div>
                      <div className="book-title-row">
                        {editingTitleId === book.id ? (
                          <>
                            <input
                              className="book-title-input"
                              aria-label="Book title"
                              value={book.title}
                              autoFocus
                              onChange={(event) => updateBook(book.id, { title: event.target.value })}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === "Escape") setEditingTitleId(undefined);
                              }}
                            />
                            <button
                              className="title-edit-button"
                              type="button"
                              aria-label="Finish editing title"
                              title="Finish editing title"
                              onClick={() => setEditingTitleId(undefined)}
                            >
                              <Check size={17} aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <>
                            <h3>{book.title}</h3>
                            <button
                              className="title-edit-button"
                              type="button"
                              aria-label="Edit book title"
                              title="Edit book title"
                              onClick={() => setEditingTitleId(book.id)}
                            >
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                      <p>{book.file.name}</p>
                    </div>
                  </div>
                  <dl className="book-metadata">
                    <div><dt>Format</dt><dd>EPUB</dd></div>
                    <div><dt>File size</dt><dd>{formatSize(book.file.size)}</dd></div>
                    <div>
                      <dt>Status</dt>
                      <dd className={`detail-status status-${book.status}`}>
                        {(book.status === "ready" || book.status === "processed") && <Check size={15} aria-hidden="true" />}
                        {(book.status === "reading" || book.status === "processing") && <LoaderCircle className="spinner" size={15} aria-hidden="true" />}
                        {book.status === "error" && <CircleAlert size={15} aria-hidden="true" />}
                        {statusLabels[book.status]}
                      </dd>
                    </div>
                  </dl>
                  {book.error && <p className="analysis-error" role="alert">{book.error}</p>}
                  {book.analysis && (
                    <FuriganaResults
                      analysis={book.analysis}
                    />
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </section>
      <footer className="local-note">EPUB files are processed locally in your browser.</footer>
    </main>
  );
}
