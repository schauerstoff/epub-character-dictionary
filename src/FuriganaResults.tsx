import { useState } from "react";
import type { EpubAnalysis } from "./epub";
import { defaultPassageSettings } from "./passage-settings";

const pageSize = 30;

export default function FuriganaResults({
  analysis,
  prepared = false,
}: {
  analysis: EpubAnalysis;
  prepared?: boolean;
}) {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const { matches } = analysis;
  const { maxPassages, contextCharacters } = analysis.passageSettings ?? defaultPassageSettings;

  return (
    <section className="book-analysis" aria-label="EPUB analysis">
      <dl className="book-metadata">
        <div><dt>Text characters</dt><dd>{analysis.textCharacterCount.toLocaleString()}</dd></div>
        <div><dt>Found Furigana</dt><dd>{analysis.foundFuriganaCount.toLocaleString()}</dd></div>
        {analysis.honorificCandidateCount !== undefined && (
          <div><dt>Honorific candidates</dt><dd>{analysis.honorificCandidateCount.toLocaleString()}</dd></div>
        )}
        <div><dt>Confirmed names</dt><dd>{analysis.confirmedNameCount.toLocaleString()}</dd></div>
      </dl>
      <p>
        {analysis.honorificCandidateCount === undefined
          ? "These entries come directly from Ruby/Furigana markup in the EPUB."
          : "Candidates come from Furigana markup and names found before honorifics."}
        {maxPassages === 1
          ? ` Each entry shows the first passage with ${contextCharacters} characters of context on either side.`
          : ` Each entry shows up to ${maxPassages} passages with ${contextCharacters} characters of context on either side.`}
      </p>
      {analysis.discardedCount > 0 && (
        <p className="ai-discarded">
          {prepared ? "The prepared review" : "Local AI"} discarded {analysis.discardedCount} entries as non-character names.
        </p>
      )}

      {matches.length === 0 ? (
        <p>{analysis.foundFuriganaCount > 0 || analysis.honorificCandidateCount !== undefined
          ? "The local AI review did not confirm any character names."
          : "No Ruby/Furigana entries were found in this book."}</p>
      ) : (
        <ul className="furigana-matches">
          {matches.slice(0, visibleCount).map((match) => (
            <li key={match.text} className="furigana-match">
              <div className="match-heading">
                <strong lang="ja">{match.text}</strong>
                <span>{match.count.toLocaleString()} {match.count === 1 ? "occurrence" : "occurrences"}</span>
              </div>
              {match.furigana.length > 0 && (
                <p className="match-reading">Furigana <span lang="ja">{match.furigana.join("、")}</span></p>
              )}
              {match.kanaReading && (
                <p className="match-reading">Kana reading <span lang="ja">{match.kanaReading}</span></p>
              )}
              {match.honorifics && (
                <p className="match-reading">Found before <span lang="ja">{match.honorifics.join("、")}</span></p>
              )}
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
                </div>
              )}
              <details className="match-passages">
                <summary>{maxPassages === 1 ? "Show first passage" : `Show up to ${maxPassages} passages`}</summary>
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
