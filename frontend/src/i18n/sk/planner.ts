import type { Messages } from "../en";
import { sk3 } from "../plural";

const poznamka = (n: number) => sk3(n, "poznámka", "poznámky", "poznámok");
// Accusative: "ponechať 1 poznámku".
const poznamkuAcc = (n: number) => sk3(n, "poznámku", "poznámky", "poznámok");
const hodina = (n: number) => sk3(n, "hodina", "hodiny", "hodín");
const termin = (n: number) => sk3(n, "termín", "termíny", "termínov");

export const planner: Messages["planner"] = {
  taskTypes: { homework: "Domáca úloha", exam: "Skúška" },
  examKinds: { oral: "Ústne skúšanie", quiz: "Previerka", major: "Veľká písomka" },

  actions: {
    saveChanges: "Uložiť zmeny",
    addTask: "Pridať úlohu",
    newNote: "Nová poznámka",
    editSubject: "Upraviť predmet",
    deleteSubject: "Vymazať predmet",
    addClass: "Pridať hodinu",
  },
  fields: {
    subject: "Predmet",
    day: "Deň",
    date: "Dátum",
  },

  dashboard: {
    greeting: (hour: number) => (hour < 10 ? "Dobré ráno" : hour < 18 ? "Dobrý deň" : "Dobrý večer"),
    summaryNoClasses: "dnes žiadne hodiny",
    summaryClasses: (n: number) => `dnes ${n} ${hodina(n)}`,
    summaryNothingDue: "tento týždeň žiadne termíny",
    summaryDue: (n: number) => `tento týždeň ${n} ${termin(n)}`,
    summaryStudied: (time: string) => `dnes ${time} učenia`,
    continueTest: "Rozpísaný test · pokračuj v písaní",
    continueWriting: "Test sa práve vytvára",
    continueNote: "Naposledy študovaná poznámka",
    noTimetable: "Zatiaľ nemáš rozvrh.",
    noTimetableLink: "Pridaj si hodiny alebo prepoj EduPage",
    scheduleLink: "Rozvrh",
    noClassesToday: "Dnes nemáš žiadne hodiny.",
    next: "Najbližšie:",
    nextClassWhen: (date: string, time: string) => `, ${date} o ${time}.`,
    nextTaskWhen: (date: string) => `, ${date}.`,
    upNext: "Čo ťa čaká",
    allTasks: "Všetky úlohy",
    nothingDueThisWeek: "Tento týždeň nemáš žiadne termíny.",
    addTaskLink: "Pridaj úlohu",
    overdue: "Po termíne",
    dueToday: "Na dnes",
    prepareForTomorrow: "Priprav sa na zajtra",
    laterThisWeek: "Neskôr tento týždeň",
    continue: "Pokračovať",
    yourWeek: "Tvoj týždeň",
    statistics: "Štatistiky",
    noStudyTime: "Čas učenia sa tu zobrazí, keď budeš čítať poznámky, používať asistenta alebo písať kvízy a testy.",
    last7Days: "Posledných 7 dní",
    tests: "Testy",
    testsAverage: (percent: number) => `priemer ${percent} %`,
    recentNotes: "Posledné poznámky",
    allNotes: "Všetky poznámky",
    noNotes: "Zatiaľ nemáš poznámky.",
    addFirstNote: "Pridaj prvú",
    recentTests: "Posledné testy",
    allTests: "Všetky testy",
    percent: (percent: number) => `${percent} %`,
  },

  schedule: {
    title: "Rozvrh",
    emptyTitle: "Zatiaľ nemáš rozvrh",
    emptyBefore: "Pridaj si pravidelné hodiny jednu po druhej alebo",
    emptyLink: "prepoj kalendár z EduPage",
    emptyAfter: "a načítaj celý rozvrh aj so suplovaním a zrušenými hodinami.",
    addAClass: "Pridať hodinu",
    previousDay: "Predchádzajúci školský deň",
    previousWeek: "Predchádzajúci týždeň",
    nextDay: "Nasledujúci školský deň",
    nextWeek: "Nasledujúci týždeň",
    view: "Zobrazenie",
    dayView: "Deň",
    weekView: "Týždeň",
  },

  syncStatus: {
    failed: "Synchronizácia z EduPage zlyhala. Zobrazuje sa posledný synchronizovaný rozvrh.",
    retrying: "Skúša sa znova...",
    synced: (when: string) => `Synchronizované z EduPage ${when}`,
    connected: "Prepojené s EduPage, synchronizácia čoskoro začne...",
  },

  period: {
    missingFromEdupage: "Tento týždeň chýba v rozvrhu na EduPage",
    room: (room: string) => `Učebňa ${room}`,
    roomChanged: (room: string, was: string) => `Učebňa ${room} (pôvodne ${was})`,
    substitute: (teacher: string, was: string) => `Supluje ${teacher} za ${was}`,
    insteadOf: (was: string) => `Namiesto ${was}`,
    ariaLabel: (title: string, time: string, room: string | null) => `${title}, ${time}${room ? `, učebňa ${room}` : ""}`,
    cancelled: "Zrušená",
    changed: "Zmenená",
    nowLeft: (minutes: number) => `Teraz · ešte ${minutes} min`,
    next: "Ďalšia",
    number: (n: number) => `${n}. hodina`,
  },

  day: {
    noClasses: "Žiadne hodiny.",
    due: "Termíny",
    furtherAhead: "Ďalšie dni",
    classCount: (n: number) => `${n} ${hodina(n)}`,
    noClassesShort: "Žiadne hodiny",
    dueCount: (n: number) => `${n} ${termin(n)}`,
    changedCount: (n: number) => `${n} ${sk3(n, "zmena", "zmeny", "zmien")}`,
  },

  classForm: {
    saveError: "Hodinu sa nepodarilo uložiť",
    editTitle: "Upraviť hodinu",
    chooseSubject: "Vyber predmet",
    starts: "Začiatok",
    ends: "Koniec",
    room: "Učebňa (nepovinné)",
    teacher: "Učiteľ (nepovinné)",
    deleteClass: "Vymazať hodinu",
  },

  sessionForm: {
    createError: "Záznam z hodiny sa nepodarilo vytvoriť",
    trigger: "Nový záznam",
    title: "Nový záznam z hodiny",
    description: "Hodina s dátumom, ku ktorej môžeš pripojiť poznámky a úlohy.",
    topic: "Téma (nepovinné)",
    topicPlaceholder: "napr. Lineárne rovnice",
    create: "Vytvoriť záznam",
  },

  tasksPage: {
    title: "Úlohy",
    description: "Domáce úlohy a skúšky v poradí podľa termínu.",
    emptyTitle: "Zatiaľ nemáš úlohy",
    emptyDescription: "Pridávaj domáce úlohy a skúšky hneď, ako ich dostaneš. Zobrazia sa tu, v prehľade aj pri rozvrhu.",
    kind: "Typ",
    homework: "Domáce úlohy",
    exams: "Skúšky",
    allSubjects: "Všetky predmety",
    open: "Nesplnené",
    done: "Splnené",
    allCaughtUp: "Nemáš nič nesplnené. Všetko je hotové.",
    nothingDone: "Zatiaľ nemáš nič označené ako splnené.",
  },

  taskForm: {
    saveError: "Úlohu sa nepodarilo uložiť",
    editTitle: "Upraviť úlohu",
    kind: "Typ",
    title: "Názov",
    examType: "Typ skúšky",
    noSubject: "Bez predmetu",
    examDate: "Dátum skúšky",
    dueDate: "Termín",
    details: "Podrobnosti (nepovinné)",
    examPlaceholder: "Témy na učenie, kapitoly, čo si priniesť...",
    homeworkPlaceholder: "Ďalšie podrobnosti...",
  },

  taskItem: {
    markNotDone: (title: string) => `Označiť „${title}“ ako nesplnené`,
    markDone: (title: string) => `Označiť „${title}“ ako splnené`,
    deleteLabel: (title: string) => `Vymazať „${title}“`,
  },

  calendar: {
    previousMonth: "Predchádzajúci mesiac",
    nextMonth: "Nasledujúci mesiac",
    legend: { homework: "Domáca úloha", quiz: "Previerka", major: "Veľká písomka", oral: "Ústne" },
  },

  deleteSubject: {
    title: (name: string) => `Vymazať „${name}“?`,
    description: "Jeho hodiny sa odstránia z rozvrhu. Úlohy a testy zostanú, len bez predmetu.",
    counting: "Zisťuje sa počet poznámok...",
    itsNotes: "Jeho poznámky",
    keep: (n: number) => `Ponechať ${n} ${poznamkuAcc(n)}`,
    keepDetail: "Zostanú v sekcii Poznámky bez predmetu. Kedykoľvek im môžeš priradiť iný predmet.",
    deleteToo: (n: number) => `Vymazať aj ${n} ${poznamkuAcc(n)}`,
    deleteTooDetail: "Natrvalo sa vymažú aj s prílohami.",
    noNotes: "Nemá žiadne poznámky.",
    error: "Predmet sa nepodarilo vymazať",
    deleteWithNotes: "Vymazať predmet aj poznámky",
  },

  subjectForm: {
    saveError: "Predmet sa nepodarilo uložiť",
    newSubject: "Nový predmet",
    name: "Názov",
    namePlaceholder: "napr. Matematika",
    colour: "Farba",
    colourUsed: "Už ju používa iný predmet",
    colourUsedHint: "Túto farbu už používa iný predmet.",
    colourHint: "Všade sa zobrazuje ako malý štvorček pri predmete.",
    icon: "Ikona (nepovinné)",
    iconHint: "Jedno emoji, zobrazí sa na stránke predmetu.",
    create: "Vytvoriť predmet",
  },

  subjectPage: {
    summary: (notes: number, tasks: number) =>
      `${notes} ${poznamka(notes)} · ${tasks} ${sk3(tasks, "nesplnená úloha", "nesplnené úlohy", "nesplnených úloh")}`,
    makeTest: "Vytvoriť test",
    notes: "Poznámky",
    mostRecent: "Najnovšie",
    noNotesTitle: "K tomuto predmetu zatiaľ nemáš poznámky",
    noNotesDescription: "Z poznámok, ktoré sem pridáš, si môžeš urobiť kvíz alebo kartičky a pýtať sa na ne asistenta.",
    fromClasses: "Z tvojich tried",
    fromClassesHint: "Poznámky a testy, ktoré spolužiaci zdieľali s tvojou triedou alebo skupinou, v ich predmete s rovnakým kódom.",
    seeAllNotes: (n: number) => `Zobraziť ${sk3(n, "", "všetky ", "všetkých ")}${n} ${poznamkuAcc(n)}`,
    openTasks: "Nesplnené úlohy",
    nothingOpen: "Pri tomto predmete nemáš nič nesplnené.",
    weeklyClasses: "Pravidelné hodiny",
    noWeeklyClasses: "Nemáš nastavené pravidelné hodiny.",
    classSessions: "Záznamy z hodín",
    noSessions: "Zaznamenaj si hodinu a pripoj k nej poznámky a úlohy s konkrétnym dátumom.",
    lesson: "Hodina",
  },

  classSessionPage: {
    fallbackTitle: "Záznam z hodiny",
    notes: "Poznámky",
    noNotesTitle: "K tejto hodine zatiaľ nemáš poznámky",
    noNotesDescription: "Poznámky, ktoré pridáš odtiaľto, sa prepoja s touto hodinou a jej dátumom.",
    tasks: "Úlohy",
    noTasks: "K tejto hodine nie sú pripojené žiadne úlohy.",
  },

  occurrence: {
    fallbackTitle: "Hodina",
  },
};
