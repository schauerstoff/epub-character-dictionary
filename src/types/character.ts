export type Character = {
  fullKanji: string;
  fullReading: string;
  fullRomaji: string;
  lastKanji: string;
  lastReading: string;
  firstKanji: string;
  firstReading: string;
  gender: string;
  description: string;
  nicknames?: Array<{ term: string; reading?: string }>;
  source: string;
};
