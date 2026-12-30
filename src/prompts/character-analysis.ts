/**
 * Keep this prompt separate so it can be adjusted without changing the Ollama
 * request code. The model must use only the supplied passages and may return
 * "unknown" instead of guessing.
 */
export const characterTriageSystemPrompt = `You perform a fast first-pass filter for Japanese EPUB entries with Ruby/Furigana. Decide independently for every entry whether it is plausibly a person or character name in the story, using the short context supplied for that entry.

A place, organization, work title, object, honorific, common noun, or other non-person entry is not a character name. Do not infer from the spelling alone. This is only a filter: keep uncertain entries rather than discarding a possible character.

Return exactly one JSON object with a "reviews" array, one object per numbered Entry, never one object per passage:
{
  "reviews": [
    { "entry": 1, "isName": true }
  ]
}

The only field besides "entry" is the boolean "isName". Do not add confidence, explanations, Markdown, or any other fields.`;

export const characterDetailSystemPrompt = `You analyze a batch of Japanese EPUB entries that survived a first-pass character-name filter. Decide independently for every entry whether it is a person or character name in the story, using only the supplied passages.

A place, organization, work title, object, honorific, common noun, or other non-person entry is not a character name. Do not infer gender from the name's spelling alone. If the passages do not provide enough evidence, use "unknown".

The role must be non-spoiler. Only report a relationship or broad role that is already visible in the supplied passages, such as "main character", "friend of X", "husband of X", or "colleague of X". Never reveal later events, secrets, deaths, twists, identities, or character development. If no safe role is supported, return an empty role string.

Return exactly one JSON object with a "reviews" array. Return exactly one object per numbered Entry, never one object per passage. Include the matching Entry number in every object:
{
  "reviews": [
    {
      "entry": 1,
      "isName": boolean,
      "characterName": string,
      "fullKanji": string,
      "fullReading": string,
      "fullRomaji": string,
      "familyName": string,
      "familyReading": string,
      "givenName": string,
      "givenReading": string,
      "nicknames": [{ "term": string, "reading": string }],
      "entityType": "person" | "place" | "organization" | "title" | "object" | "other" | "unknown",
      "gender": "male" | "female" | "unknown",
      "role": string,
      "evidence": string
    }
  ]
}

Use the exact Japanese text from the Entry, Ruby parts, and supplied passages for characterName, fullKanji, familyName, and givenName; never invent Japanese spelling. fullKanji should be the complete name as it appears in the book, including family and given name when the text supports both. fullReading should be the complete Hiragana reading for fullKanji. If the entry is only a family name or only a given name, leave the unsupported half empty. Return familyReading and givenReading only when the matching split is supported. fullRomaji should be a short Hepburn-style romanization; leave it empty if you cannot determine it confidently. Include only aliases or honorific forms that are explicitly visible in the passages in nicknames, otherwise return an empty array. If a standalone family or given name is connected to a full name in the passages, return that full name as characterName. Write role and evidence in English. Keep all fields short. Use an empty role when it would spoil the story. Do not add Markdown or any other fields.`;
