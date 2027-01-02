export type PassageSettings = {
  contextCharacters: number;
  maxPassages: number;
};

export const defaultPassageSettings: PassageSettings = { contextCharacters: 100, maxPassages: 5 };
export const contextCharacterRange = { min: 20, max: 500 };
export const passageCountRange = { min: 1, max: 10 };

export function isInRange(value: number, { min, max }: { min: number; max: number }) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function passageContext(text: string, start: number, end: number, characters: number) {
  return {
    before: Array.from(text.slice(Math.max(0, start - characters * 2), start)).slice(-characters).join(""),
    after: Array.from(text.slice(end, end + characters * 2)).slice(0, characters).join(""),
  };
}
