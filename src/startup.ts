// This entry stays small so the HTML remains visible while React and CSS load.
const retryKey = "facsciences:asset-retry";
const version = new URL(import.meta.url).pathname;
let recovering = false;
let interacted = false;

for (const name of ["pointerdown", "keydown", "input", "submit"]) {
  window.addEventListener(
    name,
    () => {
      interacted = true;
    },
    { once: true, capture: true },
  );
}

window.addEventListener("vite:preloadError", (event) => {
  // Retry once per build and tab, before any form interaction. Never reload
  // repeatedly when offline or interrupt a form the visitor is filling in.
  if (recovering) {
    event.preventDefault();
    return;
  }
  if (interacted) return;
  try {
    if (sessionStorage.getItem(retryKey) === version) return;
    sessionStorage.setItem(retryKey, version);
  } catch {
    return;
  }
  recovering = true;
  event.preventDefault();
  window.location.reload();
});

void import("./main").catch(() => {
  if (recovering) return;
  const root = document.getElementById("root");
  if (!root) return;
  const main = document.createElement("main");
  main.className = "site-startup";
  main.setAttribute("role", "alert");
  const message = document.createElement("p");
  message.textContent = "Le site n’a pas pu se charger.";
  const retry = document.createElement("button");
  retry.textContent = "Réessayer";
  retry.addEventListener("click", () => window.location.reload());
  main.append(message, retry);
  root.replaceChildren(main);
});
