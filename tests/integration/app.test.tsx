import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFile } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import App from "../../src/App";
import { firstMeetingEpub, honorificsEpub } from "../fixtures/epubs";
import { firstMeetingReply } from "../fixtures/ollama";
import type { ChatRequest } from "../fixtures/ollama";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function renderWithBook(buildEpub = firstMeetingEpub) {
  const user = userEvent.setup();
  const { container } = render(<App />);
  const process = screen.getByRole("button", { name: "Process All" });
  expect(process).toBeDisabled();
  const file = new File([await buildEpub()], "First Meeting.epub", { type: "application/epub+zip" });
  await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file);
  const book = await screen.findByRole("tab", { name: /First Meeting/u });
  await waitFor(() => expect(process).toBeEnabled());
  return { user, book, process };
}

it("shows prepared demo results and enables export with an unusable Ollama URL", async () => {
  const epub = await readFile("public/furigana-test-book.epub");
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(Uint8Array.from(epub)));
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("epub-character-dictionary.ollamaEndpoint", "invalid");
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("checkbox", { name: "Search names by honorific" }));
  await user.click(screen.getByRole("button", { name: "Try Demo EPUB" }));
  expect(await screen.findByText("The prepared review discarded 5 entries as non-character names.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Export as Dictionary" })).toBeEnabled();
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/furigana-test-book.epub");
});

it("resolves honorific names and uses one configured passage for checking and refinement", async () => {
  const { user, book, process } = await renderWithBook(honorificsEpub);
  const checkbox = screen.getByRole("checkbox", { name: "Search names by honorific" });
  expect(checkbox).not.toBeChecked();
  await user.click(checkbox);
  fireEvent.change(screen.getByRole("spinbutton", { name: "Context characters on each side" }), { target: { value: "20" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Passages for detail review" }), { target: { value: "1" } });
  const reply = (reviews: unknown[]) => Response.json({ message: { content: JSON.stringify({ reviews }) } });
  const fetchMock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(reply([{ entry: 1, name: "リナ" }, { entry: 2, name: null }, { entry: 3, name: null }]))
    .mockResolvedValueOnce(reply([{ entry: 1, isName: true }, { entry: 2, isName: false }]))
    .mockResolvedValueOnce(reply([{ entry: 1, isName: true, characterName: "リナ", role: "A friend." }]));
  vi.stubGlobal("fetch", fetchMock);

  await user.click(process);
  await within(book).findByText("Processed");
  expect(screen.getByText("Role: A friend.")).toBeVisible();
  expect(screen.getByText("りな", { exact: true })).toBeVisible();
  const prompts = fetchMock.mock.calls.map(([, request]) => (JSON.parse(String(request?.body)) as ChatRequest).messages[1].content);
  expect(prompts).toHaveLength(3);
  expect(prompts[0]).toContain("【リナ】[さん]");
  expect(prompts[1]).toContain("First context:");
  expect(prompts[2]).toContain("First passages:");
  expect(prompts[2]).not.toContain("  2. [Section");
});

it("resets and saves the name extraction defaults", async () => {
  const user = userEvent.setup();
  render(<App />);
  const settings = () => within(screen.getByRole("region", { name: "Name Extraction Settings" }));
  const fields = () => ({
    honorifics: settings().getByRole("checkbox", { name: "Search names by honorific" }),
    context: settings().getByRole("spinbutton", { name: "Context characters on each side" }),
    passages: settings().getByRole("spinbutton", { name: "Passages for detail review" }),
  });
  const { honorifics, context, passages } = fields();

  await user.click(honorifics);
  fireEvent.change(context, { target: { value: "150" } });
  fireEvent.change(passages, { target: { value: "8" } });
  await user.click(settings().getByRole("button", { name: "Reset to default" }));

  const expectDefaults = () => {
    const reset = fields();
    expect(reset.honorifics).not.toBeChecked();
    expect(reset.context).toHaveValue(100);
    expect(reset.passages).toHaveValue(5);
  };
  expectDefaults();
  cleanup();
  render(<App />);
  expectDefaults();
});

it("validates changed Ollama settings and restores confirmed values on reload", async () => {
  const { user, process } = await renderWithBook();
  const url = screen.getByRole("textbox", { name: "Ollama URL" });
  const model = screen.getByRole("textbox", { name: "Model" });
  const save = screen.getByRole("button", { name: "Set parameters" });

  expect(url).toHaveValue("http://localhost:11434");
  await user.clear(url);
  await user.type(url, "invalid");
  expect(process).toBeDisabled();
  await user.click(save);
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid Ollama URL");

  await user.clear(url);
  await user.type(url, "http://localhost:11435");
  await user.clear(model);
  await user.type(model, "test-model");
  expect(process).toBeDisabled();
  await user.click(save);
  expect(process).toBeEnabled();

  cleanup();
  render(<App />);
  expect(screen.getByRole("textbox", { name: "Ollama URL" })).toHaveValue("http://localhost:11435");
  expect(screen.getByRole("textbox", { name: "Model" })).toHaveValue("test-model");
});

it("runs both AI stages before showing confirmed names and enabling export", async () => {
  const { user, book, process } = await renderWithBook();
  const fetchMock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(firstMeetingReply("triage")))
    .mockResolvedValueOnce(Response.json(firstMeetingReply("details")));
  vi.stubGlobal("fetch", fetchMock);
  const exportButton = screen.getByRole("button", { name: "Export as Dictionary" });

  expect(exportButton).toBeDisabled();
  await user.click(process);
  await within(book).findByText("Processed");

  const panel = within(screen.getByRole("tabpanel"));
  expect(panel.getByText("相沢麻理", { selector: "strong" })).toBeVisible();
  expect(panel.queryByText("駅", { selector: "strong" })).not.toBeInTheDocument();
  expect(exportButton).toBeEnabled();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const [triage, details] = fetchMock.mock.calls.map(([url, request]) => {
    expect(url).toBe("http://localhost:11434/api/chat");
    return JSON.parse(String(request?.body)) as ChatRequest;
  });
  expect(triage.messages[1].content).toContain("Entry 2 (Entry ID: 2): 駅");
  expect(details.messages[1].content).toContain("First passages:");
  expect(details.messages[1].content).not.toContain("Entry 2");
});

it("shows an Ollama error and does not enable export for a failed book", async () => {
  const { user, process } = await renderWithBook();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Connection refused")));

  await user.click(process);

  expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach Ollama");
  expect(screen.getByRole("button", { name: "Export as Dictionary" })).toBeDisabled();
});

it("updates the library after renaming and removing a book with confirmation", async () => {
  const { user, book } = await renderWithBook();
  await user.click(screen.getByRole("button", { name: "Edit book title" }));
  const title = screen.getByRole("textbox", { name: "Book title" });
  await user.clear(title);
  await user.type(title, "New title");
  await user.keyboard("{Enter}");
  expect(book).toHaveAccessibleName(/New title/u);

  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  const remove = screen.getByRole("button", { name: "Remove New title" });
  await user.click(remove);
  expect(book).toBeInTheDocument();
  await user.click(remove);
  expect(confirm).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());
});
