import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import App from "../../src/App";
import { firstMeetingEpub } from "../fixtures/epubs";
import { firstMeetingReply } from "../fixtures/ollama";
import type { ChatRequest } from "../fixtures/ollama";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function renderWithBook() {
  const user = userEvent.setup();
  const { container } = render(<App />);
  const process = screen.getByRole("button", { name: "Process All" });
  expect(process).toBeDisabled();
  const file = new File([await firstMeetingEpub()], "First Meeting.epub", { type: "application/epub+zip" });
  await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file);
  const book = await screen.findByRole("tab", { name: /First Meeting/u });
  await waitFor(() => expect(process).toBeEnabled());
  return { user, book, process };
}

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
