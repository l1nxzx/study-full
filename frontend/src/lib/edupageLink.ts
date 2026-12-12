/** An EduPage calendar link as EduPage gives it ("https://school.edupage.org/webcal?..."), with or without webcal://. */
export function looksLikeEdupageLink(value: string) {
  const v = value.trim();
  const withScheme = /^[a-z]+:\/\//i.test(v) ? v.replace(/^webcal:\/\//i, "https://") : `https://${v}`;
  try {
    const url = new URL(withScheme);
    return /(^|\.)edupage\.org$/i.test(url.hostname) && /webcal|ical|ics/i.test(url.pathname + url.search);
  } catch {
    return false;
  }
}
