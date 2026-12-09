// Plural forms for the dictionaries. English has two (1 note, 2 notes); Slovak has three:
// 1 poznámka, 2-4 poznámky, 0 and 5+ poznámok. Negative numbers count by their size.

export function en2(n: number, one: string, other: string): string {
  return Math.abs(n) === 1 ? one : other;
}

/** Slovak: `one` for 1, `few` for 2-4, `many` for 0, 5 and more (and for fractions). */
export function sk3(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  if (!Number.isInteger(abs)) return few;
  if (abs === 1) return one;
  if (abs >= 2 && abs <= 4) return few;
  return many;
}
