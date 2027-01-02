# EPUB Name Dictionary Generator

A browser-based tool for extracting Ruby/Furigana entries from Japanese EPUB files and inspecting their occurrences in context.

## Features

- [x] Multiple EPUB file imports
- [x] Direct Ruby/Furigana extraction from EPUB XHTML
- [x] Adjacent ruby fragments combined into one spelling and reading
- [x] Mandatory local AI refinement through Ollama
- [x] Yomitan-compatible dictionary export

## How it works

**Process All** reads the EPUB files in the browser. It extracts `<ruby>` base text and all `<rb>`/`<rt>` pairs, keeps the original Ruby parts, combines directly adjacent ruby fragments, and groups identical spellings. For every spelling it shows the observed Furigana, total occurrence count, and the first five context passages.

There is no external dictionary or application server. The EPUB and extracted text stay on the user's device; the AI review only contacts the local Ollama URL you configure.

## Export a dictionary

After the local AI review has confirmed character names, click **Export as Dictionary** next to **Process All**. The app combines all analyzed books, removes duplicate term/reading pairs, and downloads a Yomitan-compatible ZIP containing `index.json` and `term_bank_1.json`. The browser export uses the same `Character` fields as the original build scripts in `localfiles` (`fullKanji`, `fullReading`, `fullRomaji`, family/given names, gender, role, nicknames, and source).

## AI settings and processing

Enter the local Ollama URL and model under **AI Settings**, then click **Set parameters**. The default values are `http://localhost:11434` and `qwen3.5:9b`; both can be changed in the UI. **Process All** then runs Furigana extraction followed by the two local-AI stages automatically. The app first sends entries in large, compact batches to Ollama's local `/api/chat` endpoint (see the [Ollama chat API](https://docs.ollama.com/api/chat)) and asks only for an `isName` boolean. It then sends the survivors in smaller batches with all five passages and asks for the Character fields, entity type, gender, non-spoiler role, and evidence. Entries classified as not being character names are removed from the result list.

The editable system prompt is [src/prompts/character-analysis.ts](src/prompts/character-analysis.ts). Adjust it when you want different fields or stricter evidence rules.

## Development

```sh
npm install
npm run dev
```

Create a production build with:

```sh
npm run build
```

The output is written to `dist/` and can be deployed as a static site.

## Tests

- `npm run test:unit` checks Furigana extraction against three generated EPUBs, Ollama batch parsing, and the dictionary ZIP contents.
- `npm run test:integration` checks the React UI, Ollama settings, name review, and error handling.
- `npm run test:e2e` uploads an EPUB in headless Chromium and checks the downloaded dictionary. Install Chromium once with `npx playwright install --only-shell chromium`. Playwright starts Vite automatically.

`npm test` runs the unit and integration suites together. The UI and browser tests simulate Ollama responses, so they can run without an Ollama installation or a model download. [GitHub Actions](.github/workflows/ci.yml) runs all three suites, linting, and the production build on pushes and pull requests.

## License

The source code of this project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
