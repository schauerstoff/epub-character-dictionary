import type { CharacterReview, EpubAnalysis, FuriganaMatch } from "./epub";
import {
  characterDetailSystemPrompt,
  characterTriageSystemPrompt,
  honorificResolutionSystemPrompt,
} from "./prompts/character-analysis";
import { findHonorificCandidates, mergeHonorificNames, resolveHonorificCandidate } from "./honorifics";
import type { HonorificCandidate } from "./honorifics";
import { defaultPassageSettings } from "./passage-settings";

type OllamaResponse = {
  message?: { content?: unknown };
};

export type ReviewOptions = {
  bookTitle: string;
  endpoint: string;
  model: string;
};

export type ReviewProgress = {
  stage: "honorifics" | "triage" | "details";
  current: number;
  total: number;
};

const entityTypes = ["person", "place", "organization", "title", "object", "other", "unknown"] as const;
const genderValues = ["male", "female", "unknown"] as const;

function apiUrl(endpoint: string) {
  const base = endpoint.trim().replace(/\/+$/u, "").replace(/\/api$/u, "");
  if (!/^https?:\/\//iu.test(base)) throw new Error("Ollama URL must start with http:// or https://.");
  return `${base}/api/chat`;
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T) {
  return typeof value === "string" && allowed.includes(value as T) ? value as T : fallback;
}

function textValue(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function parseNicknames(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((nickname) => {
    if (typeof nickname === "string") {
      const term = nickname.trim();
      return term ? [{ term, reading: "" }] : [];
    }
    if (!nickname || typeof nickname !== "object") return [];
    const fields = nickname as Record<string, unknown>;
    const term = textValue(fields.term, "");
    return term ? [{ term, reading: textValue(fields.reading, "") }] : [];
  });
}

function parseTriageReview(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Ollama returned an invalid triage object.");
  const fields = value as Record<string, unknown>;
  if (typeof fields.isName !== "boolean") throw new Error("Ollama returned an invalid isName value.");
  return { isName: fields.isName };
}

function parseDetailReview(value: unknown): CharacterReview {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Ollama returned an invalid review object.");
  const fields = value as Record<string, unknown>;
  if (typeof fields.isName !== "boolean") throw new Error("Ollama returned an invalid isName value.");

  return {
    isName: fields.isName,
    characterName: textValue(fields.characterName, ""),
    fullKanji: textValue(fields.fullKanji, ""),
    fullReading: textValue(fields.fullReading, ""),
    fullRomaji: textValue(fields.fullRomaji, ""),
    familyName: textValue(fields.familyName, ""),
    familyReading: textValue(fields.familyReading, ""),
    givenName: textValue(fields.givenName, ""),
    givenReading: textValue(fields.givenReading, ""),
    nicknames: parseNicknames(fields.nicknames),
    entityType: enumValue(fields.entityType, entityTypes, "unknown"),
    gender: enumValue(fields.gender, genderValues, "unknown"),
    role: textValue(fields.role, ""),
    evidence: textValue(fields.evidence, "Not enough evidence."),
  };
}

function entryIndex(value: unknown, expectedCount: number) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entry = (value as Record<string, unknown>).entry;
  if (typeof entry !== "number" || !Number.isInteger(entry)) return undefined;
  if (entry >= 1 && entry <= expectedCount) return entry - 1;
  if (entry >= 0 && entry < expectedCount) return entry;
  return undefined;
}

function extractReviewValues(content: string, expectedCount: number): unknown[] {
  const json = content
    .trim()
    .replace(/^```(?:json)?\s*/iu, "")
    .replace(/\s*```$/u, "");
  const parsed = JSON.parse(json) as unknown;
  const values = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { reviews?: unknown }).reviews)
      ? (parsed as { reviews: unknown[] }).reviews
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { results?: unknown }).results)
        ? (parsed as { results: unknown[] }).results
        : expectedCount === 1 && parsed && typeof parsed === "object"
          ? [parsed]
          : undefined;

  if (!values || values.length < expectedCount) {
    throw new Error(`Ollama returned ${values?.length ?? 0} reviews for ${expectedCount} entries.`);
  }
  const indexed = new Map<number, unknown>();
  for (const value of values) {
    const index = entryIndex(value, expectedCount);
    if (index !== undefined && !indexed.has(index)) indexed.set(index, value);
  }
  if (indexed.size === expectedCount) {
    if (values.length > expectedCount) {
      console.warn("[local-ai] Ollama returned extra reviews; using the first review for each Entry ID", {
        expectedEntries: expectedCount,
        receivedReviews: values.length,
      });
    }
    return Array.from({ length: expectedCount }, (_, index) => indexed.get(index));
  }
  if (values.length === expectedCount) return values;

  console.warn("[local-ai] Ollama returned extra unnumbered reviews; truncating to the batch size", {
    expectedEntries: expectedCount,
    receivedReviews: values.length,
  });
  return values.slice(0, expectedCount);
}

