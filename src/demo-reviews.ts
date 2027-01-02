import type { CharacterReview, EpubAnalysis } from "./epub";

// Prepared for the bundled fictional EPUB. These values stand in for a live model review.
const reviews = new Map<string, Omit<CharacterReview, "isName" | "characterName" | "fullKanji" | "entityType">>([
  ["相沢麻理", {
    fullReading: "あいざわまり", fullRomaji: "Aizawa Mari",
    familyName: "相沢", familyReading: "あいざわ", givenName: "麻理", givenReading: "まり",
    gender: "unknown", role: "Main character and Kyoko's childhood friend.",
    nicknames: [{ term: "麻理ちゃん", reading: "まりちゃん" }], evidence: "",
  }],
  ["水野京子", {
    fullReading: "みずのきょうこ", fullRomaji: "Mizuno Kyoko",
    familyName: "水野", familyReading: "みずの", givenName: "京子", givenReading: "きょうこ",
    gender: "unknown", role: "Mari's childhood friend.",
    nicknames: [], evidence: "",
  }],
  ["藤野健", {
    fullReading: "ふじのけん", fullRomaji: "Fujino Ken",
    familyName: "藤野", familyReading: "ふじの", givenName: "健", givenReading: "けん",
    gender: "unknown", role: "Mari's neighbor.",
    nicknames: [], evidence: "",
  }],
  ["岸本悠", {
    fullReading: "きしもとゆう", fullRomaji: "Kishimoto Yu",
    familyName: "岸本", familyReading: "きしもと", givenName: "悠", givenReading: "ゆう",
    gender: "unknown", role: "Station attendant.",
    nicknames: [], evidence: "",
  }],
]);

export function applyDemoReviews(analysis: EpubAnalysis): EpubAnalysis {
  const matches = analysis.matches.flatMap((match) => {
    const review = reviews.get(match.text);
    if (!review) return [];
    return [{
      ...match,
      ai: {
        ...review,
        isName: true,
        characterName: match.text,
        fullKanji: match.text,
        entityType: "person" as const,
      },
    }];
  });
  if (matches.length !== reviews.size) {
    throw new Error("The test EPUB does not match the prepared demo results.");
  }
  return {
    ...analysis,
    matches,
    confirmedNameCount: matches.length,
    discardedCount: analysis.matches.length - matches.length,
  };
}
