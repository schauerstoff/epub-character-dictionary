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

The browser reads the EPUB and sends excerpts to the Ollama server configured under **AI Settings**. With the default URL, that server runs on your device.

## Export a dictionary

After the local AI review has confirmed character names, click **Export as Dictionary** next to **Process All**. The app combines all analyzed books, removes duplicate term/reading pairs, and downloads a Yomitan-compatible ZIP containing `index.json` and `term_bank_1.json`. The browser export uses the same `Character` fields as the original build scripts in `localfiles` (`fullKanji`, `fullReading`, `fullRomaji`, family/given names, gender, role, nicknames, and source).

## Set up Ollama

1. Install Ollama and start the desktop app. For a CLI-only installation, start `ollama serve` in a separate terminal and leave it running. [Ollama downloads](https://ollama.com/download)
2. Download the default model. [Qwen 3.5 9B model page](https://ollama.com/library/qwen3.5:9b)

   ```sh
   ollama pull qwen3.5:9b
   ```

3. Open EPUB Name Dictionary. **AI Settings** already defaults to `http://localhost:11434` and `qwen3.5:9b`. Click **Set parameters** if you change either value. For the hosted version, complete the next section before clicking **Process All**.

### Use Ollama from GitHub Pages

The [hosted app](https://schauerstoff.github.io/epub-name-dictionary/) connects to Ollama on the computer running the browser. Set `OLLAMA_ORIGINS` to `https://schauerstoff.github.io` so Ollama accepts requests from that origin. The origin is the scheme and hostname of the site. [Ollama origin configuration](https://docs.ollama.com/faq#how-can-i-allow-additional-web-origins-to-access-ollama)

On macOS, run this command and then quit and reopen the Ollama app. [Ollama server configuration](https://docs.ollama.com/faq#how-do-i-configure-ollama-server)

```sh
launchctl setenv OLLAMA_ORIGINS "https://schauerstoff.github.io"
```

If you start the server directly from a macOS or Linux terminal, launch it with the origin set.

```sh
OLLAMA_ORIGINS="https://schauerstoff.github.io" ollama serve
```

For a Linux service or the Windows desktop app, set `OLLAMA_ORIGINS` using the platform-specific instructions and restart Ollama. [Ollama server configuration](https://docs.ollama.com/faq#how-do-i-configure-ollama-server)

Leave the Ollama URL in **AI Settings** at `http://localhost:11434`. If Chrome prompts for local network access when you click **Process All**, allow it for the hosted app. [Chrome local network access](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)

### AI processing

**Process All** runs Furigana extraction followed by two Ollama stages. The app first sends entries in large batches to `/api/chat` for an `isName` decision. It then sends the surviving entries in smaller batches with up to five passages and asks for the Character fields, entity type, gender, non-spoiler role, and evidence. The result list keeps entries classified as character names. [Ollama chat API](https://docs.ollama.com/api/chat)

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
