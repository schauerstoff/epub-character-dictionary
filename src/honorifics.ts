import { addPassages } from "./epub";
import type { FuriganaMatch } from "./epub";
import { defaultPassageSettings, passageContext } from "./passage-settings";

export const honorificSuffixes = [
  "さん", "サン", "さま", "サマ", "様", "ちゃん", "チャン", "ちゃま", "チャマ",
  "たん", "タン", "くん", "クン", "君", "どの", "ドノ", "殿", "氏",
  "先生", "せんせい", "センセイ", "先輩", "せんぱい", "センパイ",
  "師匠", "教授", "博士", "嬢", "卿", "閣下", "陛下", "殿下", "隊長", "部長", "社長",
] as const;

const suffixPattern = [...honorificSuffixes].sort((a, b) => b.length - a.length).join("|");
const suffixes = new RegExp(suffixPattern, "gu");
const suffixAtStart = new RegExp(`^(?:${suffixPattern})`, "u");
const katakanaRun = /[\p{sc=Katakana}\uFF66-\uFF9Fー・＝]+$/u;
const katakanaName = /^[\p{sc=Katakana}\uFF66-\uFF9Fー]+(?:[・＝][\p{sc=Katakana}\uFF66-\uFF9Fー]+)*$/u;
const katakanaCharacter = /^[\p{sc=Katakana}\uFF66-\uFF9Fー・＝]$/u;
const japaneseWindow = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\uFF66-\uFF9F々〆ー・＝]+$/u;
const containsJapanese = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u;

type Mention = { section: number; before: string; suffix: string; after: string };
export type HonorificCandidate = { text: string; firstMention: Mention; honorifics: string[] };
export type HonorificName = Pick<HonorificCandidate, "text" | "honorifics">;

export function findHonorificCandidates(sections: string[], contextCharacters = defaultPassageSettings.contextCharacters): HonorificCandidate[] {
  const candidates = new Map<string, HonorificCandidate>();

  sections.forEach((section, index) => {
    for (const match of section.matchAll(suffixes)) {
      const suffix = match[0];
      const offset = match.index;
      const end = offset + suffix.length;
      // Avoid Katakana lookalikes in the middle of a word, e.g. アレクサンダー.
      if (katakanaName.test(suffix) && katakanaCharacter.test(section.charAt(end))) continue;

      const prefix = Array.from(section.slice(Math.max(0, offset - 40), offset)).slice(-20).join("");
      const text = (prefix.match(katakanaRun)?.[0] ?? prefix.match(japaneseWindow)?.[0] ?? "")
        .replace(/^[・＝]+/u, "");
      if (!containsJapanese.test(text)) continue;

      const candidate = candidates.get(text) ?? {
        text,
        firstMention: {
          section: index + 1,
          suffix,
          ...passageContext(section, offset - text.length, end, contextCharacters),
        },
        honorifics: [],
      };
      if (!candidate.honorifics.includes(suffix)) candidate.honorifics.push(suffix);
      candidates.set(text, candidate);
    }
  });

  return [...candidates.values()];
}

export function resolveHonorificCandidate(candidate: HonorificCandidate, name: string): HonorificName | undefined {
  const text = name.normalize("NFC").trim();
  if (!text || !japaneseWindow.test(text) || !candidate.text.endsWith(text) || !containsJapanese.test(text)) return;
  const preceding = candidate.text.charAt(candidate.text.length - text.length - 1);
  // A suffix inside one Katakana token is not a separate headword.
  if (katakanaCharacter.test(preceding) && katakanaCharacter.test(text.charAt(0))) return;
  return { text, honorifics: candidate.honorifics };
}

function readingFromKana(text: string): string | undefined {
  const compact = text.normalize("NFKC").replace(/[・=＝]/gu, "");
  if (!/^[\p{sc=Katakana}\p{sc=Hiragana}ー]+$/u.test(compact)) return;
  return compact.replace(/[ァ-ヶヽヾ]/gu, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60));
}

function acceptKatakanaOccurrence(section: string, start: number, end: number) {
  if (katakanaCharacter.test(section.charAt(start - 1))) return false;
  if (!katakanaCharacter.test(section.charAt(end))) return true;
  const honorific = section.slice(end).match(suffixAtStart)?.[0];
  return Boolean(honorific && !katakanaCharacter.test(section.charAt(end + honorific.length)));
}

export function mergeHonorificNames(
  existing: FuriganaMatch[],
  names: HonorificName[],
  sections: string[],
  passageSettings = defaultPassageSettings,
): FuriganaMatch[] {
  const matches = new Map(existing.map((match) => [match.text, match]));
  for (const name of names) {
    const prior = matches.get(name.text);
    if (prior) {
      matches.set(name.text, { ...prior, honorifics: [...new Set([...(prior.honorifics ?? []), ...name.honorifics])] });
      continue;
    }

    const match: FuriganaMatch = {
      ...name,
      kanaReading: readingFromKana(name.text),
      furigana: [],
      rubyParts: [],
      count: 0,
      passages: [],
    };
    addPassages(match, sections, passageSettings, katakanaName.test(name.text) ? acceptKatakanaOccurrence : undefined);
    if (match.count > 0) matches.set(name.text, match);
  }
  return [...matches.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "ja"));
}
