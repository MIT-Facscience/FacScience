const KEY = "facsciences:inscription:camera:v1";
// Clean up attempts left by the previous native-camera flow.
export function clearCameraAttempt() {
  try { sessionStorage.removeItem(KEY); } catch { /* Best effort. */ }
  try { localStorage.removeItem(KEY); } catch { /* Best effort. */ }
}
