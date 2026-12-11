import type { ClassSubject } from "@/api/classGroups";
import { useSubjects } from "@/hooks/useSubjects";
import type { Subject } from "@/types";

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

/** Your own subject for a class subject (same code, or same name), for its name and colour. */
export function useOwnSubject() {
  const { data: subjects } = useSubjects();
  const byKey = new Map<string, Subject>();
  for (const s of subjects ?? []) {
    const key = norm((s as Subject & { code?: string | null }).code || s.name);
    if (key && !byKey.has(key)) byKey.set(key, s);
  }
  return (cs: ClassSubject) => byKey.get(norm(cs.code)) ?? byKey.get(norm(cs.name));
}

