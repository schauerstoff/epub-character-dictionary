# EPUB Name Dictionary Generator

A browser-based tool for extracting Ruby/Furigana entries from Japanese EPUB files and inspecting their occurrences in context.

For everyday use, [run the app locally with Ollama](#run-locally-recommended). The [GitHub Pages demo](https://schauerstoff.github.io/epub-name-dictionary/) is a quick way to explore the interface.

## Features

- [x] Multiple EPUB file imports
- [x] Direct Ruby/Furigana extraction from EPUB XHTML
- [x] Adjacent ruby fragments combined into one spelling and reading
- [x] Mandatory local AI refinement through Ollama
- [x] Yomitan-compatible dictionary export

## How it works

**Process All** reads the EPUB files in the browser. It extracts `<ruby>` base text and all `<rb>`/`<rt>` pairs, keeps the original Ruby parts, combines directly adjacent ruby fragments, and groups identical spellings. For every spelling it shows the observed Furigana, total occurrence count, and up to five context passages by default.

The browser reads the EPUB and sends excerpts to the Ollama server configured under **AI Settings**. With the default URL, that server runs on your device.

## Export a dictionary

After the local AI review has confirmed character names, click **Export as Dictionary** next to **Process All**. The app combines all analyzed books, removes duplicate term/reading pairs, and downloads a Yomitan-compatible ZIP containing `index.json` and `term_bank_1.json`. The browser export uses the same `Character` fields as the original build scripts in `localfiles` (`fullKanji`, `fullReading`, `fullRomaji`, family/given names, gender, role, nicknames, and source).

## Set up Ollama

1. Install Ollama and start the desktop app. For a CLI-only installation, start `ollama serve` in a separate terminal and leave it running. [Ollama downloads](https://ollama.com/download)
2. Download the default model. [Qwen 3.5 9B model page](https://ollama.com/library/qwen3.5:9b)

   ```sh
   ollama pull qwen3.5:9b
   ```

### Run locally (recommended)

With Ollama running, open a terminal in the repository and start the app.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`. Running locally is the recommended setup across browsers. It keeps EPUB excerpts and model processing on your device and avoids granting a public website access to Ollama. **AI Settings** defaults to `http://localhost:11434` and `qwen3.5:9b`. Click **Set parameters** if you change either value, then add an EPUB and click **Process All**.

### GitHub Pages demo

Click **Try Demo EPUB** on [GitHub Pages](https://schauerstoff.github.io/epub-name-dictionary/) or in the local app to explore *The Clock at the Rainy Station*, a short fictional story written for this project. The browser reads the bundled EPUB, applies prepared review results to the Furigana matches, and builds a real Yomitan dictionary with **Export as Dictionary**. The demo runs entirely in the browser and does not require Ollama.

Use the [local setup](#run-locally-recommended) to process your own EPUBs with Ollama. If you previously added the Pages origin with `launchctl setenv OLLAMA_ORIGINS`, you can clear that setting with `launchctl unsetenv OLLAMA_ORIGINS` and restart Ollama.

### AI processing

Use **Name Extraction Settings** to choose 20–500 context characters on each side of a match and 1–10 passages for detailed review. The defaults are 100 characters and five passages. The fast name check always uses the first passage.

Enable **Search names by honorific** to also find names without Furigana, including Katakana names. The browser looks for common suffixes such as `さん`, `ちゃん`, `君`, and `先生`. It sends a window of up to 20 characters before each suffix plus the surrounding context to Ollama to identify the exact name. Existing Furigana entries and additional names are combined by spelling before review. [Japanese name honorifics](https://www.tofugu.com/japanese/name-enders/)

**Process All** sends the candidates in large batches for an `isName` decision. It then sends the surviving entries in smaller batches with the selected passages and asks for the Character fields, entity type, gender, non-spoiler role, and evidence. The result list keeps entries classified as character names.

The editable system prompt is [src/prompts/character-analysis.ts](src/prompts/character-analysis.ts). Adjust it when you want different fields or stricter evidence rules.

## Development

Follow the [local setup](#run-locally-recommended) to start the development server. Create a production build with:

```sh
npm run build
```

The output is written to `dist/` and can be deployed as a static site.

Preview the hosted demo locally with `VITE_HOSTED_DEMO=true npm run dev`. Regenerate the bundled story after editing [the EPUB script](scripts/create_test_epub.mjs) with `node scripts/create_test_epub.mjs`.

## Tests

- `npm run test:unit` checks Furigana extraction against three generated EPUBs, Ollama batch parsing, and the dictionary ZIP contents.
- `npm run test:integration` checks the React UI, Ollama settings, name review, and error handling.
- `npm run test:e2e` checks the local upload flow and the hosted demo in headless Chromium, including both dictionary downloads. Install Chromium once with `npx playwright install --only-shell chromium`. Playwright starts Vite automatically.

`npm test` runs the unit and integration suites together. The UI and browser tests simulate Ollama responses, so they can run without an Ollama installation or a model download. [GitHub Actions](.github/workflows/ci.yml) runs all three suites, linting, and the production build on pushes and pull requests.

## License

The source code of this project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
