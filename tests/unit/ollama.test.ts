// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import type { FuriganaMatch } from "../../src/epub";
import { triageWithOllama } from "../../src/ollama";

const options = {
  bookTitle: "First Meeting",
  endpoint: "http://localhost:11434",
  model: "test-model",
};

const matches: FuriganaMatch[] = [
  { text: "相沢麻理", furigana: ["あいざわまり"], rubyParts: [], count: 3, passages: [] },
  { text: "駅", furigana: ["えき"], rubyParts: [], count: 1, passages: [] },
];

const response = (reviews: { entry: number; isName: boolean }[]) =>
  Response.json({ message: { content: JSON.stringify({ reviews }) } });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("uses entry IDs to match reviews when Ollama returns extra results", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(response([
    { entry: 2, isName: false },
    { entry: 1, isName: true },
    { entry: 2, isName: true },
  ]));
  vi.stubGlobal("fetch", fetchMock);

  await expect(triageWithOllama(matches, options)).resolves.toEqual([{ isName: true }, { isName: false }]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("retries entries individually when a batch reply has no reviews", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const fetchMock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(response([]))
    .mockResolvedValueOnce(response([{ entry: 1, isName: true }]))
    .mockResolvedValueOnce(response([{ entry: 1, isName: false }]));
  vi.stubGlobal("fetch", fetchMock);

  await expect(triageWithOllama(matches, options)).resolves.toEqual([{ isName: true }, { isName: false }]);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
