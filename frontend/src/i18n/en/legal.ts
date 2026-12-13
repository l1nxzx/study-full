// The Privacy policy and the Terms of use, and the places that ask people to agree to them.
// Written for a free, private study app run by one person in Slovakia (GDPR, Slovak Act 18/2018).
// When you change what they say in a way people must agree to again, change LEGAL_VERSION in
// lib/legal.ts and TERMS_VERSION in backend/src/config/legal.ts.

export interface LegalSection {
  title: string;
  paragraphs?: string[];
  items?: string[];
}

const privacySections: LegalSection[] = [
  {
    title: "What this covers",
    paragraphs: [
      "Study is a free study app for students: notes, a timetable, tasks and exams, tests and AI helpers. This policy explains what personal data Study keeps, why, who else handles it, and what you can do about it. It follows the EU General Data Protection Regulation (GDPR) and the Slovak Act No. 18/2018 Coll. on personal data protection.",
    ],
  },
  {
    title: "What Study keeps",
    items: [
      "Your account: your email, your password (stored only as a one-way hash, never readable), your name if you give one, your settings (language, fonts, theme choices) and when you agreed to these terms.",
      "What you create: notes and their earlier versions, files and pictures you add to notes, subjects, tasks, exams, tests and your answers and results, quizzes, flashcards and conversations with the assistant.",
      "Your timetable: the private EduPage calendar link you add, and the lessons, changes and events read from it.",
      "Study time: how long you study, by day, subject and note, so the statistics can be shown to you.",
      "Classes and sharing: which classes you are in and your answers to a class's group questions; who you share notes and tests with, and their email addresses.",
      "AI use: how much of your daily AI allowance you have used. The text you send to an AI helper is processed to give the answer; recent answers are kept in the server's memory for a short time so the same request isn't paid for twice.",
      "Devices and addresses, to protect accounts and stop abuse: a random id the app keeps on each of your devices, the browser and system (the User-Agent), the device's time zone, screen size and language, the IP addresses you use Study from, and when each was first and last seen; how and from where you signed up and last signed in (the device, time zone, IP address and the country it points to).",
      "Support requests: what you send through the contact form (your email, your message and any details about your account you choose to give: the email you signed up with, the device, country, month and year), the time, and what the app can tell about the device you sent it from (IP address, the country it points to, browser and system, time zone, screen size, language and the device's random id), and your account if you were signed in.",
      "Password reset links: when the operator makes a link for you to choose a new password, a one-way hash of it, when it was made, when it expires and when it was used. The link itself is not kept.",
      "Security records: when something looks like misuse (limits reached, refused or forbidden requests, many failed sign-ins, server errors), the time, your account or email, your IP address and the address requested. These are deleted after 30 days.",
      "A risk score per account: points from the security rules above, halving every day.",
      "An account history for the operator: sign-ups, sign-ins and failed sign-ins, password changes, data downloads, deletion requests, agreeing to the terms and new devices, with the time, address and device. Kept a year.",
    ],
  },
  {
    title: "Why, and on what legal basis",
    items: [
      "To provide the app you signed up for: your account, your notes, timetable, tests, statistics, sharing and classes (GDPR article 6(1)(b), performance of the agreement in the Terms of use).",
      "To keep Study safe and working: limits, device and address records, the risk score, security records and alerts to the operator about possible misuse or a stolen account (article 6(1)(f), legitimate interest in protecting the service, its users and their accounts).",
      "To answer the requests you send to support, and to make sure an account belongs to the person asking for help with it: what you tell us and the details sent with your request are compared with what was recorded when the account was made, and a password reset link is made only when that fits, so that nobody takes over an account that is not theirs (article 6(1)(f), legitimate interest in answering people and protecting accounts).",
      "Automatic suspension: when an account's risk score passes a set limit (for example by hitting limits again and again, guessing other people's data, or being used from many devices at once), it is suspended automatically to stop further harm, and the operator is alerted at once. A person then reviews it. If you think it was a mistake, write to the operator (below): you can explain, and the decision is reviewed by a person (GDPR article 22(3)).",
      "Study does not show ads, does not sell data and does not build profiles for marketing. AI marks on tests are a study aid only.",
    ],
  },
  {
    title: "Who else handles your data",
    paragraphs: [
      "Study uses these providers to run. They process data only on the operator's behalf, under their data processing terms:",
    ],
    items: [
      "Google (Firebase: Firestore database and Cloud Storage): stores your account and everything you create.",
      "Render: runs the server that the app talks to.",
      "Netlify: delivers the app's pages to your browser. To choose the language on your first visit it looks up your country from your IP address; the address is not kept by Study.",
      "OpenAI: when you use an AI feature (summaries, explanations, quizzes, flashcards, chat, rewriting, writing and marking tests), the text needed for that request is sent to OpenAI. Under OpenAI's API terms it is not used to train their models and is kept for at most 30 days for abuse monitoring.",
      "A notification service chosen by the operator (for example a chat app) may receive security alerts, which can include an account's email address and what happened.",
      "Some of these providers are in the United States. Transfers outside the EU are covered by the EU-US Data Privacy Framework or the European Commission's standard contractual clauses.",
      "People you choose: classmates and others you share notes or tests with see what you share, and the members of your classes see your name. Your email is shown only to the class admin.",
    ],
  },
  {
    title: "How long it is kept",
    items: [
      "Everything in your account is kept until you delete it or delete your account.",
      "Deleting your account closes it at once (you are signed out, and what you shared stops opening for others). It is deleted for good 30 days later; until then you can restore it by signing in.",
      "Database backups are kept for 31 days, so a deleted account or note disappears from them at the latest 31 days after it was deleted for good. Backups are used only to recover from a failure.",
      "Devices and addresses: 90 days after they were last seen. Security records: 30 days. The risk score fades by half every day and goes with the account.",
      "Support requests: until a year after they were closed, then deleted. Requests sent while signed in are also deleted with your account. Password reset link records: 30 days after the link expires.",
      "The class activity log (that someone joined or left a class) and the record that a referral code was used are kept as long as the class or the code exists, so their admins can see who joined.",
    ],
  },
  {
    title: "Your rights",
    paragraphs: ["You can at any time:"],
    items: [
      "See and download everything Study keeps about you: Settings, Your data, Download my data (GDPR articles 15 and 20).",
      "Correct it: you can change your name, notes and everything else in the app; write to the operator for anything you can't (article 16).",
      "Delete your account and all of your data: Settings, Your data, Delete account (article 17). It is closed at once and deleted for good after 30 days.",
      "Ask for processing to be restricted, or object to processing based on legitimate interest (articles 18 and 21).",
      "Lodge a complaint with the Office for Personal Data Protection of the Slovak Republic (Úrad na ochranu osobných údajov Slovenskej republiky, Hraničná 12, 820 07 Bratislava 27, dataprotection.gov.sk), or the authority in your own EU country.",
      "Write to the operator (below) about any of this. You'll get an answer within one month.",
    ],
  },
  {
    title: "Age",
    paragraphs: [
      "You can make an account yourself from the age of 16. If you are younger, a parent or guardian must agree to it first (GDPR article 8, the age set by Slovak law).",
    ],
  },
  {
    title: "What is stored on your device",
    paragraphs: [
      "Study uses no cookies and no analytics or tracking. It stores on your device only what it needs to work: your sign-in (a token), your settings, and a copy of your data so the app opens quickly and works offline. Logging out removes them.",
    ],
  },
  {
    title: "Security",
    paragraphs: [
      "Connections are encrypted, passwords are hashed, every request checks that the data belongs to the person asking, and limits stop misuse. No system is perfectly safe: if something happens that puts your data at risk, the operator will tell you and, where the law requires it, the supervisory authority.",
    ],
  },
  {
    title: "Changes",
    paragraphs: [
      "If this policy changes in a way that matters, you'll be asked to read it again when you next open Study. The date at the top says when it last changed.",
    ],
  },
];

