import JSZip from "jszip";
import { defaultPassageSettings, passageContext } from "./passage-settings";
import type { PassageSettings } from "./passage-settings";

export type FuriganaOccurrence = {
  surface: string;
  reading: string;
  rubyParts: FuriganaPart[];
};

export type FuriganaPart = {
  surface: string;
  reading: string;
};

export type CharacterReview = {
  isName: boolean;
  characterName: string;
  fullKanji: string;
  fullReading: string;
  fullRomaji: string;
  familyName: string;
  familyReading: string;
  givenName: string;
  givenReading: string;
  nicknames: Array<{ term: string; reading: string }>;
  entityType: "person" | "place" | "organization" | "title" | "object" | "other" | "unknown";
  gender: "male" | "female" | "unknown";
  role: string;
  evidence: string;
};

export type FuriganaMatch = {
  text: string;
  furigana: string[];
  rubyParts: FuriganaPart[];
  count: number;
  passages: { section: number; before: string; after: string }[];
  honorifics?: string[];
  kanaReading?: string;
  ai?: CharacterReview;
};

export type EpubAnalysis = {
  sectionCount: number;
  textCharacterCount: number;
  foundFuriganaCount: number;
  honorificCandidateCount?: number;
  confirmedNameCount: number;
  matches: FuriganaMatch[];
  discardedCount: number;
  passageSettings?: PassageSettings;
};

const archiveRoot = new URL("https://epub.invalid/");

function archivePath(href: string, relativeTo = "") {
  const url = new URL(href, new URL(relativeTo, archiveRoot));
  if (url.origin !== archiveRoot.origin) {
    throw new Error("The book references a section outside the EPUB.");
  }
  return decodeURIComponent(url.pathname.slice(1));
}

function parseXml(source: string, description: string) {
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.getElementsByTagNameNS("*", "parsererror").length > 0) {
    throw new Error(`Could not read ${description}.`);
  }
  return doc;
}

function rubyPartElements(ruby: Element, tagName: "rb" | "rt") {
  return Array.from(ruby.getElementsByTagNameNS("*", tagName));
}

function extractRubyParts(ruby: Element) {
  const rbElements = rubyPartElements(ruby, "rb");
  const rtElements = rubyPartElements(ruby, "rt");
  const surface = rbElements.length > 0
    ? rbElements.map((element) => element.textContent ?? "").join("")
    : Array.from(ruby.childNodes)
      .filter((child) => !(child instanceof Element && ["rt", "rp"].includes(child.localName.toLowerCase())))
      .map((child) => child.textContent ?? "")
      .join("");
  const reading = rtElements.map((element) => element.textContent ?? "").join("");
  const rubyParts = rbElements.length === rtElements.length && rbElements.length > 1
    ? rbElements.map((element, index) => ({
      surface: (element.textContent ?? "").normalize("NFC"),
      reading: (rtElements[index].textContent ?? "").normalize("NFC").replace(/\s+/gu, ""),
    }))
    : [{
      surface: surface.normalize("NFC"),
      reading: reading.normalize("NFC").replace(/\s+/gu, ""),
    }];
  return {
    surface: surface.normalize("NFC"),
    reading: reading.normalize("NFC").replace(/\s+/gu, ""),
    rubyParts,
  };
}

function extractText(source: string): { text: string; furigana: FuriganaOccurrence[] } {
  const xhtml = new DOMParser().parseFromString(source, "application/xhtml+xml");
  let content: ParentNode & Node;
  const body = xhtml.getElementsByTagNameNS("*", "body")[0];

  if (body && xhtml.getElementsByTagNameNS("*", "parsererror").length === 0) {
    content = body;
  } else {
    if (!/<(?:html|body)(?:\s|>)/i.test(source)) {
      throw new Error("A reading section could not be opened as HTML.");
    }
    // Template content stays inert and never gets inserted into the live page.
    const template = document.createElement("template");
    template.innerHTML = source;
    content = template.content;
  }

  for (const element of content.querySelectorAll("title, script, style, template, noscript, nav, [hidden]")) {
    element.remove();
  }

  const furigana: FuriganaOccurrence[] = [];
  const blockTags = new Set(["br", "p", "div", "section", "article", "li", "td", "h1", "h2", "h3", "h4", "h5", "h6"]);
  let text = "";
  let lastRuby: FuriganaOccurrence | undefined;

  function appendPlainText(value: string) {
    text += value;
    if (value) lastRuby = undefined;
  }

  function visit(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      appendPlainText(node.textContent?.normalize("NFC") ?? "");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    if (!(node instanceof Element)) {
      for (const child of node.childNodes) visit(child);
      return;
    }
    const tag = node.localName.toLowerCase();
    if (["rt", "rp", "script", "style", "template", "noscript", "nav"].includes(tag)) return;

    if (tag === "ruby") {
      const { surface, reading, rubyParts } = extractRubyParts(node);
      text += surface;
      if (surface && /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(reading)) {
        if (lastRuby) {
          lastRuby.surface += surface;
          lastRuby.reading += reading;
          lastRuby.rubyParts.push(...rubyParts);
        } else {
          lastRuby = { surface, reading, rubyParts: [...rubyParts] };
          furigana.push(lastRuby);
        }
      } else {
        lastRuby = undefined;
      }
      return;
    }

    if (blockTags.has(tag)) appendPlainText(" ");
    for (const child of node.childNodes) visit(child);
    if (blockTags.has(tag)) appendPlainText(" ");
  }

  visit(content);
  return { text: text.replace(/\s+/gu, " ").trim(), furigana };
}

