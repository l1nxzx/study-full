// Reading what EduPage writes into its calendar export (checked against a real feed):
//
//   SUMMARY      the subject code: "ANJ". A change of subject: "DEJ -> CHE" (was -> now).
//   LOCATION     the room: "B 118". A room change: "B 118 -> B 219".
//   DESCRIPTION  line 1: the classes, then the group if the lesson is for a group only:
//                  "I. A"                                  whole class
//                  "I. A J1 1. skupina"                    a split ("J1") and its group
//                  "I. A, I. B, I. C, I. D J2 2. skupina"  a group across classes
//                  "I. A Chlapci", "I. A RIM1"             other group names
//                line 2: the teacher's short name: "Gi". A substitute: "Gi -> Ja".
//   School events ("DOD - príprava", "Filmové predstavenie") use "Triedy: I. A, I. B" and
//   "Učitelia: Gi" lines instead.
//
// Anything not in this shape is passed through as it is, so another school's feed still imports.

export interface EdupageLesson {
  /** What the lesson is now (after a change). */
  title: string;
  room: string | null;
  teacher: string | null;
  /** The group the lesson is for ("J1 1. skupina", "Chlapci"), or null for the whole class. */
  group: string | null;
  /** The classes the lesson or event is for ("I. A"). */
  classes: string[];
  /** What changed, with what it was before; null when nothing did. */
  changes: { title?: string; room?: string; teacher?: string } | null;
  /** A school event (listed with "Triedy:") rather than a lesson. */
  isEvent: boolean;
}

const ARROW = /\s*->\s*/;

// "Gi -> Ja" -> { now: "Ja", was: "Gi" }; "Gi" -> { now: "Gi" }.
function splitChange(value: string): { now: string; was?: string } {
  const parts = value.split(ARROW).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return { now: parts[parts.length - 1], was: parts[0] };
  return { now: value.trim() };
}

// A class name: a Roman numeral year, a dot and a letter ("I. A", "IV. D"); a few schools write "1.A".
const CLASS_LIST = /^((?:(?:[IVX]+|\d+)\.\s?[A-ZÁ-Ž](?:\s*,\s*|\s+(?=(?:[IVX]+|\d+)\.)))*(?:[IVX]+|\d+)\.\s?[A-ZÁ-Ž])(?:\s+(.*))?$/u;

function parseClassLine(line: string): { classes: string[]; group: string | null } | null {
  const m = line.trim().match(CLASS_LIST);
  if (!m) return null;
  const classes = m[1].split(",").map((c) => c.trim()).filter(Boolean);
  const group = m[2]?.trim() || null;
  return { classes, group };
}

export function parseEdupageEvent(summary: string, location: string, description: string): EdupageLesson {
  const changes: NonNullable<EdupageLesson["changes"]> = {};

  const title = splitChange(summary || "");
  if (title.was && title.was !== title.now) changes.title = title.was;

  const room = location ? splitChange(location) : null;
  if (room?.was && room.was !== room.now) changes.room = room.was;

  const lines = (description || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let classes: string[] = [];
  let group: string | null = null;
  let teacher: string | null = null;
  let isEvent = false;

  const listed = lines.find((l) => /^triedy\s*:/i.test(l));
  if (listed) {
    // A school event: "Triedy: I. A, I. B" and maybe "Učitelia: Gi".
    isEvent = true;
    classes = listed.replace(/^triedy\s*:/i, "").split(",").map((c) => c.trim()).filter(Boolean);
    const teachers = lines.find((l) => /^učitelia\s*:|^ucitelia\s*:/i.test(l));
    if (teachers) teacher = teachers.replace(/^u[čc]itelia\s*:/i, "").trim() || null;
  } else if (lines.length > 0) {
    const first = parseClassLine(lines[0]);
    if (first) {
      classes = first.classes;
      group = first.group;
      if (lines[1]) {
        const t = splitChange(lines[1]);
        teacher = t.now || null;
        if (t.was && t.was !== t.now) changes.teacher = t.was;
      }
    }
  }

  return {
    title: title.now || summary || "",
    room: room?.now || null,
    teacher,
    group,
    classes,
    changes: Object.keys(changes).length ? changes : null,
    isEvent,
  };
}
