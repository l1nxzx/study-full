import type { Messages } from "../en";
import type { LegalSection } from "../en/legal";

const privacySections: LegalSection[] = [
  {
    title: "Čoho sa to týka",
    paragraphs: [
      "Study je bezplatná aplikácia na učenie pre študentov: poznámky, rozvrh hodín, úlohy a skúšky, testy a pomocníci s AI. Tieto zásady vysvetľujú, aké osobné údaje Study uchováva, prečo, kto ďalší s nimi pracuje a čo s tým môžeš urobiť. Riadia sa všeobecným nariadením EÚ o ochrane údajov (GDPR) a zákonom č. 18/2018 Z. z. o ochrane osobných údajov.",
    ],
  },
  {
    title: "Čo Study uchováva",
    items: [
      "Tvoj účet: e-mail, heslo (uložené iba ako jednosmerný odtlačok, nedá sa prečítať), meno, ak ho zadáš, tvoje nastavenia (jazyk, písma, téma) a kedy si súhlasil s týmito podmienkami.",
      "Čo vytvoríš: poznámky a ich staršie verzie, súbory a obrázky v poznámkach, predmety, úlohy, skúšky, testy aj tvoje odpovede a výsledky, kvízy, kartičky a konverzácie s asistentom.",
      "Tvoj rozvrh hodín: súkromný odkaz na kalendár z EduPage, ktorý pridáš, a hodiny, zmeny a udalosti, ktoré sa z neho načítajú.",
      "Čas učenia: koľko sa učíš podľa dní, predmetov a poznámok, aby sa ti dali ukázať štatistiky.",
      "Triedy a zdieľanie: v ktorých triedach si a tvoje odpovede na otázky triedy o skupinách; s kým zdieľaš poznámky a testy a ich e-mailové adresy.",
      "Používanie AI: koľko z denného limitu AI si už použil. Text, ktorý pošleš pomocníkovi s AI, sa spracuje, aby vznikla odpoveď; posledné odpovede si server krátko pamätá, aby sa tá istá požiadavka neplatila dvakrát.",
      "Zariadenia a adresy, na ochranu účtov a proti zneužitiu: náhodný identifikátor, ktorý si aplikácia uchováva v každom tvojom zariadení, prehliadač a systém (User-Agent), časové pásmo, veľkosť obrazovky a jazyk zariadenia, IP adresy, z ktorých Study používaš, a kedy sa objavili prvý a naposledy; ako a odkiaľ si sa zaregistroval a naposledy prihlásil (zariadenie, časové pásmo, IP adresa a krajina, ktorú označuje).",
      "Žiadosti o podporu: čo pošleš cez kontaktný formulár (tvoj e-mail, správa a údaje o účte, ktoré sa rozhodneš uviesť: e-mail, s ktorým si sa registroval, zariadenie, krajina, mesiac a rok), čas a to, čo aplikácia vie o zariadení, z ktorého si ju poslal (IP adresa, krajina, ktorú označuje, prehliadač a systém, časové pásmo, veľkosť obrazovky, jazyk a náhodný identifikátor zariadenia), a tvoj účet, ak si bol prihlásený.",
      "Odkazy na obnovu hesla: keď ti prevádzkovateľ vytvorí odkaz na výber nového hesla, uchová sa jeho jednosmerný odtlačok, kedy vznikol, kedy vyprší a kedy bol použitý. Samotný odkaz sa neuchováva.",
      "Bezpečnostné záznamy: keď niečo vyzerá ako zneužitie (dosiahnuté limity, odmietnuté alebo zakázané požiadavky, veľa neúspešných prihlásení, chyby servera), čas, tvoj účet alebo e-mail, IP adresa a požadovaná adresa. Po 30 dňoch sa vymažú.",
      "Skóre rizika každého účtu: body z bezpečnostných pravidiel vyššie, každý deň sa znížia na polovicu.",
      "História účtu pre prevádzkovateľa: registrácia, prihlásenia aj neúspešné, zmeny hesla, stiahnutia údajov, žiadosti o vymazanie, súhlas s podmienkami a nové zariadenia, s časom, adresou a zariadením. Uchováva sa rok.",
    ],
  },
  {
    title: "Prečo a na akom právnom základe",
    items: [
      "Aby fungovala aplikácia, do ktorej si sa zaregistroval: účet, poznámky, rozvrh, testy, štatistiky, zdieľanie a triedy (článok 6 ods. 1 písm. b) GDPR, plnenie dohody v podmienkach používania).",
      "Aby bolo Study bezpečné a fungovalo: limity, bezpečnostné záznamy a upozornenia prevádzkovateľovi na možné zneužitie (článok 6 ods. 1 písm. f), oprávnený záujem chrániť službu a jej používateľov).",
      "Aby sme mohli odpovedať na žiadosti, ktoré pošleš podpore, a overiť, že účet patrí človeku, ktorý o pomoc s ním žiada: to, čo nám napíšeš, a údaje odoslané so žiadosťou sa porovnajú s tým, čo sa zaznamenalo pri vytvorení účtu, a odkaz na obnovu hesla sa vytvorí, len keď to sedí, aby účet nezískal niekto, komu nepatrí (článok 6 ods. 1 písm. f), oprávnený záujem odpovedať ľuďom a chrániť účty).",
      "Automatické pozastavenie: keď skóre rizika účtu prekročí stanovenú hranicu (napríklad opakovaným prekračovaním limitov, hádaním cudzích údajov alebo používaním z mnohých zariadení naraz), účet sa automaticky pozastaví, aby sa zabránilo ďalšej škode, a prevádzkovateľ dostane hneď upozornenie. Potom ho posúdi človek. Ak si myslíš, že ide o omyl, napíš prevádzkovateľovi (nižšie): môžeš to vysvetliť a rozhodnutie posúdi človek (článok 22 ods. 3 GDPR).",
      "Study nezobrazuje reklamy, nepredáva údaje a nevytvára profily na marketing. Hodnotenie testov od AI je iba pomôcka na učenie.",
    ],
  },
  {
    title: "Kto ďalší pracuje s tvojimi údajmi",
    paragraphs: [
      "Study na svoju prevádzku používa týchto poskytovateľov. Údaje spracúvajú iba v mene prevádzkovateľa, podľa svojich podmienok spracúvania údajov:",
    ],
    items: [
      "Google (Firebase: databáza Firestore a Cloud Storage): ukladá tvoj účet a všetko, čo vytvoríš.",
      "Render: prevádzkuje server, s ktorým aplikácia komunikuje.",
      "Netlify: doručuje stránky aplikácie do prehliadača. Pri prvej návšteve podľa IP adresy zistí krajinu, aby vybral jazyk; Study si adresu neuchováva.",
      "OpenAI: keď použiješ funkciu s AI (zhrnutia, vysvetlenia, kvízy, kartičky, chat, prepisovanie, písanie a hodnotenie testov), text potrebný na túto požiadavku sa pošle do OpenAI. Podľa podmienok API OpenAI sa nepoužíva na trénovanie ich modelov a uchováva sa najviac 30 dní na odhaľovanie zneužitia.",
      "Služba na upozornenia, ktorú si zvolí prevádzkovateľ (napríklad chatovacia aplikácia), môže dostávať bezpečnostné upozornenia, v ktorých môže byť e-mail účtu a čo sa stalo.",
      "Niektorí z týchto poskytovateľov sú v Spojených štátoch. Prenos mimo EÚ pokrýva rámec ochrany údajov EÚ – USA (Data Privacy Framework) alebo štandardné zmluvné doložky Európskej komisie.",
      "Ľudia, ktorých si vyberieš: spolužiaci a ďalší, s ktorými zdieľaš poznámky alebo testy, vidia, čo zdieľaš, a členovia tvojich tried vidia tvoje meno. Tvoj e-mail vidí iba správca triedy.",
    ],
  },
  {
    title: "Ako dlho sa uchovávajú",
    items: [
      "Všetko v tvojom účte sa uchováva, kým to nevymažeš alebo nevymažeš účet.",
      "Vymazanie účtu ho hneď zruší (odhlásiš sa a čo si zdieľal, sa ostatným prestane otvárať). Natrvalo sa vymaže o 30 dní; dovtedy ho môžeš obnoviť prihlásením.",
      "Zálohy databázy sa uchovávajú 31 dní, takže vymazaný účet alebo poznámka z nich zmizne najneskôr 31 dní po natrvalom vymazaní. Zálohy slúžia iba na obnovu po poruche.",
      "Zariadenia a adresy: 90 dní od chvíle, keď sa objavili naposledy. Bezpečnostné záznamy: 30 dní. Skóre rizika sa každý deň zníži na polovicu a zaniká s účtom.",
      "Žiadosti o podporu: do roka po ich uzavretí, potom sa vymažú. Žiadosti poslané počas prihlásenia sa vymažú aj spolu s účtom. Záznamy o odkazoch na obnovu hesla: 30 dní po vypršaní odkazu.",
      "Záznam o dianí v triede (že niekto do triedy vstúpil alebo z nej odišiel) a záznam o použití pozývacieho kódu sa uchovávajú, kým trieda alebo kód existuje, aby ich správcovia videli, kto sa pridal.",
    ],
  },
  {
    title: "Tvoje práva",
    paragraphs: ["Kedykoľvek môžeš:"],
    items: [
      "Pozrieť si a stiahnuť všetko, čo o tebe Study uchováva: Nastavenia, Tvoje údaje, Stiahnuť moje údaje (články 15 a 20 GDPR).",
      "Opraviť ich: meno, poznámky a všetko ostatné zmeníš priamo v aplikácii; o to, čo nezmeníš sám, napíš prevádzkovateľovi (článok 16).",
      "Vymazať účet a všetky svoje údaje: Nastavenia, Tvoje údaje, Vymazať účet (článok 17). Hneď sa zruší a natrvalo sa vymaže po 30 dňoch.",
      "Požiadať o obmedzenie spracúvania alebo namietať proti spracúvaniu na základe oprávneného záujmu (články 18 a 21).",
      "Podať sťažnosť Úradu na ochranu osobných údajov Slovenskej republiky (Hraničná 12, 820 07 Bratislava 27, dataprotection.gov.sk) alebo dozornému orgánu vo svojej krajine EÚ.",
      "Napísať prevádzkovateľovi (nižšie) o čomkoľvek z toho. Odpoveď dostaneš do jedného mesiaca.",
    ],
  },
  {
    title: "Vek",
    paragraphs: [
      "Účet si môžeš vytvoriť sám od 16 rokov. Ak si mladší, musí s tým najprv súhlasiť rodič alebo zákonný zástupca (článok 8 GDPR, vek podľa slovenského zákona).",
    ],
  },
  {
    title: "Čo sa ukladá v tvojom zariadení",
    paragraphs: [
      "Study nepoužíva cookies ani analytiku či sledovanie. V tvojom zariadení ukladá iba to, čo potrebuje na fungovanie: prihlásenie (token), nastavenia a kópiu tvojich údajov, aby sa aplikácia otvárala rýchlo a fungovala aj offline. Odhlásenie ich odstráni.",
    ],
  },
  {
    title: "Bezpečnosť",
    paragraphs: [
      "Spojenie je šifrované, heslá sú uložené ako odtlačky, každá požiadavka overuje, že údaje patria tomu, kto sa pýta, a limity bránia zneužitiu. Žiadny systém nie je dokonale bezpečný: ak sa stane niečo, čo ohrozí tvoje údaje, prevádzkovateľ ti to oznámi a tam, kde to zákon vyžaduje, aj dozornému orgánu.",
    ],
  },
  {
    title: "Zmeny",
    paragraphs: [
      "Ak sa tieto zásady podstatne zmenia, pri ďalšom otvorení Study ťa požiadame, aby si si ich znova prečítal. Dátum hore hovorí, kedy sa naposledy zmenili.",
    ],
  },
];

