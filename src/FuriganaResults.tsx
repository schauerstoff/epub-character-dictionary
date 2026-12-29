import { useState } from "react";
import type { EpubAnalysis } from "./epub";
import { reviewWithOllama, triageWithOllama } from "./ollama";

const pageSize = 30;
const triageBatchSize = 64;
const detailBatchSize = 4;
const defaultOllamaEndpoint = "http://localhost:11434";
const defaultOllamaModel = "qwen3.5:9b";

function readSetting(key: string, fallback: string) {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeSetting(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Local storage is optional; the input state still works for this session.
  }
}

export default function FuriganaResults({
  analysis,
  bookTitle,
  onAnalysisChange,
}: {
  analysis: EpubAnalysis;
  bookTitle: string;
  onAnalysisChange: (analysis: EpubAnalysis) => void;
}) {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [endpoint, setEndpoint] = useState(() => readSetting("epub-character-dictionary.ollamaEndpoint", defaultOllamaEndpoint));
  const [model, setModel] = useState(() => readSetting("epub-character-dictionary.ollamaModel", defaultOllamaModel));
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState<{ stage: "triage" | "details"; current: number; total: number }>();
  const [aiError, setAiError] = useState("");
  const { matches } = analysis;

  async function analyzeWithLocalAi() {
    if (isAnalyzing || matches.length === 0) return;
    setIsAnalyzing(true);
    setAiError("");
    const totalTriageBatches = Math.ceil(matches.length / triageBatchSize);
    setProgress({ stage: "triage", current: 0, total: totalTriageBatches });
    let nextMatches = matches;
    let discardedCount = analysis.discardedCount ?? 0;
    let confirmedNameCount = 0;
    let completed = false;
    console.info("[local-ai] Starting character review", {
      entries: matches.length,
      triageBatchSize,
      detailBatchSize,
    });

    try {
      onAnalysisChange({ ...analysis, confirmedNameCount });
      console.info("[local-ai] Stage 1: name triage started", { batches: totalTriageBatches });
      for (let batchIndex = 0; batchIndex < totalTriageBatches; batchIndex += 1) {
        setProgress({ stage: "triage", current: batchIndex + 1, total: totalTriageBatches });
        const batch = matches.slice(batchIndex * triageBatchSize, (batchIndex + 1) * triageBatchSize);
        console.info("[local-ai] Starting triage batch", {
          batch: `${batchIndex + 1}/${totalTriageBatches}`,
          entries: batch.map((match) => match.text),
        });
        const reviews = await triageWithOllama(batch, { bookTitle, endpoint, model });
        const rejected = new Set(batch.filter((_, index) => !reviews[index].isName).map((match) => match.text));
        discardedCount += rejected.size;
        nextMatches = nextMatches.filter((match) => !rejected.has(match.text));
        onAnalysisChange({ ...analysis, matches: nextMatches, confirmedNameCount, discardedCount });
        console.info("[local-ai] Triage batch complete", {
          batch: `${batchIndex + 1}/${totalTriageBatches}`,
          received: reviews.length,
          discardedInBatch: rejected.size,
          confirmedNames: confirmedNameCount,
          entriesRemaining: nextMatches.length,
        });
      }

      const detailCandidates = nextMatches;
      const totalDetailBatches = Math.ceil(detailCandidates.length / detailBatchSize);
      console.info("[local-ai] Stage 1 complete", {
        entriesForDetailStage: detailCandidates.length,
        discarded: discardedCount,
      });

      if (totalDetailBatches > 0) {
        console.info("[local-ai] Stage 2: character details started", { batches: totalDetailBatches });
        for (let batchIndex = 0; batchIndex < totalDetailBatches; batchIndex += 1) {
          setProgress({ stage: "details", current: batchIndex + 1, total: totalDetailBatches });
          const batch = detailCandidates.slice(batchIndex * detailBatchSize, (batchIndex + 1) * detailBatchSize);
          const reviews = await reviewWithOllama(batch, { bookTitle, endpoint, model });
          const reviewByText = new Map(batch.map((match, index) => [match.text, reviews[index]]));
          const rejected = new Set(batch.filter((_, index) => !reviews[index].isName).map((match) => match.text));
          discardedCount += rejected.size;
          confirmedNameCount += reviews.filter((review) => review.isName).length;
          nextMatches = nextMatches.flatMap((match) => {
            if (rejected.has(match.text)) return [];
            const review = reviewByText.get(match.text);
            return review ? [{ ...match, ai: review }] : [match];
          });
          onAnalysisChange({ ...analysis, matches: nextMatches, confirmedNameCount, discardedCount });
          console.info("[local-ai] Detail batch complete", {
            batch: `${batchIndex + 1}/${totalDetailBatches}`,
            received: reviews.length,
            discardedInBatch: rejected.size,
            confirmedNames: confirmedNameCount,
            entriesRemaining: nextMatches.length,
          });
        }
      } else {
        console.info("[local-ai] Stage 2 skipped; no entries survived triage");
      }
      completed = true;
    } catch (error) {
      console.error("[local-ai] Character review stopped", {
        entriesRemaining: nextMatches.length,
        discarded: discardedCount,
        error,
      });
      setAiError(error instanceof Error ? error.message : "The local AI analysis failed.");
    } finally {
      console.info("[local-ai] Character review ended", {
        completed,
        confirmedNames: confirmedNameCount,
        entriesRemaining: nextMatches.length,
        discarded: discardedCount,
      });
      setIsAnalyzing(false);
      setProgress(undefined);
    }
  }

  return (
    <section className="book-analysis" aria-label="EPUB analysis">
      <dl className="book-metadata">
        <div><dt>Text characters</dt><dd>{analysis.textCharacterCount.toLocaleString()}</dd></div>
        <div><dt>Found Furigana</dt><dd>{analysis.foundFuriganaCount.toLocaleString()}</dd></div>
        <div><dt>Confirmed names</dt><dd>{analysis.confirmedNameCount.toLocaleString()}</dd></div>
      </dl>
      <p>These entries come directly from Ruby/Furigana markup in the EPUB. Each entry shows up to five passages with 100 characters of context on either side.</p>
      {analysis.discardedCount > 0 && <p className="ai-discarded">Local AI discarded {analysis.discardedCount} entries as non-character names.</p>}

      <section className="local-ai" aria-labelledby="local-ai-title">
        <div>
          <h3 id="local-ai-title">Optional local AI review</h3>
          <p>Send each entry and its passages to Ollama/Qwen running on your computer. The EPUB stays local.</p>
        </div>
        <div className="local-ai-settings">
          <label>
            Ollama URL
            <input
              value={endpoint}
              onChange={(event) => {
                setEndpoint(event.target.value);
                writeSetting("epub-character-dictionary.ollamaEndpoint", event.target.value);
              }}
              disabled={isAnalyzing}
            />
          </label>
          <label>
            Model
            <input
              value={model}
              onChange={(event) => {
                setModel(event.target.value);
                writeSetting("epub-character-dictionary.ollamaModel", event.target.value);
              }}
              disabled={isAnalyzing}
            />
          </label>
          <button
            type="button"
            className="process-button"
            disabled={isAnalyzing || matches.length === 0}
            onClick={() => void analyzeWithLocalAi()}
          >
            {isAnalyzing
              ? `${progress?.stage === "triage" ? "Filtering names" : "Analyzing details"} ${progress?.current ?? 0}/${progress?.total ?? 0}…`
              : matches.some((match) => match.ai) ? "Re-analyze with local AI" : "Analyze with local AI"}
          </button>
        </div>
        {aiError && <p className="ai-error" role="alert">{aiError}</p>}
      </section>

      {matches.length === 0 ? (
        <p>No Ruby/Furigana entries were found in this book.</p>
      ) : (
        <ul className="furigana-matches">
          {matches.slice(0, visibleCount).map((match) => (
            <li key={match.text} className="furigana-match">
              <div className="match-heading">
                <strong lang="ja">{match.text}</strong>
                <span>{match.count.toLocaleString()} {match.count === 1 ? "occurrence" : "occurrences"}</span>
              </div>
              <p className="match-reading">Furigana <span lang="ja">{match.furigana.join("、")}</span></p>
              {match.rubyParts.length > 1 && (
                <p className="match-reading">Ruby parts <span lang="ja">{match.rubyParts.map((part) => `${part.surface}（${part.reading}）`).join(" + ")}</span></p>
              )}
              {match.ai && (
                <div className={`ai-review${match.ai.isName ? " ai-review-name" : " ai-review-not-name"}`}>
                  <strong>{match.ai.isName ? "Likely character name" : "Likely not a character name"}</strong>
                  <span>{match.ai.entityType}</span>
                  {match.ai.characterName && <p>Character: <span lang="ja">{match.ai.characterName}</span></p>}
                  {match.ai.familyName && <p>Family name: <span lang="ja">{match.ai.familyName}</span></p>}
                  {match.ai.givenName && <p>Given name: <span lang="ja">{match.ai.givenName}</span></p>}
                  <p>Gender: {match.ai.gender}</p>
                  <p>Role: {match.ai.role}</p>
                  <p>Evidence: {match.ai.evidence}</p>
                </div>
              )}
              <details className="match-passages">
                <summary>Show first five passages</summary>
                <ul>
                  {match.passages.map(({ section, before, after }, index) => (
                    <li key={index}>
                      <span>Section {section}</span>
                      <q lang="ja">{before}<mark>{match.text}</mark>{after}</q>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
      {matches.length > visibleCount && (
        <button
          className="choose-button more-matches"
          type="button"
          onClick={() => setVisibleCount((current) => current + pageSize)}
        >
          Show more entries ({visibleCount.toLocaleString()} of {matches.length.toLocaleString()})
        </button>
      )}
    </section>
  );
}