export function addPassages(
  match: FuriganaMatch,
  sections: string[],
  settings: PassageSettings,
  acceptOccurrence?: (text: string, start: number, end: number) => boolean,
) {
  if (!match.text) return;
  const passages: FuriganaMatch["passages"] = [];
  let count = 0;

  for (let section = 0; section < sections.length; section += 1) {
    const text = sections[section];
    let offset = text.indexOf(match.text);
    while (offset !== -1) {
      const end = offset + match.text.length;
      if (!acceptOccurrence || acceptOccurrence(text, offset, end)) {
        count += 1;
        if (passages.length < settings.maxPassages) {
          passages.push({
            section: section + 1,
            ...passageContext(text, offset, end, settings.contextCharacters),
          });
        }
      }
      offset = text.indexOf(match.text, end);
    }
  }

  match.count = count;
  match.passages = passages;
}

export async function extractEpub(
  file: File,
  passageSettings = defaultPassageSettings,
): Promise<{ analysis: EpubAnalysis; sections: string[] }> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => {
    throw new Error("This file could not be opened as an EPUB archive.");
  });

  const containerFile = zip.file("META-INF/container.xml");
  if (!containerFile) throw new Error("The archive is missing its EPUB container.");
  const container = parseXml(await containerFile.async("string"), "the EPUB container");
  const packageHref = container.getElementsByTagNameNS("*", "rootfile")[0]?.getAttribute("full-path");
  if (!packageHref) throw new Error("The EPUB container does not point to a book package.");

  const packageFile = zip.file(archivePath(packageHref));
  if (!packageFile) throw new Error("The book package is missing from the archive.");
  const pkg = parseXml(await packageFile.async("string"), "the EPUB book package");
  const manifest = pkg.getElementsByTagNameNS("*", "manifest")[0];
  const spine = pkg.getElementsByTagNameNS("*", "spine")[0];
  if (!manifest || !spine) throw new Error("The book does not specify a reading order.");

  const items = new Map(
    Array.from(manifest.children, (item) => [item.getAttribute("id"), item]),
  );
  const packagePath = new URL(packageHref, archiveRoot).pathname;
  const matches = new Map<string, FuriganaMatch>();
  const sections: string[] = [];
  let sectionCount = 0;
  let textCharacterCount = 0;

  for (const reference of spine.children) {
    if (reference.localName !== "itemref" || reference.getAttribute("linear") === "no") continue;

    const item = items.get(reference.getAttribute("idref"));
    if (!item) throw new Error("A reading section has no matching EPUB manifest entry.");
    if (item.getAttribute("properties")?.split(/\s+/u).includes("nav")) continue;

    const mediaType = item.getAttribute("media-type");
    if (mediaType !== "application/xhtml+xml" && mediaType !== "text/html") continue;

    const href = item.getAttribute("href");
    if (!href) throw new Error("A reading section has no file path.");
    const section = zip.file(archivePath(href, packagePath));
    if (!section) throw new Error("A reading section is missing from the archive.");

    const extracted = extractText(await section.async("string"));
    const text = extracted.text;
    sectionCount += 1;
    for (const character of text) {
      if (character !== " ") textCharacterCount += 1;
    }
    sections.push(text);
    for (const { surface, reading, rubyParts } of extracted.furigana) {
      const text = surface.normalize("NFC");
      const match = matches.get(text);
      if (match) {
        if (!match.furigana.includes(reading)) match.furigana.push(reading);
        for (const part of rubyParts) {
          if (!match.rubyParts.some((existing) => existing.surface === part.surface && existing.reading === part.reading)) {
            match.rubyParts.push(part);
          }
        }
      } else {
        matches.set(text, {
          text,
          furigana: [reading],
          rubyParts: [...rubyParts],
          count: 0,
          passages: [],
        });
      }
    }
  }

  if (sectionCount === 0) throw new Error("No HTML reading sections were found in this EPUB.");
  for (const match of matches.values()) addPassages(match, sections, passageSettings);
  return {
    sections,
    analysis: {
      sectionCount,
      textCharacterCount,
      foundFuriganaCount: matches.size,
      confirmedNameCount: 0,
      discardedCount: 0,
      passageSettings,
      matches: [...matches.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "ja")),
    },
  };
}

export async function analyzeEpub(file: File): Promise<EpubAnalysis> {
  return (await extractEpub(file)).analysis;
}
