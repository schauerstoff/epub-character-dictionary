import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";

test("the hosted demo reads the bundled story and exports the prepared names without a model", async ({ page }) => {
  const base = "http://127.0.0.1:4174/epub-name-dictionary/";
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(base);

  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "AI Settings" })).toHaveCount(0);
  await expect(page.getByText(/uses a prepared AI review/u)).toBeVisible();
  const epub = page.waitForResponse(`${base}furigana-test-book.epub`);
  await page.getByRole("button", { name: "Try the demo EPUB" }).click();
  expect((await epub).ok()).toBe(true);

  const results = page.getByRole("region", { name: "EPUB analysis" });
  await expect(results.getByText("The prepared review discarded 5 entries as non-character names.")).toBeVisible();
  await expect(results.getByText("岸本悠", { exact: true }).and(results.locator("strong"))).toBeVisible();
  await expect(results.getByText("時計", { exact: true }).and(results.locator("strong"))).toHaveCount(0);

  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export as Dictionary" }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("epub-name-dictionary.zip");
  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  const terms = JSON.parse(await zip.file("term_bank_1.json")!.async("string")) as unknown[][];
  expect(terms.map((entry) => entry.slice(0, 2))).toEqual(expect.arrayContaining([
    ["相沢麻理", "あいざわまり"],
    ["水野京子", "みずのきょうこ"],
    ["藤野健", "ふじのけん"],
    ["岸本悠", "きしもとゆう"],
    ["麻理ちゃん", "まりちゃん"],
  ]));
  expect(terms).toHaveLength(13);
  expect(requests.filter((url) => /^https?:/u.test(url) && !url.startsWith(base))).toEqual([]);
});
