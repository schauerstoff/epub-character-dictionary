import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { firstMeetingEpub } from "../fixtures/epubs";
import { firstMeetingReply } from "../fixtures/ollama";
import type { ChatRequest } from "../fixtures/ollama";

test("shows name extraction first and stacks the settings panels on narrow screens", async ({ page }) => {
  await page.goto("/");
  const extraction = page.getByRole("region", { name: "Name Extraction Settings" });
  const ai = page.getByRole("region", { name: "AI Settings" });
  const context = extraction.getByRole("spinbutton", { name: "Context characters on each side" });
  const passages = extraction.getByRole("spinbutton", { name: "Passages for detail review" });
  const extractionBox = (await extraction.boundingBox())!;
  const aiBox = (await ai.boundingBox())!;
  expect(extractionBox.x).toBeLessThan(aiBox.x);
  expect(extractionBox.y).toBe(aiBox.y);
  const contextBox = (await context.boundingBox())!;
  const passagesBox = (await passages.boundingBox())!;
  expect(contextBox.x).toBeLessThan(passagesBox.x);
  expect(contextBox.y).toBe(passagesBox.y);

  await page.setViewportSize({ width: 440, height: 900 });
  const stackedExtraction = (await extraction.boundingBox())!;
  const stackedAi = (await ai.boundingBox())!;
  expect(stackedExtraction.x).toBe(stackedAi.x);
  expect(stackedExtraction.y).toBeLessThan(stackedAi.y);
  expect((await context.boundingBox())!.y).toBe((await passages.boundingBox())!.y);
});

test("uploads an EPUB, reviews names, and downloads its Yomitan dictionary", async ({ page }) => {
  const requests: ChatRequest[] = [];
  await page.route("http://localhost:11434/api/chat", async (route) => {
    requests.push(route.request().postDataJSON() as ChatRequest);
    await route.fulfill({ json: firstMeetingReply(requests.length === 1 ? "triage" : "details") });
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "EPUB Name Dictionary" })).toBeVisible();
  const process = page.getByRole("button", { name: "Process All" });
  const exportDictionary = page.getByRole("button", { name: "Export as Dictionary" });
  await expect(process).toBeDisabled();
  await expect(exportDictionary).toBeDisabled();

  const fileChooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose files" }).click();
  await (await fileChooser).setFiles({
    name: "First Meeting.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(await firstMeetingEpub()),
  });
  const book = page.getByRole("tab", { name: /First Meeting/u });
  await expect(book.getByText("Ready", { exact: true })).toBeVisible();
  await process.click();
  await expect(book.getByText("Processed", { exact: true })).toBeVisible();

  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText("相沢麻理", { exact: true }).and(panel.locator("strong"))).toBeVisible();
  await expect(panel.getByText("3 occurrences")).toBeVisible();
  await expect(panel.getByText("Local AI discarded 1 entries as non-character names.")).toBeVisible();
  expect(requests.map(({ model }) => model)).toEqual(["qwen3.5:9b", "qwen3.5:9b"]);
  expect(requests[0].messages[1].content).toContain("First context:");
  expect(requests[1].messages[1].content).toContain("First passages:");

  const downloadEvent = page.waitForEvent("download");
  await exportDictionary.click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("epub-name-dictionary.zip");
  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  const index = JSON.parse(await zip.file("index.json")!.async("string"));
  const entries = JSON.parse(await zip.file("term_bank_1.json")!.async("string")) as unknown[][];
  expect(index).toMatchObject({ format: 3 });
  expect(entries.map((entry) => entry.slice(0, 2))).toEqual([
    ["相沢麻理", "あいざわまり"],
    ["相沢", "あいざわ"],
    ["麻理", "まり"],
  ]);
});