const termsSections: LegalSection[] = [
  {
    title: "Dohoda",
    paragraphs: [
      "Tieto podmienky sú dohoda medzi tebou a osobou, ktorá Study prevádzkuje (prevádzkovateľ, uvedený nižšie). Vytvorením účtu s nimi súhlasíš. Study je bezplatné.",
    ],
  },
  {
    title: "Tvoj účet",
    items: [
      "Na registráciu potrebuješ pozývací kód alebo pozvánku do triedy. Musíš mať aspoň 16 rokov alebo súhlas rodiča či zákonného zástupcu.",
      "Heslo si nechaj pre seba. Za to, čo sa s tvojím účtom robí, zodpovedáš ty.",
      "Jeden účet na osobu. Účty ani kódy nepredávaj, nepožičiavaj a nerozdávaj.",
    ],
  },
  {
    title: "Tvoj obsah",
    items: [
      "Čo vytvoríš, zostáva tvoje. Dovoľuješ Study, aby to uchovávalo, ukazovalo tebe a ľuďom, s ktorými to zdieľaš, a posielalo poskytovateľovi AI, keď použiješ funkciu s AI, a to iba na prevádzku aplikácie.",
      "Pridávaj iba to, čo môžeš používať. Nenahrávaj osobné údaje iných bez ich súhlasu ani materiály, ktoré porušujú autorské práva.",
      "Keď zdieľaš poznámku alebo test, rozhoduješ, kto ich uvidí, a za to, čo zdieľaš, zodpovedáš. Zdieľanie môžeš kedykoľvek zrušiť.",
    ],
  },
  {
    title: "Férové používanie",
    paragraphs: ["Study nepoužívaj na to, aby si:"],
    items: [
      "porušoval zákon alebo nahrával čokoľvek nezákonné, nenávistné, násilné či sexuálne;",
      "obťažoval, šikanoval alebo sa vydával za niekoho iného, aj v triedach a zdieľaných poznámkach;",
      "útočil na službu, preťažoval ju alebo skúšal jej slabiny, obchádzal jej limity alebo sa dostával k údajom, ktoré nie sú tvoje;",
      "posielal spam alebo proti nej spúšťal automatické skripty.",
    ],
  },
  {
    title: "Pomocníci s AI",
    paragraphs: [
      "Zhrnutia, vysvetlenia, kvízy, testy a hodnotenie od AI môžu byť nesprávne. Fakty si over skôr, než sa ich naučíš, a pri ničom dôležitom sa na ne nespoliehaj. Každý účet má denný limit AI.",
    ],
  },
  {
    title: "Triedy",
    paragraphs: [
      "Správca triedy môže pozývať a odoberať ľudí a nastavovať skupiny. Čo zdieľaš s triedou, vidia jej členovia. Prevádzkovateľ môže pozastaviť triedu, ktorá porušuje tieto podmienky.",
    ],
  },
  {
    title: "Limity a zmeny služby",
    paragraphs: [
      "Study má limity (úložisko, poznámky, nahrávanie, AI), aby fungovalo pre všetkých. Study sa poskytuje tak, ako je, bez záruky, že bude vždy dostupné alebo bez chýb, a jeho časti sa môžu zmeniť alebo skončiť. Všetko dôležité si uchovaj aj sám: Nastavenia, Tvoje údaje, Stiahnuť moje údaje.",
    ],
  },
  {
    title: "Pozastavenie a ukončenie",
    items: [
      "Účet môžeš kedykoľvek vymazať v Nastaveniach. Hneď sa zruší a natrvalo sa vymaže po 30 dňoch; prihlásením ho dovtedy obnovíš.",
      "Prevádzkovateľ môže pozastaviť alebo zrušiť účet alebo na chvíľu vypnúť časti Study pre všetkých, aby zastavil zneužitie alebo ochránil službu. Ak to bude možné, dozvieš sa prečo.",
      "Účty, ktoré vyzerajú ako zneužívané, sa pozastavujú automaticky (pozri zásady ochrany osobných údajov, Prečo). Každé automatické pozastavenie posúdi človek; ak si myslíš, že ide o omyl, napíš prevádzkovateľovi.",
      "Ak by sa Study malo ukončiť, dozvieš sa to vopred, aby si si mohol stiahnuť svoje údaje.",
    ],
  },
  {
    title: "Zodpovednosť",
    paragraphs: [
      "V rozsahu, ktorý slovenské právo dovoľuje, prevádzkovateľ nezodpovedá za stratené údaje, stratený čas učenia ani rozhodnutia na základe odpovedí AI. Nič v týchto podmienkach neobmedzuje zodpovednosť, ktorú zákon obmedziť nedovoľuje, ani tvoje práva spotrebiteľa.",
    ],
  },
  {
    title: "Zmeny podmienok",
    paragraphs: [
      "Ak sa tieto podmienky podstatne zmenia, pri ďalšom otvorení Study ťa požiadame, aby si s nimi znova súhlasil. Ak nesúhlasíš, môžeš si účet vymazať.",
    ],
  },
  {
    title: "Rozhodné právo",
    paragraphs: [
      "Tieto podmienky sa riadia slovenským právom. Otázky a sťažnosti adresuj najprv prevádzkovateľovi (nižšie).",
    ],
  },
];

