import { tr } from "@/i18n";

// Labels are getters, so they are read in the current language each time they are used.
export const DIFFICULTY_OPTIONS = [
  {
    value: "easy",
    get label() {
      return tr().assistant.difficulty.easy;
    },
  },
  {
    value: "medium",
    get label() {
      return tr().assistant.difficulty.medium;
    },
  },
  {
    value: "hard",
    get label() {
      return tr().assistant.difficulty.hard;
    },
  },
] as const;
