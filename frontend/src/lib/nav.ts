import { dateLocale, tr } from "@/i18n";
import { capitalize } from "@/lib/date";
import { CalendarDays, ClipboardPen, House, ListChecks, NotebookText } from "lucide-react";

// The one list of top-level sections, shared by the sidebar, the phone drawer and the
// phone's bottom bar.
export const mainNavItems = [
  { to: "/dashboard", get label() { return tr().shell.nav.overview; }, icon: House },
  { to: "/schedule", get label() { return tr().shell.nav.schedule; }, icon: CalendarDays },
  { to: "/notes", get label() { return tr().shell.nav.notes; }, icon: NotebookText },
  { to: "/tasks", get label() { return tr().shell.nav.tasks; }, icon: ListChecks },
  { to: "/tests", get label() { return tr().shell.nav.tests; }, icon: ClipboardPen },
];

// Weekday names in the interface language, indexed like Date.getDay() (0 is Sunday).
// Read at render time; they follow a change of language.
function weekdayName(day: number, width: "abbreviated" | "wide"): string {
  return capitalize(dateLocale().localize.day(day as 0 | 1 | 2 | 3 | 4 | 5 | 6, { width }));
}

/** "Mon" / "Po". */
export function weekdayLabel(day: number): string {
  return weekdayName(day, "abbreviated");
}

/** "Monday" / "Pondelok". */
export function weekdayLabelFull(day: number): string {
  return weekdayName(day, "wide");
}