const termsSections: LegalSection[] = [
  {
    title: "The agreement",
    paragraphs: [
      "These terms are the agreement between you and the person who runs Study (the operator, named below). By creating an account you agree to them. Study is free.",
    ],
  },
  {
    title: "Your account",
    items: [
      "You need a referral code or a class invite to sign up. You must be 16 or older, or have a parent's or guardian's consent.",
      "Keep your password to yourself. You are responsible for what is done with your account.",
      "One account per person. Don't sell, lend or hand out accounts or codes.",
    ],
  },
  {
    title: "Your content",
    items: [
      "What you create stays yours. You allow Study to store it, show it to you and the people you share it with, and send it to the AI provider when you use an AI feature, only to provide the app.",
      "Add only what you have the right to use. Don't upload other people's personal data without their permission, or material that infringes copyright.",
      "When you share a note or a test, you decide who sees it, and you are responsible for what you share. You can stop sharing at any time.",
    ],
  },
  {
    title: "Fair use",
    paragraphs: ["Don't use Study to:"],
    items: [
      "break the law, or upload anything illegal, hateful, violent or sexual;",
      "harass, bully or impersonate anyone, including in classes and shared notes;",
      "attack, overload or probe the service, get around its limits, or reach data that isn't yours;",
      "send spam, or run automated scripts against it.",
    ],
  },
  {
    title: "AI helpers",
    paragraphs: [
      "Summaries, explanations, quizzes, tests and marks written by AI can be wrong. Check the facts before you learn them, and don't rely on them for anything important. Each account has a daily AI allowance.",
    ],
  },
  {
    title: "Classes",
    paragraphs: [
      "A class admin can invite and remove people and set up groups. What you share with a class is seen by its members. The operator can suspend a class that breaks these terms.",
    ],
  },
  {
    title: "Limits and changes to the service",
    paragraphs: [
      "Study has limits (storage, notes, uploads, AI use) to keep it running for everyone. Study is provided as it is, without a guarantee that it will always be available or free of errors, and parts of it may change or end. Keep your own copy of anything important: Settings, Your data, Download my data.",
    ],
  },
  {
    title: "Suspension and ending",
    items: [
      "You can delete your account at any time in Settings. It is closed at once and deleted for good after 30 days; signing in before then restores it.",
      "The operator may suspend or close an account, or turn parts of Study off for everyone for a while, to stop misuse or protect the service. Where it's possible, you'll be told why.",
      "Accounts that look like they are being misused are suspended automatically (see the Privacy policy, Why). A person reviews every automatic suspension; write to the operator if you think it was a mistake.",
      "If Study is ever shut down, you'll be told in advance so you can download your data.",
    ],
  },
  {
    title: "Liability",
    paragraphs: [
      "As far as Slovak law allows, the operator is not liable for lost data, lost study time or decisions based on AI answers. Nothing in these terms limits liability that can't be limited by law, or your rights as a consumer.",
    ],
  },
  {
    title: "Changes to these terms",
    paragraphs: [
      "If these terms change in a way that matters, you'll be asked to agree to them again when you next open Study. If you don't agree, you can delete your account.",
    ],
  },
  {
    title: "Law",
    paragraphs: [
      "These terms are governed by Slovak law. Questions and complaints go to the operator first (below).",
    ],
  },
];

