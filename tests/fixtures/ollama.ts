import type { CharacterReview } from "../../src/epub";

export type ChatRequest = {
  model: string;
  messages: { role: string; content: string }[];
};

export const firstMeetingReview: CharacterReview = {
  isName: true,
  characterName: "相沢麻理",
  fullKanji: "相沢麻理",
  fullReading: "あいざわまり",
  fullRomaji: "Aizawa Mari",
  familyName: "相沢",
  familyReading: "あいざわ",
  givenName: "麻理",
  givenReading: "まり",
  nicknames: [],
  entityType: "person",
  gender: "female",
  role: "",
  evidence: "The person is named in both chapters.",
};

export function firstMeetingReply(stage: "triage" | "details") {
  const reviews = stage === "triage"
    ? [{ entry: 1, isName: true }, { entry: 2, isName: false }]
    : [{ entry: 1, ...firstMeetingReview }];
  return { message: { content: JSON.stringify({ reviews }) } };
}