function formatPassage(match: FuriganaMatch, passageIndex: number, before: string, after: string, section: number) {
  return `  ${passageIndex + 1}. [Section ${section}] ${before}【${match.text}】${after}`;
}

function buildHonorificPrompt(bookTitle: string, candidates: HonorificCandidate[]) {
  const entries = candidates.map((candidate, index) => {
    const mention = candidate.firstMention;
    return `Entry ${index + 1} (Entry ID: ${index + 1}): ${candidate.text}
Honorific: ${mention.suffix}
Context [Section ${mention.section}]: ${mention.before}【${candidate.text}】[${mention.suffix}]${mention.after}`;
  }).join("\n\n");
  return `Book: ${bookTitle || "Unknown"}
Return exactly ${candidates.length} objects in a reviews array, one per Entry ID.

${entries}`;
}

function parseHonorificReview(value: unknown) {
  const name = (value as { name?: unknown } | null)?.name;
  if (name !== null && typeof name !== "string") throw new Error("Ollama returned an invalid honorific name.");
  return name;
}

function honorificEvidence(match: FuriganaMatch) {
  if (!match.honorifics?.length) return "";
  const reading = match.kanaReading ? ` Kana reading from spelling: ${match.kanaReading}.` : "";
  return `\nAlso found before name suffixes: ${match.honorifics.join("、")}.${reading}`;
}

function buildTriagePrompt(bookTitle: string, matches: FuriganaMatch[]) {
  const entries = matches.map((match, index) => {
    const first = match.passages[0];
    const context = first
      ? formatPassage(match, 0, first.before, first.after, first.section)
      : "  (No context available.)";
    return `Entry ${index + 1} (Entry ID: ${index + 1}): ${match.text}
Observed Furigana: ${match.furigana.join("、")}${honorificEvidence(match)}
Total occurrences in the book: ${match.count}
First context:
${context}`;
  }).join("\n\n");

  return `Book: ${bookTitle || "Unknown"}
There are ${matches.length} entries. Return exactly ${matches.length} objects in a reviews array, one per Entry ID.

${entries}`;
}

function buildDetailPrompt(bookTitle: string, matches: FuriganaMatch[]) {
  const entries = matches.map((match, index) => {
    const passages = match.passages.map(({ section, before, after }, passageIndex) => (
      formatPassage(match, passageIndex, before, after, section)
    )).join("\n");
    return `Entry ${index + 1} (Entry ID: ${index + 1}): ${match.text}
Observed Furigana: ${match.furigana.join("、")}${honorificEvidence(match)}
Ruby parts as written: ${match.rubyParts.map((part) => `${part.surface}（${part.reading}）`).join(" + ")}
Total occurrences in the book: ${match.count}
First passages:
${passages || "  (No passages available.)"}`;
  }).join("\n\n");

  return `Book: ${bookTitle || "Unknown"}
There are ${matches.length} entries. Return exactly ${matches.length} objects in a reviews array, one per Entry ID.

${entries}`;
}

function canRetryAsIndividualReviews(error: unknown) {
  return error instanceof Error && /returned (?:invalid JSON|\d+ reviews|an invalid)/iu.test(error.message);
}