export const legal: Messages["legal"] = {
  privacy: "Ochrana osobných údajov",
  terms: "Podmienky používania",
  updated: (date: string) => `Naposledy zmenené ${date}`,
  operatorTitle: "Kto prevádzkuje Study",
  operatorBody: "Study prevádzkuje súkromná osoba, ktorá je prevádzkovateľom tvojich osobných údajov:",
  operatorContact: "Kontakt",
  back: "Späť",
  privacySections,
  termsSections,
  acceptTerms: "Súhlasím s ",
  acceptTermsLink: "podmienkami používania",
  acceptTermsAnd: " a prečítal(a) som si ",
  acceptPrivacyLink: "zásady ochrany osobných údajov",
  ageConfirm: "Mám aspoň 16 rokov alebo s tým súhlasí môj rodič či zákonný zástupca.",
  gateTitle: "Podmienky používania a súkromie",
  gateBody: "Podmienky používania a zásady ochrany osobných údajov sú nové. Prečítaj si ich a súhlas, aby si mohol Study používať ďalej.",
  gateTitleChanged: "Podmienky používania a súkromie sa zmenili",
  gateBodyChanged: (date: string) => `Podmienky používania a zásady ochrany osobných údajov sa zmenili ${date}. Prečítaj si, čo je nové, a súhlas, aby si mohol Study používať ďalej.`,
  gateAgree: "Súhlasím a pokračovať",
  gateAgreeing: "Ukladá sa...",
  gateFailed: "Nepodarilo sa uložiť. Skús to znova.",
  gateLogOut: "Odhlásiť sa",
  data: "Tvoje údaje",
  dataDescription: "Stiahni si všetko, čo o tebe Study uchováva, alebo vymaž svoj účet.",
  download: "Stiahnuť moje údaje",
  downloading: "Pripravuje sa...",
  downloadFailed: "Údaje sa nepodarilo stiahnuť",
  downloadBody: "Jeden súbor so všetkým, čo o tebe Study uchováva (súbory sú uvedené podľa názvu, otvoríš ich z poznámok). Zadaj heslo: nikto, kto by sa dostal k tvojmu prihláseniu, si tak nezoberie všetko naraz. Raz za deň.",
  downloadConfirm: "Stiahnuť",
  deletedTitle: "Tvoj účet je zrušený",
  deletedText: (date: string) => `Natrvalo sa vymaže ${date}. Ak si to rozmyslíš, prihlás sa skôr.`,
  deleteAccount: "Vymazať účet",
  deleteTitle: "Vymazať tvoj účet?",
  deleteBody: "Odhlásiš sa všade a účet sa hneď zruší: poznámky a testy, ktoré si zdieľal, sa ostatným prestanú otvárať. Po 30 dňoch sa natrvalo vymaže so všetkým, čo v ňom je (poznámky, súbory, testy, rozvrh, štatistiky); dovtedy ho prihlásením obnovíš tak, ako bol. Ak si správca triedy, správcom sa potom stane ďalší člen; trieda, v ktorej si sám, sa vymaže.",
  deletePassword: "Tvoje heslo",
  deleteConfirm: "Vymazať môj účet",
  deleting: "Maže sa...",
  deleteFailed: "Účet sa nepodarilo vymazať",
  cancel: "Zrušiť",
};
