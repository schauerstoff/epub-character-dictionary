import { describe, expect, it } from "vitest";
import { analyzeEpub, extractEpub } from "../../src/epub";
import { firstMeetingEpub, multipleReadingsEpub, readingOrderEpub } from "../fixtures/epubs";

const epubFile = (buffer: ArrayBuffer) => new File([buffer], "fixture.epub", { type: "application/epub+zip" });

describe("EPUB extraction", () => {
  it("uses the selected passage count and character width for Furigana candidates", async () => {
    const { analysis } = await extractEpub(epubFile(await multipleReadingsEpub()), {
      contextCharacters: 25,
      maxPassages: 2,
    });

    expect(analysis.matches[0].count).toBe(6);
    expect(analysis.matches[0].passages).toHaveLength(2);
    expect(analysis.matches[0].passages[0]).toEqual({ section: 1, before: "前".repeat(25), after: "後".repeat(25) });
  });
  it("merges adjacent ruby, preserves ruby parts, and counts unannotated mentions", async () => {
    const analysis = await analyzeEpub(epubFile(await firstMeetingEpub()));

    expect(analysis).toMatchObject({ sectionCount: 2, foundFuriganaCount: 2, confirmedNameCount: 0 });
    expect(analysis.matches.map(({ text }) => text)).toEqual(["相沢麻理", "駅"]);
    expect(analysis.matches[0]).toMatchObject({
      furigana: ["あいざわまり"],
      count: 3,
      rubyParts: [
        { surface: "相", reading: "あい" },
        { surface: "沢", reading: "ざわ" },
        { surface: "麻理", reading: "まり" },
        { surface: "相沢", reading: "あいざわ" },
      ],
    });
    expect(analysis.matches[0].passages.map(({ section }) => section)).toEqual([1, 2, 2]);
    expect(analysis.matches[0].passages[0].after).toBe("は駅に着いた。");
  });

  it("keeps multiple readings and limits the passages and surrounding text", async () => {
    const { matches } = await analyzeEpub(epubFile(await multipleReadingsEpub()));

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ text: "明", count: 6, furigana: ["あきら", "めい"] });
    expect(matches[0].passages).toHaveLength(5);
    expect(matches[0].passages[0]).toEqual({ section: 1, before: "前".repeat(100), after: "後".repeat(100) });
    expect(matches[0].passages[4].after).toMatch(/^は笑った。/u);
  });

  it("skips navigation and non-linear chapters and requires kana readings", async () => {
    const analysis = await analyzeEpub(epubFile(await readingOrderEpub()));

    expect(analysis).toMatchObject({ sectionCount: 1, foundFuriganaCount: 2 });
    expect(analysis.matches).toEqual(expect.arrayContaining([
      expect.objectContaining({ text: "レイ", furigana: ["レイ"] }),
      expect.objectContaining({ text: "京子", furigana: ["きょうこ"] }),
    ]));
    expect(analysis.matches).toHaveLength(2);
  });

  it("rejects a file that is not an EPUB archive", async () => {
    await expect(analyzeEpub(new File(["invalid"], "broken.epub")))
      .rejects.toThrow("This file could not be opened as an EPUB archive.");
  });
});
