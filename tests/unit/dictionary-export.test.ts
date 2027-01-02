// @vitest-environment node
import JSZip from "jszip";
import { expect, it } from "vitest";
import { buildDictionaryZip, countExportableCharacters } from "../../src/dictionary-export";
import type { EpubAnalysis } from "../../src/epub";
import { firstMeetingReview } from "../fixtures/ollama";

const analysis: EpubAnalysis = {
  sectionCount: 1,
  textCharacterCount: 42,
  foundFuriganaCount: 3,
  confirmedNameCount: 2,
  discardedCount: 0,
  matches: [
    {
      text: "相沢麻理",
      furigana: ["あいざわまり"],
      rubyParts: [],
      count: 2,
      passages: [],
      ai: { ...firstMeetingReview, nicknames: [{ term: "麻理ちゃん", reading: "まりちゃん" }] },
    },
    { text: "麻理", furigana: ["まり"], rubyParts: [], count: 1, passages: [], ai: firstMeetingReview },
    { text: "駅", furigana: ["えき"], rubyParts: [], count: 1, passages: [] },
  ],
};

it("exports a confirmed name and its searchable forms once in a version 3 dictionary", async () => {
  const books = [{ title: "First Meeting", analysis }];
  expect(countExportableCharacters(books)).toBe(1);

  const result = await buildDictionaryZip(books);
  const zip = await JSZip.loadAsync(await result.arrayBuffer());
  const index = JSON.parse(await zip.file("index.json")!.async("string"));
  const terms = JSON.parse(await zip.file("term_bank_1.json")!.async("string")) as unknown[][];

  expect(index).toMatchObject({ title: "EPUB Name Dictionary", format: 3 });
  expect(terms.map((term) => term.slice(0, 2))).toEqual([
    ["相沢麻理", "あいざわまり"],
    ["相沢", "あいざわ"],
    ["麻理", "まり"],
    ["麻理ちゃん", "まりちゃん"],
  ]);
  expect(terms[0][5]).toMatchObject([{ type: "structured-content" }]);
  expect(JSON.stringify(terms[0][5])).toContain("Aizawa Mari");
  expect(JSON.stringify(terms[0][5])).toContain("First Meeting");
  expect(JSON.stringify(terms)).not.toContain(firstMeetingReview.evidence);
});

it("blocks export when there are no confirmed names", async () => {
  const books = [{ title: "First Meeting", analysis: { ...analysis, matches: analysis.matches.slice(-1), confirmedNameCount: 0 } }];
  expect(countExportableCharacters(books)).toBe(0);
  await expect(buildDictionaryZip(books)).rejects.toThrow("No confirmed character names");
});

it("exports a Katakana name with its kana reading even when Ollama leaves the reading empty", async () => {
  const book: EpubAnalysis = {
    ...analysis,
    matches: [{
      text: "リナ", furigana: [], rubyParts: [], kanaReading: "りな", honorifics: ["さん"], count: 1, passages: [],
      ai: {
        ...firstMeetingReview, fullKanji: "リナ", characterName: "リナ", fullReading: "", fullRomaji: "",
        familyName: "", familyReading: "", givenName: "", givenReading: "", nicknames: [], role: "A friend.",
      },
    }],
  };
  const result = await buildDictionaryZip([{ title: "Honorifics", analysis: book }]);
  const zip = await JSZip.loadAsync(await result.arrayBuffer());
  const terms = JSON.parse(await zip.file("term_bank_1.json")!.async("string")) as unknown[][];
  expect(terms.map((term) => term.slice(0, 2))).toEqual([["リナ", "りな"]]);
  expect(JSON.stringify(terms)).toContain("A friend.");
});
