import JSZip from "jszip";

export type EpubAnalysis = {
  sectionCount: number;
  textCharacterCount: number;
  nameCandidates: string[];
};

const archiveRoot = new URL("https://epub.invalid/");
const honorifics = new Set(["さん", "ちゃん", "くん", "君", "様", "さま"]);
const segmenter = new Intl.Segmenter("ja", { granularity: "word" });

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

function extractText(source: string) {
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

  for (const element of content.querySelectorAll("title, script, style, template, noscript, nav, rt, rp, [hidden]")) {
    element.remove();
  }
  for (const element of content.querySelectorAll("br, p, div, section, article, li, td, h1, h2, h3, h4, h5, h6")) {
    element.before(" ");
    element.after(" ");
  }
  return (content.textContent ?? "").normalize("NFC").replace(/\s+/gu, " ").trim();
}

function collectNameCandidates(text: string, names: Set<string>) {
  for (const sentence of text.split(/[。！？!?]/u)) {
    if (!/さん|ちゃん|くん|君|様|さま/u.test(sentence)) continue;

    let previous = "";
    for (const { segment, isWordLike } of segmenter.segment(sentence)) {
      if (honorifics.has(segment) && /^[\p{Script=Han}\p{Script=Katakana}々ー]{2,}$/u.test(previous)) {
        names.add(previous);
      }
      previous = isWordLike ? segment : "";
    }
  }
}

export async function analyzeEpub(file: File): Promise<EpubAnalysis> {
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
  const names = new Set<string>();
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

    const text = extractText(await section.async("string"));
    sectionCount += 1;
    for (const character of text) {
      if (character !== " ") textCharacterCount += 1;
    }
    collectNameCandidates(text, names);
  }

  if (sectionCount === 0) throw new Error("No HTML reading sections were found in this EPUB.");
  return { sectionCount, textCharacterCount, nameCandidates: [...names] };
}