async function requestBatch<Entry extends { text: string }, T>(
  matches: Entry[],
  options: ReviewOptions,
  stage: ReviewProgress["stage"],
  systemPrompt: string,
  buildPrompt: (bookTitle: string, matches: Entry[]) => string,
  parseReview: (value: unknown) => T,
): Promise<T[]> {
  const trimmedModel = options.model.trim();
  if (!trimmedModel) throw new Error("Enter an Ollama model name first.");

  const url = apiUrl(options.endpoint);
  console.info(`[local-ai] Sending ${stage} request`, {
    model: trimmedModel,
    entries: matches.length,
    surfaces: matches.map((match) => match.text),
  });

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: trimmedModel,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: buildPrompt(options.bookTitle, matches) },
        ],
        format: "json",
        stream: false,
        think: false,
        keep_alive: "10m",
        options: { temperature: 0.2 },
      }),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      console.error("[local-ai] Could not reach Ollama", { stage, url, model: trimmedModel, error });
      throw new Error(`Could not reach Ollama at ${url}. Is Ollama running and configured for browser access?`);
    }
    throw error;
  }

  const body = await response.json().catch(() => undefined) as OllamaResponse | undefined;
  if (!response.ok) {
    const detail = body && typeof body.message?.content === "string" ? body.message.content : `HTTP ${response.status}`;
    throw new Error(`Ollama request failed: ${detail}`);
  }

  const content = body?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("Ollama returned no analysis text.");
  console.info(`[local-ai] Ollama ${stage} response received`, {
    expectedEntries: matches.length,
    responseCharacters: content.length,
    preview: content.slice(0, 1200),
  });

  try {
    return extractReviewValues(content, matches.length).map(parseReview);
  } catch (error) {
    console.error(`[local-ai] Could not parse Ollama ${stage} response`, {
      expectedEntries: matches.length,
      responsePreview: content.slice(0, 2000),
      error,
    });
    throw new Error(error instanceof SyntaxError
      ? "Ollama returned invalid JSON. Try a model with JSON output support."
      : error instanceof Error ? error.message : "Ollama returned an invalid analysis.");
  }
}

async function runWithFallback<Entry extends { text: string }, T>(
  matches: Entry[],
  options: ReviewOptions,
  stage: ReviewProgress["stage"],
  systemPrompt: string,
  buildPrompt: (bookTitle: string, matches: Entry[]) => string,
  parseReview: (value: unknown) => T,
) {
  try {
    return await requestBatch(matches, options, stage, systemPrompt, buildPrompt, parseReview);
  } catch (error) {
    if (!canRetryAsIndividualReviews(error) || matches.length === 1) throw error;
    console.warn(`[local-ai] ${stage} batch response invalid; retrying entries individually`, {
      entries: matches.map((match) => match.text),
      error,
    });
    const results: T[] = [];
    for (const match of matches) {
      results.push(...await requestBatch([match], options, stage, systemPrompt, buildPrompt, parseReview));
    }
    return results;
  }
}

export async function triageWithOllama(matches: FuriganaMatch[], options: ReviewOptions) {
  if (matches.length === 0) return [];
  const prompt = matches.some((match) => match.honorifics?.length && !match.furigana.length)
    ? characterTriageSystemPrompt + "\nSome candidates were found with honorifics instead of Ruby. Missing Furigana does not disqualify a name."
    : characterTriageSystemPrompt;
  return runWithFallback(matches, options, "triage", prompt, buildTriagePrompt, parseTriageReview);
}

export async function reviewWithOllama(matches: FuriganaMatch[], options: ReviewOptions): Promise<CharacterReview[]> {
  if (matches.length === 0) return [];
  const prompt = matches.some((match) => match.honorifics?.length && !match.furigana.length)
    ? characterDetailSystemPrompt + "\nSome names were found with honorifics instead of Ruby. Use the supplied kana spelling where available. Leave unknown readings empty and never infer gender or role solely from an honorific."
    : characterDetailSystemPrompt;
  return runWithFallback(matches, options, "details", prompt, buildDetailPrompt, parseDetailReview);
}

export async function discoverHonorificNames(
  analysis: EpubAnalysis,
  sections: string[],
  options: ReviewOptions,
  onProgress?: (progress: ReviewProgress) => void,
): Promise<EpubAnalysis> {
  const candidates = findHonorificCandidates(sections, analysis.passageSettings?.contextCharacters);
  const known = new Set(analysis.matches.map((match) => match.text));
  const names = candidates.filter((candidate) => known.has(candidate.text));
  const unresolved = candidates.filter((candidate) => !known.has(candidate.text));
  const batchSize = 16;
  const total = Math.ceil(unresolved.length / batchSize);
  const resolvedNames = names.map(({ text, honorifics }) => ({ text, honorifics }));

  for (let index = 0; index < total; index += 1) {
    onProgress?.({ stage: "honorifics", current: index + 1, total });
    const batch = unresolved.slice(index * batchSize, (index + 1) * batchSize);
    const reviews = await runWithFallback(batch, options, "honorifics", honorificResolutionSystemPrompt, buildHonorificPrompt, parseHonorificReview);
    batch.forEach((candidate, candidateIndex) => {
      const name = reviews[candidateIndex];
      if (!name) return;
      const resolved = resolveHonorificCandidate(candidate, name);
      if (resolved) resolvedNames.push(resolved);
    });
  }

  return {
    ...analysis,
    honorificCandidateCount: candidates.length,
    matches: mergeHonorificNames(analysis.matches, resolvedNames, sections, analysis.passageSettings),
  };
}

