import { expect, it } from "vitest";
import { extractEpub } from "../../src/epub";
import { findHonorificCandidates, mergeHonorificNames, resolveHonorificCandidate } from "../../src/honorifics";
import { honorificsEpub } from "../fixtures/epubs";

function fixture(file: ArrayBuffer) {
  return new File([file], "Honorifics.epub", { type: "application/epub+zip" });
}

it("finds names before common suffixes without confusing a Katakana word containing サン", async () => {
  const { sections } = await extractEpub(fixture(await honorificsEpub()));
  const candidates = findHonorificCandidates(sections);
  expect(candidates.map(({ text }) => text)).toEqual(["リナ", "担当の田中", "相沢", "たく"]);
  expect(candidates[0]).toMatchObject({
    firstMention: { section: 1, suffix: "さん", before: "「", after: expect.stringContaining("、こちらへ") },
    honorifics: ["さん", "サン"],
  });
  expect(candidates[1].firstMention.suffix).toBe("先生");
});

it("accepts an exact name at the end of the window and rejects invented or chopped Katakana names", async () => {
  const { sections } = await extractEpub(fixture(await honorificsEpub()));
  const [rina, teacher] = findHonorificCandidates(sections);
  expect(resolveHonorificCandidate(teacher, "田中")).toEqual({ text: "田中", honorifics: ["先生"] });
  expect(resolveHonorificCandidate(teacher, "山田")).toBeUndefined();
  expect(resolveHonorificCandidate(teacher, "田中先生")).toBeUndefined();
  expect(resolveHonorificCandidate(rina, "ナ")).toBeUndefined();
});

it("merges known names and counts standalone Katakana mentions with the configured passages", async () => {
  const settings = { contextCharacters: 20, maxPassages: 1 };
  const { analysis, sections } = await extractEpub(fixture(await honorificsEpub()), settings);
  const names = [
    { text: "リナ", honorifics: ["さん"] },
    { text: "リナ", honorifics: ["サン"] },
    { text: "相沢", honorifics: ["さん"] },
  ];
  const matches = mergeHonorificNames(analysis.matches, names, sections, settings);
  expect(matches).toHaveLength(2);
  const rina = matches.find((match) => match.text === "リナ")!;
  expect(rina).toMatchObject({ count: 4, kanaReading: "りな", furigana: [], honorifics: ["さん", "サン"] });
  expect(rina.passages).toHaveLength(1);
  expect(rina.passages[0]).toEqual({ section: 1, before: "「", after: "さん、こちらへ」と声がした。リナは笑った" });
  expect(matches.find((match) => match.text === "相沢")).toMatchObject({ furigana: ["あいざわ"], honorifics: ["さん"] });
});

it("uses the requested context width for honorific detection", () => {
  const candidates = findHonorificCandidates([`${"前".repeat(110)}「リナさん${"後".repeat(110)}`], 20);
  expect(candidates[0].firstMention).toMatchObject({
    before: `${"前".repeat(19)}「`,
    after: "後".repeat(20),
  });
});
