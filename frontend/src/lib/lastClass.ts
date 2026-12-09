// The class page last open (with its tab), per account: going back to Classes opens it again,
// until you leave it with its back button (then Classes shows the list, as before).

function key(userId: string) {
  return `study.lastClass.${userId}`;
}

export function rememberClass(userId: string, classId: string, search: string) {
  try {
    localStorage.setItem(key(userId), JSON.stringify({ classId, search }));
  } catch {
    // storage unavailable: Classes just shows the list
  }
}

export function lastClass(userId: string): { classId: string; search: string } | null {
  try {
    return JSON.parse(localStorage.getItem(key(userId)) ?? "null");
  } catch {
    return null;
  }
}

export function forgetClass(userId: string) {
  try {
    localStorage.removeItem(key(userId));
  } catch {
    // nothing to clear
  }
}