export async function reviewAnalysisWithOllama(
  analysis: EpubAnalysis,
  options: ReviewOptions,
  callbacks: {
    onAnalysisChange?: (analysis: EpubAnalysis) => void;
    onProgress?: (progress: ReviewProgress) => void;
  } = {},
): Promise<EpubAnalysis> {
  const { onAnalysisChange, onProgress } = callbacks;
  const matches = analysis.matches;
  let nextMatches = matches;
  let discardedCount = analysis.discardedCount ?? 0;
  let confirmedNameCount = 0;

  onAnalysisChange?.({ ...analysis, matches: nextMatches, confirmedNameCount, discardedCount });
  if (matches.length === 0) return { ...analysis, confirmedNameCount, discardedCount };

  const { contextCharacters, maxPassages } = analysis.passageSettings ?? defaultPassageSettings;
  const approximatePassageSize = contextCharacters * 2 + 150;
  const promptCharacterBudget = 24_000;
  const triageBatchSize = Math.max(1, Math.min(64, Math.floor(promptCharacterBudget / approximatePassageSize)));
  const detailBatchSize = Math.max(1, Math.min(4, Math.floor(promptCharacterBudget / (approximatePassageSize * maxPassages))));
  const totalTriageBatches = Math.ceil(matches.length / triageBatchSize);
  console.info("[local-ai] Starting character review", {
    entries: matches.length,
    triageBatchSize,
    detailBatchSize,
  });
  console.info("[local-ai] Stage 1: name triage started", { batches: totalTriageBatches });

  for (let batchIndex = 0; batchIndex < totalTriageBatches; batchIndex += 1) {
    onProgress?.({ stage: "triage", current: batchIndex + 1, total: totalTriageBatches });
    const batch = matches.slice(batchIndex * triageBatchSize, (batchIndex + 1) * triageBatchSize);
    console.info("[local-ai] Starting triage batch", {
      batch: `${batchIndex + 1}/${totalTriageBatches}`,
      entries: batch.map((match) => match.text),
    });
    const reviews = await triageWithOllama(batch, options);
    const rejected = new Set(batch.filter((_, index) => !reviews[index].isName).map((match) => match.text));
    discardedCount += rejected.size;
    nextMatches = nextMatches.filter((match) => !rejected.has(match.text));
    onAnalysisChange?.({ ...analysis, matches: nextMatches, confirmedNameCount, discardedCount });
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

  for (let batchIndex = 0; batchIndex < totalDetailBatches; batchIndex += 1) {
    onProgress?.({ stage: "details", current: batchIndex + 1, total: totalDetailBatches });
    const batch = detailCandidates.slice(batchIndex * detailBatchSize, (batchIndex + 1) * detailBatchSize);
    console.info("[local-ai] Starting detail batch", {
      batch: `${batchIndex + 1}/${totalDetailBatches}`,
      entries: batch.map((match) => match.text),
    });
    const reviews = await reviewWithOllama(batch, options);
    const reviewByText = new Map(batch.map((match, index) => [match.text, reviews[index]]));
    const rejected = new Set(batch.filter((_, index) => !reviews[index].isName).map((match) => match.text));
    discardedCount += rejected.size;
    confirmedNameCount += reviews.filter((review) => review.isName).length;
    nextMatches = nextMatches.flatMap((match) => {
      if (rejected.has(match.text)) return [];
      const review = reviewByText.get(match.text);
      return review ? [{ ...match, ai: review }] : [match];
    });
    onAnalysisChange?.({ ...analysis, matches: nextMatches, confirmedNameCount, discardedCount });
    console.info("[local-ai] Detail batch complete", {
      batch: `${batchIndex + 1}/${totalDetailBatches}`,
      received: reviews.length,
      discardedInBatch: rejected.size,
      confirmedNames: confirmedNameCount,
      entriesRemaining: nextMatches.length,
    });
  }

  const result = { ...analysis, matches: nextMatches, confirmedNameCount, discardedCount };
  onAnalysisChange?.(result);
  console.info("[local-ai] Character review ended", {
    completed: true,
    confirmedNames: confirmedNameCount,
    entriesRemaining: nextMatches.length,
    discarded: discardedCount,
  });
  return result;
}
