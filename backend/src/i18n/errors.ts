import type { Request } from "express";

// Slovak versions of the messages the API sends to people. English is the source: every message is
// written in English where it is thrown, and this file looks it up by its exact English text (or a
// pattern, for messages built with values). Anything not listed here is sent in English unchanged.
// Error codes are never translated. See docs/I18N.md for the style guide and glossary.

export type Language = "en" | "sk";

/** The language the request asks for. No Accept-Language header means English. */
export function requestLanguage(req: Request): Language {
  if (!req.headers["accept-language"]) return "en";
  return req.acceptsLanguages("en", "sk") === "sk" ? "sk" : "en";
}

// 1 / 2-4 / 0 and 5+ (see frontend/src/i18n/plural.ts).
function sk3(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

const MESSAGES: Record<string, string> = {
  // Errors sent by errorHandler itself.
  "Request validation failed": "Niektoré údaje nie sú vyplnené správne",
  "Something went wrong": "Niečo sa pokazilo",

  // Sign-in, sessions and accounts.
  "Not authenticated": "Najprv sa prihlás",
  "Not allowed": "Na toto nemáš oprávnenie",
  "Invalid or expired session": "Tvoje prihlásenie je neplatné alebo vypršalo",
  "Account not found": "Účet sa nenašiel",
  "This account has been disabled.": "Tento účet bol deaktivovaný.",
  "Your session has ended. Please sign in again.": "Tvoje prihlásenie skončilo. Prihlás sa znova.",
  "Too many attempts, please try again later.": "Príliš veľa pokusov. Skús to neskôr.",
  "Too many requests, please try again later.": "Príliš veľa požiadaviek. Skús to neskôr.",
  "This referral code is invalid or has been used up.": "Tento pozývací kód je neplatný alebo už bol využitý.",
  "An account with this email already exists": "Účet s týmto e-mailom už existuje",
  "Invalid email or password": "Nesprávny e-mail alebo heslo",
  "This link has expired or was already used.": "Tento odkaz vypršal alebo už bol použitý.",
  "Current password is incorrect": "Súčasné heslo je nesprávne",
  "The password is not right.": "Heslo nie je správne.",
  "This account was suspended because of unusual activity. If this is a mistake, write to the operator (see the Privacy policy).": "Tento účet bol pozastavený pre nezvyčajnú aktivitu. Ak ide o omyl, napíš prevádzkovateľovi (kontakt je v zásadách ochrany osobných údajov).",
  "This account is scheduled for deletion. Sign in to restore it.": "Tento účet je naplánovaný na vymazanie. Prihlás sa a obnov ho.",
  "Your data can be downloaded once a day. Try again tomorrow.": "Údaje si môžeš stiahnuť raz za deň. Skús to znova zajtra.",
  "The superadmin account can't be deleted here. Remove the role in the database first.": "Účet superadmina sa tu zmazať nedá. Najprv mu v databáze odober rolu.",
  "Agree to the Terms of use to create an account": "Na vytvorenie účtu musíš súhlasiť s podmienkami používania",
  "Confirm your age to create an account": "Na vytvorenie účtu potvrď svoj vek",

  // Admin.
  "Only the superadmin can do this.": "Toto môže urobiť iba superadmin.",
  "This is your own account; use another account.": "Toto je tvoj vlastný účet. Použi iný účet.",
  "A superadmin's password can only be changed by themselves.": "Heslo superadmina si môže zmeniť iba on sám.",
  "A superadmin account cannot be disabled from the admin panel.": "Účet superadmina sa v administrácii nedá deaktivovať.",

  // AI.
  "Too many AI requests in a short time. Wait a few minutes and try again.":
    "Príliš veľa požiadaviek na AI za krátky čas. Počkaj pár minút a skús to znova.",
  "You've used today's AI allowance. It resets at midnight.": "Dnešný limit AI je vyčerpaný. Obnoví sa o polnoci.",
  "AI features are not configured. Set OPENAI_API_KEY on the backend to enable them.":
    "Funkcie AI nie sú nastavené. Zapneš ich nastavením OPENAI_API_KEY na serveri.",
  "The AI returned an empty response. Please try again.": "AI vrátila prázdnu odpoveď. Skús to znova.",
  "The AI returned a malformed response. Please try again.": "AI vrátila poškodenú odpoveď. Skús to znova.",
  "The AI response didn't match the expected format. Please try again.": "Odpoveď AI nemala očakávaný formát. Skús to znova.",
  "The AI couldn't write the test. Please try again.": "AI nedokázala vytvoriť test. Skús to znova.",

  // A test that could not be written or graded (stored in English, translated when sent).
  "Writing the test was interrupted.": "Písanie testu sa prerušilo.",
  "Writing the test failed.": "Test sa nepodarilo vytvoriť.",
  "Grading failed": "Hodnotenie zlyhalo",

  // Files.
  "No file uploaded": "Nenahral sa žiadny súbor",
  "Only pictures can be placed in a note": "Do poznámky môžeš vložiť iba obrázky",

  // Sharing.
  "You can only share with a class you're in.": "Zdieľať môžeš iba s triedou, v ktorej si.",
  "You can't block yourself.": "Seba zablokovať nemôžeš.",
  "You don't have access to this note. Ask its owner to share it with your email address.":
    "K tejto poznámke nemáš prístup. Požiadaj jej vlastníka, aby ju zdieľal s tvojou e-mailovou adresou.",
  "Sign in to open this note. It is shared only with specific people.":
    "Ak chceš otvoriť túto poznámku, prihlás sa. Je zdieľaná iba s konkrétnymi ľuďmi.",
  "You can view this note but not edit it. Ask its owner to make you an editor.":
    "Túto poznámku môžeš zobraziť, ale nie upravovať. Požiadaj jej vlastníka, aby ťa nastavil ako editora.",
  "This is your own note; it is already in your notes.": "Toto je tvoja vlastná poznámka. Už ju máš medzi svojimi poznámkami.",

  // Tests.
  "You can only share a test with a class you're in.": "Test môžeš zdieľať iba s triedou, v ktorej si.",
  "This test isn't waiting to be written again.": "Tento test nečaká na opätovné vytvorenie.",
  "This test is still being written.": "Test sa ešte vytvára.",
  "This attempt has already been submitted.": "Tento pokus už bol odovzdaný.",
  "Only a graded test can be graded again.": "Znova ohodnotiť sa dá iba ohodnotený test.",
  "This test is already being graded.": "Tento test sa už hodnotí.",
  "The AI skipped some answers while grading. Please try again.": "AI pri hodnotení niektoré odpovede vynechala. Skús to znova.",

  // Classes (groups of students).
  "Only the class admin can do this.": "Toto môže urobiť iba správca triedy.",
  "Creating classes isn't turned on for your account. Ask the site's admin.":
    "Vytváranie tried nemáš na svojom účte zapnuté. Požiadaj správcu stránky.",
  "Make someone else the admin first, or delete the class.": "Najprv urob správcom niekoho iného alebo triedu vymaž.",
  "You're the class admin: make someone else the admin first, or delete the class.":
    "Si správca triedy: najprv urob správcom niekoho iného alebo triedu vymaž.",
  "This invite link doesn't work anymore. Ask your class for a new one.": "Tento pozývací odkaz už nefunguje. Požiadaj svoju triedu o nový.",
  "This class is full.": "Táto trieda je plná.",
  "This invite link doesn't work. Check it was copied whole, or ask for a new one.":
    "Tento pozývací odkaz nefunguje. Skontroluj, či je skopírovaný celý, alebo požiadaj o nový.",
  "This class can't bring in more new accounts. Ask the class for a referral code instead.":
    "Cez túto triedu sa už nedajú vytvárať ďalšie účty. Požiadaj triedu radšej o pozývací kód.",

  // Calendar (iCal) sync.
  "Could not sync this calendar. Double-check the URL.": "Tento kalendár sa nepodarilo synchronizovať. Skontroluj odkaz.",
  "Could not sync right now.": "Kalendár sa teraz nepodarilo synchronizovať.",
  "Schedule integration is not connected": "Rozvrh nie je prepojený s kalendárom",
  "Could not fetch the calendar feed": "Kalendár sa nepodarilo stiahnuť",
  "Could not process the calendar feed": "Kalendár sa nepodarilo spracovať",
  // Node's fetch, when the calendar's server can't be reached.
  "fetch failed": "Kalendár sa nepodarilo stiahnuť. Skontroluj odkaz a pripojenie.",

  "You've reached the limit of 3000 notes. Delete some to add more.": "Dosiahol si limit 3000 poznámok. Ak chceš pridať ďalšie, niektoré vymaž.",
  "Too many new notes. Try again in an hour.": "Priveľa nových poznámok. Skús to znova o hodinu.",
  "A note can have at most 30 files.": "Poznámka môže mať najviac 30 súborov.",
  "Too many uploads. Try again in an hour.": "Príliš veľa nahrávaní. Skús to znova o hodinu.",
  "Too many uploads right now. Try again in a moment.": "Práve sa nahráva priveľa súborov. Skús to o chvíľu.",
  "Your storage is full (300 MB). Delete some files to add more.": "Tvoje úložisko je plné (300 MB). Ak chceš pridať ďalšie, niektoré súbory vymaž.",
  "This is turned off for a moment. Try again later.": "Toto je na chvíľu vypnuté. Skús to neskôr.",
  "Only EduPage calendar links can be used.": "Použiť sa dá len odkaz na kalendár z EduPage.",
  "The calendar is too large.": "Kalendár je príliš veľký.",
  "The calendar took too long to load.": "Kalendár sa načítaval príliš dlho.",
  // Class timetables.
  "Every subject needs a code.": "Každý predmet potrebuje kód.",
  "Every subject needs a code": "Každý predmet potrebuje kód",
  "Two subjects have the same code.": "Dva predmety majú rovnaký kód.",
  "Only its author or the class admin can move it.": "Presunúť to môže len autor alebo správca triedy.",
  "You haven't connected a timetable link in Settings.": "V Nastaveniach nemáš pripojený odkaz na rozvrh.",
  "This group isn't in the class anymore.": "Táto skupina už v triede nie je.",
  "Paste a calendar link": "Vlož odkaz na kalendár",
  "You've already added your link to this class. Remove it first to add another.":
    "Svoj odkaz si do tejto triedy už pridal. Ak chceš pridať iný, najprv ho odstráň.",
  "Couldn't read this calendar link. Check it is your EduPage calendar link.":
    "Tento odkaz na kalendár sa nepodarilo načítať. Skontroluj, či je to tvoj odkaz na kalendár z EduPage.",
  "Two questions have the same id.": "Dve otázky majú rovnaké označenie.",
  "Two answers of a question have the same id.": "Dve odpovede jednej otázky majú rovnaké označenie.",
  "Give the question a name": "Zadaj názov otázky",
  "Give the answer a name": "Zadaj názov odpovede",
  "A question needs at least two answers": "Otázka musí mať aspoň dve odpovede",
  "A follow-up question must depend on an answer of a question before it.":
    "Doplňujúca otázka musí závisieť od odpovede na niektorú z predchádzajúcich otázok.",
  "Could not read the calendar": "Kalendár sa nepodarilo načítať",

  // Labels the server puts in responses (not stored).
  "Class session": "Záznam z hodiny",

  // Field messages from the zod schemas in models/.
  "Expiry must be in the future": "Platnosť musí skončiť v budúcnosti",
  "Password must be at least 8 characters": "Heslo musí mať aspoň 8 znakov",
  "Enter the referral code": "Zadaj pozývací kód",
  "Password is required": "Zadaj heslo",
  "Name is too long": "Meno je príliš dlhé",
  "Time must be in HH:mm 24h format": "Čas musí byť vo formáte HH:mm (24 h)",
  "endTime must be after startTime": "Koniec musí byť neskôr ako začiatok",
  "Give the class a name": "Zadaj názov triedy",
  "The name is too long": "Názov je príliš dlhý",
  "Date must be in YYYY-MM-DD format": "Dátum musí byť vo formáte RRRR-MM-DD",
  "Title is required": "Zadaj názov",
  "Paste your calendar URL": "Vlož odkaz na kalendár",
  "Enter a valid calendar URL (https:// or webcal://)": "Zadaj platný odkaz na kalendár (https:// alebo webcal://)",
  "Enter a valid email address": "Zadaj platnú e-mailovú adresu",
  "A note can be shared with at most 50 people": "Poznámku môžeš zdieľať najviac s 50 ľuďmi",
  "Name is required": "Zadaj názov",
  "Color must be a hex code like #4f46e5": "Farba musí byť hex kód, napríklad #4f46e5",
  "Exams require a date": "Skúška musí mať termín",
  "Exam kind is required": "Vyber druh skúšky",

  // Zod's own messages that people commonly see.
  "Invalid email address": "Zadaj platnú e-mailovú adresu",
};

// AppError.notFound(resource): "<resource> not found". Slovak needs the gender of each noun.
const NOT_FOUND: Record<string, string> = {
  note: "Poznámka sa nenašla",
  subject: "Predmet sa nenašiel",
  task: "Úloha sa nenašla",
  // Used both for a regular weekly class (classes.service) and a class of students (classGroups);
  // the message is the same for both, and the class of students is what people see far more often.
  class: "Trieda sa nenašla",
  "class session": "Záznam z hodiny sa nenašiel",
  test: "Test sa nenašiel",
  attempt: "Pokus sa nenašiel",
  quiz: "Kvíz sa nenašiel",
  template: "Šablóna sa nenašla",
  conversation: "Konverzácia sa nenašla",
  attachment: "Príloha sa nenašla",
  version: "Verzia sa nenašla",
  member: "Člen sa nenašiel",
  link: "Odkaz sa nenašiel",
  user: "Používateľ sa nenašiel",
  "referral code": "Pozývací kód sa nenašiel",
};

// Messages built with values. Checked in order; the first match wins. Returning null leaves the
// English text.
const PATTERNS: [RegExp, (m: RegExpMatchArray) => string | null][] = [
  [/^The timetable was read a moment ago\. Try again in (\d+) min\.$/, (m) => `Rozvrh sa práve načítal. Skús to znova o ${m[1]} min.`],
  [/^(.+) not found$/, (m) => NOT_FOUND[m[1]] ?? null],
  [/^Unsupported file type: (.*)$/, (m) => `Nepodporovaný typ súboru: ${m[1]}`],
  [
    /^You can be in at most (\d+) classes\.$/,
    (m) => {
      const n = Number(m[1]);
      return `Môžeš byť najviac v ${n} ${n === 1 ? "triede" : "triedach"}.`;
    },
  ],
  [
    /^You can run at most (\d+) classes\.$/,
    (m) => {
      const n = Number(m[1]);
      return `Môžeš spravovať najviac ${n} ${sk3(n, "triedu", "triedy", "tried")}.`;
    },
  ],
  [/^(.+) is blocked from this note\. Unblock them first\.$/, (m) => `${m[1]} má k tejto poznámke zablokovaný prístup. Najprv zruš blokovanie.`],
  [
    /^A class can have at most (\d+) links\.$/,
    (m) => {
      const n = Number(m[1]);
      return `Trieda môže mať najviac ${n} ${sk3(n, "odkaz", "odkazy", "odkazov")}.`;
    },
  ],
  [
    /^(\d+) of (\d+) links couldn't be read$/,
    (m) => {
      const n = Number(m[2]);
      return `${m[1]} z ${n} ${sk3(n, "odkazu", "odkazov", "odkazov")} sa nepodarilo načítať`;
    },
  ],
  [/^No route for (\S+) (.*)$/, (m) => `Pre ${m[1]} ${m[2]} neexistuje žiadna cesta`],

  // Calendar feed downloads (node-ical reports the HTTP status, fetch an unusable URL).
  [/^([45]\d\d)\b.*$/, (m) => `Server kalendára vrátil chybu ${m[1]}. Skontroluj odkaz na kalendár.`],
  [/^(Failed to parse URL|Invalid URL)\b.*$/, () => "Odkaz na kalendár je neplatný. Skontroluj ho."],

  // Zod's own messages that people commonly see.
  [/^Invalid input: expected \w+, received undefined$/, () => "Toto pole je povinné"],
  [/^Too small: expected string to have >=1 characters$/, () => "Toto pole je povinné"],
  [
    /^Too small: expected string to have >=(\d+) characters$/,
    (m) => {
      const n = Number(m[1]);
      return `Zadaj aspoň ${n} ${sk3(n, "znak", "znaky", "znakov")}`;
    },
  ],
  [
    /^Too big: expected string to have <=(\d+) characters$/,
    (m) => {
      const n = Number(m[1]);
      return `Text je príliš dlhý (najviac ${n} ${sk3(n, "znak", "znaky", "znakov")})`;
    },
  ],
];

/**
 * The message in the language the request (or the given language) asks for. Messages without a
 * Slovak version are returned unchanged, so English is always exactly the text that was thrown.
 */
export function translateMessage(message: string, target: Request | Language): string {
  const lang = typeof target === "string" ? target : requestLanguage(target);
  if (lang !== "sk") return message;
  const fixed = MESSAGES[message];
  if (fixed !== undefined) return fixed;
  for (const [pattern, build] of PATTERNS) {
    const match = message.match(pattern);
    if (match) return build(match) ?? message;
  }
  return message;
}

/** Zod's field errors (`flatten().fieldErrors`) with each message translated. */
export function translateFieldErrors(
  fieldErrors: Record<string, string[] | undefined>,
  target: Request | Language
): Record<string, string[] | undefined> {
  const lang = typeof target === "string" ? target : requestLanguage(target);
  if (lang !== "sk") return fieldErrors;
  const out: Record<string, string[] | undefined> = {};
  for (const [field, messages] of Object.entries(fieldErrors)) {
    out[field] = messages?.map((m) => translateMessage(m, lang));
  }
  return out;
}

const STORED_ERROR_FIELDS = new Set(["generationError", "gradingError"]);

/**
 * Translates the error texts a test or attempt carries (`generationError`, `gradingError`), which
 * are stored in English, in a response body of any shape. Returns a copy; the stored data is untouched.
 */
export function translateStoredErrors<T>(body: T, target: Request | Language): T {
  const lang = typeof target === "string" ? target : requestLanguage(target);
  if (lang === "en") return body;
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      const out: Record<string, unknown> = {};
      for (const [key, v] of Object.entries(value)) {
        out[key] = STORED_ERROR_FIELDS.has(key) && typeof v === "string" ? translateMessage(v, lang) : walk(v);
      }
      return out;
    }
    return value;
  };
  return walk(body) as T;
}
