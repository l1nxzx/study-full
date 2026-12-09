import { db, FieldValue } from "../config/firebase";

// One-off, run at start-up until done (marked in migrations/removeClassTimetable): the shared class
// timetable was removed (every account uses its own timetable). A class's questions stay, as its
// groups for sharing (classQuestions.service.ts), so they move there with members' answers; the
// rest of the class timetable is deleted: the lessons read from members' links, the links
// themselves (classmates' private calendar links) and the choice of timetable on each account.

const MARKER = db.collection("migrations").doc("removeClassTimetable");

async function deleteAll(query: FirebaseFirestore.Query) {
  for (;;) {
    const snap = await query.limit(400).get();
    if (snap.empty) return;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

export async function removeClassTimetable(): Promise<void> {
  if ((await MARKER.get()).exists) return;

  // Questions (without the EduPage groups answers stood for) move to classQuestions.
  const configs = await db.collection("classTimetables").get();
  for (const doc of configs.docs) {
    const data = doc.data();
    const questions = ((data.questions ?? []) as { id: string; label: string; answers: { id: string; label: string }[]; showIf?: unknown }[]).map((q) => ({
      id: q.id,
      label: q.label,
      answers: q.answers.map((a) => ({ id: a.id, label: a.label })),
      showIf: q.showIf ?? null,
    }));
    const target = db.collection("classQuestions").doc(doc.id);
    if (questions.length && !(await target.get()).exists) {
      await target.set({ allowSkip: data.allowSkip === true, welcome: data.welcome ?? null, questions });
    }
  }

  // Members' answers: timetableAnswers -> groupAnswers.
  const answered = await db.collection("classMembers").where("timetableAnsweredAt", ">", "").get();
  for (const doc of answered.docs) {
    const data = doc.data();
    await doc.ref.update({
      groupAnswers: data.groupAnswers ?? data.timetableAnswers ?? {},
      groupAnsweredAt: data.groupAnsweredAt ?? data.timetableAnsweredAt ?? null,
      timetableAnswers: FieldValue.delete(),
      timetableAnsweredAt: FieldValue.delete(),
    });
  }

  await deleteAll(db.collection("classTimetableLinks"));
  await deleteAll(db.collection("classTimetableLessons"));
  await deleteAll(db.collection("classTimetables"));

  // The timetable choice on accounts ("personal" or a class).
  const chose = await db.collection("users").where("timetableSource", ">", "").get();
  for (const doc of chose.docs) await doc.ref.update({ timetableSource: FieldValue.delete() });

  await MARKER.set({ doneAt: new Date().toISOString() });
  console.log("Removed the shared class timetable (questions and answers kept as class groups).");
}