export const legal = {
  privacy: "Privacy policy",
  terms: "Terms of use",
  updated: (date: string) => `Last changed ${date}`,
  operatorTitle: "Who runs Study",
  operatorBody: "Study is run by a private individual, who is the controller of your personal data:",
  operatorContact: "Contact",
  back: "Back",
  privacySections,
  termsSections,
  // Signing up.
  acceptTerms: "I agree to the ",
  acceptTermsLink: "Terms of use",
  acceptTermsAnd: " and have read the ",
  acceptPrivacyLink: "Privacy policy",
  ageConfirm: "I am 16 or older, or my parent or guardian agrees.",
  // Existing accounts, once the terms change (components/legal/TermsGate.tsx).
  gateTitle: "Terms of use and privacy",
  gateBody: "The Terms of use and the Privacy policy are new. Read them, then agree to keep using Study.",
  gateTitleChanged: "Terms of use and privacy updated",
  gateBodyChanged: (date: string) => `The Terms of use and the Privacy policy were changed on ${date}. Read what is new, then agree to keep using Study.`,
  gateAgree: "Agree and continue",
  gateAgreeing: "Saving...",
  gateFailed: "Couldn't save. Try again.",
  gateLogOut: "Log out",
  // Settings, Your data.
  data: "Your data",
  dataDescription: "Download everything Study keeps about you, or delete your account.",
  download: "Download my data",
  downloading: "Preparing...",
  downloadFailed: "Couldn't download your data",
  downloadBody: "One file with everything Study keeps about you (files are listed by name; open them from your notes). Enter your password: it keeps someone who got into your session from taking everything. Once a day.",
  downloadConfirm: "Download",
  deletedTitle: "Your account is closed",
  deletedText: (date: string) => `It will be deleted for good on ${date}. Sign in before then if you change your mind.`,
  deleteAccount: "Delete account",
  deleteTitle: "Delete your account?",
  deleteBody: "You are signed out everywhere and your account is closed at once: notes and tests you shared stop opening for others. After 30 days it is deleted for good with everything in it (notes, files, tests, timetable, statistics); until then, signing in lets you restore it as it was. If you are a class admin, the next member becomes the admin then; a class with only you in it is deleted.",
  deletePassword: "Your password",
  deleteConfirm: "Delete my account",
  deleting: "Deleting...",
  deleteFailed: "Couldn't delete the account",
  cancel: "Cancel",
};
