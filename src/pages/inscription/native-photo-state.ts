const KEY = "facsciences:inscription:camera:v1";
const MAX_AGE = 4 * 60 * 60 * 1000;
export type CameraPhase = "opening" | "processing";

export function markCameraAttempt(id: string, phase: CameraPhase) {
  const value = JSON.stringify({ id, phase, updatedAt: Date.now() });
  try { sessionStorage.setItem(KEY, value); } catch { /* Best effort. */ }
  try { localStorage.setItem(KEY, value); } catch { /* Survive a new Chrome activity. */ }
}

export function interruptedCameraAttempt(id: string): boolean {
  for (const name of ["sessionStorage", "localStorage"] as const) {
    try {
      const attempt = JSON.parse(window[name].getItem(KEY) || "null");
      if (attempt?.id === id && Number.isFinite(attempt.updatedAt) && Date.now() - attempt.updatedAt < MAX_AGE) return true;
    } catch { /* Storage can be disabled. */ }
  }
  return false;
}

export function clearCameraAttempt() {
  try { sessionStorage.removeItem(KEY); } catch { /* Best effort. */ }
  try { localStorage.removeItem(KEY); } catch { /* Best effort. */ }
}

export function nativePhotoUrl(id: string, academicYear: string) {
  const url = new URL("/registration-photo.html", window.location.origin);
  url.searchParams.set("draft", id);
  url.searchParams.set("year", academicYear);
  return url.href;
}
