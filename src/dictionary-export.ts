import JSZip from "jszip";
import type { Character } from "./types/character";
import type { EpubAnalysis, FuriganaMatch } from "./epub";

type ExportBook = {
  title: string;
  analysis: EpubAnalysis;
};

type StructuredContentStyle = {
  fontWeight?: "bold";
};

type StructuredContentNode = string | {
  tag: "span" | "div";
  content: string | StructuredContentNode[];
  style?: StructuredContentStyle;
};

type DetailedDefinition = {
  type: "structured-content";
  content: StructuredContentNode[];
};

type TermInformation = [
  term: string,
  reading: string,
  definitionTags: string,
  deinflectors: string,
  popularity: number,
  definitions: DetailedDefinition[],
  sequenceNumber: number,
  termTags: string,
];

type DictionaryIndex = {
  title: string;
  revision: string;
  format: 3;
  author: string;
  description: string;
  attribution: string;
};

function normalize(value: string) {
  return value.normalize("NFKC").trim();
}

function characterFromMatch(match: FuriganaMatch, source: string): Character | undefined {
  const review = match.ai;
  if (!review?.isName) return undefined;

  const fullKanji = normalize(review.fullKanji || review.characterName || match.text);
  if (!fullKanji) return undefined;
  const familyName = normalize(review.familyName);
  const familyReading = normalize(review.familyReading);
  const givenName = normalize(review.givenName);
  const givenReading = normalize(review.givenReading);
  const splitReading = familyReading || givenReading ? `${familyReading}${givenReading}` : "";
  const observedName = normalize(match.text);
  const observedKana = fullKanji === observedName ? match.kanaReading : undefined;
  const fullReading = normalize(observedKana || review.fullReading || splitReading || match.furigana[0] || "");
  const hasSplit = Boolean(familyName || givenName);
  const nicknames = review.nicknames.map((nickname) => ({
    term: normalize(nickname.term),
    reading: normalize(nickname.reading),
  })).filter((nickname) => nickname.term);
  if (match.kanaReading && fullKanji !== observedName && !nicknames.some(({ term }) => term === observedName)) {
    nicknames.push({ term: observedName, reading: match.kanaReading });
  }

  return {
    fullKanji,
    fullReading,
    fullRomaji: normalize(review.fullRomaji),
    lastKanji: familyName,
    lastReading: familyReading,
    firstKanji: givenName || (!hasSplit ? fullKanji : ""),
    firstReading: givenReading || (!hasSplit ? fullReading : ""),
    gender: review.gender,
    description: normalize(review.role),
    nicknames,
    source,
  };
}

function mergeCharacters(books: ExportBook[]) {
  const characters = new Map<string, Character>();

  for (const book of books) {
    for (const match of book.analysis.matches) {
      const character = characterFromMatch(match, book.title);
      if (!character) continue;
      const key = `${character.fullKanji}\u0000${character.fullReading}`;
      const existing = characters.get(key);
      if (!existing) {
        characters.set(key, character);
        continue;
      }

      const nicknames = [...(existing.nicknames ?? []), ...(character.nicknames ?? [])]
        .filter((nickname, index, all) => all.findIndex((item) => item.term === nickname.term && item.reading === nickname.reading) === index);
      const sources = [...new Set(`${existing.source}; ${character.source}`.split(/;\s*/u).filter(Boolean))];
      characters.set(key, {
        ...existing,
        description: existing.description || character.description,
        gender: existing.gender === "unknown" ? character.gender : existing.gender,
        nicknames,
        source: sources.join("; "),
      });
    }
  }

  return [...characters.values()];
}

function generateDetailedDefinition(character: Character): DetailedDefinition {
  const name = character.fullRomaji
    ? `${character.fullKanji} (${character.fullRomaji})`
    : character.fullKanji;
  const content: StructuredContentNode[] = [
    { tag: "div", content: name },
    {
      tag: "div",
      content: [
        { tag: "span", content: "Gender: ", style: { fontWeight: "bold" } },
        character.gender,
      ],
    },
  ];

  if (character.description) {
    content.push({
      tag: "div",
      content: [
        { tag: "span", content: "Role: ", style: { fontWeight: "bold" } },
        character.description,
      ],
    });
  }
  content.push({
    tag: "div",
    content: [
      { tag: "span", content: "Source: ", style: { fontWeight: "bold" } },
      character.source,
    ],
  });

  return { type: "structured-content", content };
}

function addTerm(
  terms: TermInformation[],
  seen: Set<string>,
  term: string,
  reading: string,
  definition: DetailedDefinition,
) {
  const normalizedTerm = normalize(term);
  const normalizedReading = normalize(reading);
  if (!normalizedTerm) return;
  const key = `${normalizedTerm}\u0000${normalizedReading}`;
  if (seen.has(key)) return;
  seen.add(key);
  terms.push([normalizedTerm, normalizedReading, "", "", 0, [definition], 0, ""]);
}

function addCharacterEntries(terms: TermInformation[], seen: Set<string>, character: Character) {
  const definition = generateDetailedDefinition(character);
  addTerm(terms, seen, character.fullKanji, character.fullReading, definition);
  addTerm(terms, seen, character.lastKanji, character.lastReading, definition);
  addTerm(terms, seen, character.firstKanji, character.firstReading, definition);
  for (const nickname of character.nicknames ?? []) {
    addTerm(terms, seen, nickname.term, nickname.reading || nickname.term, definition);
  }
}

export function countExportableCharacters(books: ExportBook[]) {
  return mergeCharacters(books).length;
}

export async function buildDictionaryZip(books: ExportBook[]) {
  const characters = mergeCharacters(books);
  if (characters.length === 0) {
    throw new Error("No confirmed character names are available. Run the local AI review first.");
  }

  const terms: TermInformation[] = [];
  const seen = new Set<string>();
  for (const character of characters) addCharacterEntries(terms, seen, character);

  const index: DictionaryIndex = {
    title: "EPUB Name Dictionary",
    revision: new Date().toISOString(),
    format: 3,
    author: "EPUB Name Dictionary",
    description: "Character names extracted from EPUB books.",
    attribution: "Generated locally by EPUB Name Dictionary.",
  };

  const zip = new JSZip();
  zip.file("index.json", JSON.stringify(index));
  zip.file("term_bank_1.json", JSON.stringify(terms));
  return zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

export async function downloadDictionary(books: ExportBook[]) {
  const blob = await buildDictionaryZip(books);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "epub-name-dictionary.zip";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
