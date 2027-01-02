// This document intentionally imports no React, router, translations, site
// images or fonts. Chrome can release the whole application before Android
// starts its camera activity, and only a reduced JPEG returns to the form.
import { canvasToJpeg, compressImageBlob, PHOTO_SOURCE_OPTIONS } from "../../lib/imageCompression";
import { readRegistrationDraft, readRegistrationImages, saveRegistrationDraft, saveRegistrationImages } from "./registration-draft";
import type { RegistrationImages } from "./registration-draft";
import { clearCameraAttempt, interruptedCameraAttempt, markCameraAttempt } from "./native-photo-state";

function element<T extends HTMLElement>(id: string) { return document.getElementById(id) as T; }
const native = element<HTMLInputElement>("native");
const gallery = element<HTMLInputElement>("gallery");
const back = element<HTMLAnchorElement>("back");
const error = element<HTMLParagraphElement>("error");
const status = element<HTMLParagraphElement>("status");
const recovery = element<HTMLButtonElement>("low-memory");
const choices = element<HTMLDivElement>("choices");
const camera = element<HTMLDivElement>("camera");
const video = element<HTMLVideoElement>("video");
const shutter = element<HTMLButtonElement>("shutter");
const cancel = element<HTMLButtonElement>("cancel");
const params = new URLSearchParams(location.search);
const draft = readRegistrationDraft(params.get("year") || "");
let images: RegistrationImages = { photo: null, rawPhoto: null, cinRectoImage: null, cinVersoImage: null, acteNaissanceImage: null };
let busy = false;
let leaving = false;
let stream: MediaStream | null = null;
let cameraRequest = 0;

function setBusy(value: boolean) {
  busy = value;
  native.disabled = gallery.disabled = recovery.disabled = cancel.disabled = value;
  shutter.disabled = value || !stream || video.readyState < 2;
}

function showError(message: string) {
  error.textContent = message;
  error.hidden = false;
  status.hidden = true;
  recovery.hidden = !window.isSecureContext || !navigator.mediaDevices?.getUserMedia;
}

function stopCamera() {
  cameraRequest++;
  const wasOpen = !!stream;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  shutter.disabled = true;
  camera.hidden = true;
  choices.hidden = false;
  if (wasOpen && !leaving) recovery.hidden = false;
}

async function prepare(file: Blob) {
  if (!draft || busy || leaving) return;
  setBusy(true);
  markCameraAttempt(draft.id, "processing");
  error.hidden = true;
  status.textContent = "Préparation de l’image…";
  status.hidden = false;
  try {
    // Never create a full-resolution preview/base64 string from the phone file.
    const source = await compressImageBlob(file, PHOTO_SOURCE_OPTIONS);
    if (leaving) return;
    const saved = await saveRegistrationImages(draft.id, { ...images, photo: null, rawPhoto: source });
    if (!saved) throw new Error("Impossible de conserver la photo sur ce téléphone. Autorisez le stockage du site puis réessayez.");
    saveRegistrationDraft({ ...draft, step: "photo-capture", updatedAt: Date.now() });
    clearCameraAttempt();
    leaving = true;
    location.replace("/admission/inscription");
  } catch (cause) {
    clearCameraAttempt();
    showError(cause instanceof Error ? cause.message : "Impossible de préparer la photo. Réessayez ou utilisez la galerie.");
  } finally { setBusy(false); }
}

for (const input of [native, gallery]) {
  const cancelled = () => {
    clearCameraAttempt();
    if (input === native) recovery.hidden = !window.isSecureContext || !navigator.mediaDevices?.getUserMedia;
  };
  input.addEventListener("click", () => {
    if (!draft) return;
    saveRegistrationDraft({ ...draft, updatedAt: Date.now() });
    markCameraAttempt(draft.id, "opening");
    error.hidden = true;
  });
  input.addEventListener("cancel", cancelled);
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.value = "";
    if (file) void prepare(file);
    else cancelled();
  });
}

recovery.addEventListener("click", async () => {
  if (busy) return;
  stopCamera();
  const request = cameraRequest;
  recovery.disabled = true;
  error.hidden = true;
  try {
    const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
      facingMode: "user", width: { ideal: 1600, max: 1920 },
      height: { ideal: 1200, max: 1440 }, frameRate: { ideal: 10, max: 15 },
    } });
    if (request !== cameraRequest || leaving || document.hidden) {
      opened.getTracks().forEach(track => track.stop());
      return;
    }
    stream = opened;
    video.srcObject = stream;
    choices.hidden = true;
    camera.hidden = false;
    recovery.hidden = true;
    await video.play();
    shutter.disabled = video.readyState < 2;
  } catch {
    stopCamera();
    showError("Autorisez l’accès à la caméra dans Chrome, ou choisissez une photo dans la galerie.");
  } finally { recovery.disabled = false; }
});
video.addEventListener("loadeddata", () => { shutter.disabled = busy || !stream; });
cancel.addEventListener("click", () => { stopCamera(); recovery.hidden = false; });
shutter.addEventListener("click", async () => {
  if (!stream || busy || !video.videoWidth || !video.videoHeight) return;
  setBusy(true);
  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("La caméra n’est pas prête. Réessayez.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();
    const photo = await canvasToJpeg(canvas, 0.95);
    canvas.width = canvas.height = 0;
    setBusy(false);
    await prepare(photo);
  } catch { showError("Impossible de prendre la photo. Réessayez ou utilisez la galerie."); }
  finally { canvas.width = canvas.height = 0; setBusy(false); }
});
window.addEventListener("pagehide", () => { leaving = true; stopCamera(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && stream) stopCamera(); });
window.addEventListener("pageshow", event => {
  if (event.persisted) location.reload();
});
back.addEventListener("click", event => {
  if (busy) { event.preventDefault(); return; }
  leaving = true;
  stopCamera();
  clearCameraAttempt();
  if (draft) saveRegistrationDraft({ ...draft, step: "bank-reference", updatedAt: Date.now() });
});

async function start() {
  if (!draft || draft.id !== params.get("draft") || draft.step !== "photo-capture") {
    status.textContent = "Reprenez votre inscription pour prendre la photo.";
    back.textContent = "Reprendre l’inscription";
    return;
  }
  element("portal").textContent = draft.selectedPortal?.nomPortail || "";
  if (draft.flow === "others") {
    element("stage").textContent = "Étape 3 sur 3";
    document.querySelector<HTMLElement>(".progress i:last-child")!.hidden = true;
  }
  const stored = await readRegistrationImages(draft.id);
  if (stored) images = stored;
  if (images.rawPhoto) {
    clearCameraAttempt();
    leaving = true;
    location.replace("/admission/inscription");
    return;
  }
  status.hidden = true;
  if (interruptedCameraAttempt(draft.id)) {
    showError("L’appareil photo a interrompu Chrome. Votre dossier est conservé. Réessayez en mode 12 Mpx ou utilisez la caméra à faible mémoire.");
  }
  setBusy(false);
}
void start();
