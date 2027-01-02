import type { RegistrationFlow } from "./InscriptionChoices";
import { clearCameraAttempt } from "./native-photo-state";

export type InscriptionStep =
  | "selection" | "l1-form" | "others-form"
  | "others-portal-selection" | "portal-selection" | "bank-reference"
  | "photo-capture" | "identity-documents" | "student-info" | "success";

export interface L1StudentInfo {
  nomPrenom?: string | null;
  sexe?: string | null;
  dateNaissance?: string | null;
  lieuNaissance?: string | null;
  email?: string | null;
  tel?: string | null;
  cin?: string | null;
  dateDelivrance?: string | null;
  idEtudiant?: number;
  estBacEtranger?: boolean;
}

export interface EligiblePortal {
  idPortail: number;
  nomPortail: string;
  abbreviation: string;
  mention?: string;
  niveau?: string;
  idPreinscription: number;
  statut: string;
  idMpn?: number;
  nextCode?: string;
  Niveau?: string;
  estProfessionnalisant?: boolean;
  studentInfo?: L1StudentInfo;
}

export interface AuthorizedPortal extends EligiblePortal {
  idMpn: number;
  estRedoublant?: boolean;
  statusLibelle?: string;
}

export interface ReenrollmentData {
  idEtudiant: number;
  idMpn: number;
  codeRedoublement?: string;
}

export interface RegistrationDraft {
  id: string;
  academicYear: string;
  updatedAt: number;
  step: InscriptionStep;
  formStep: number;
  flow: RegistrationFlow;
  isForeignBac: boolean;
  receiptMode: "separate" | "combined";
  eligiblePortals: EligiblePortal[];
  authorizedPortals: AuthorizedPortal[];
  selectedPortal: EligiblePortal | null;
  l1Data: { baccNum: string; baccYear: string };
  othersData: { inscriptionNum: string };
  reenrollmentData: ReenrollmentData | null;
  hasNoCin: boolean;
  values: Record<string, string | undefined>;
}

export interface RegistrationImages {
  photo: string | null;
  // Blob avoids duplicating the camera JPEG as a large base64 string. Keep
  // strings readable for drafts made before this storage change.
  rawPhoto: Blob | string | null;
  cinRectoImage: string | null;
  cinVersoImage: string | null;
  acteNaissanceImage: string | null;
}

const DRAFT_KEY = "facsciences:inscription:v1";
const RECOVERY_KEY = "facsciences:inscription:recovery:v1";
const MAX_AGE = 4 * 60 * 60 * 1000;
const steps: InscriptionStep[] = [
  "selection", "l1-form", "others-form", "others-portal-selection",
  "portal-selection", "bank-reference", "photo-capture",
  "identity-documents", "student-info", "success",
];

export function isInscriptionStep(value: unknown): value is InscriptionStep {
  return steps.includes(value as InscriptionStep);
}

// Only the small text snapshot is synchronous. Photos stay out of sessionStorage
// and are written separately, so typing never serializes megabytes of images.
export function saveRegistrationDraft(draft: RegistrationDraft) {
  const snapshot = JSON.stringify(draft);
  let recoverable = false;
  try { sessionStorage.setItem(DRAFT_KEY, snapshot); } catch { /* Storage can be disabled. */ }
  // Android can destroy Chrome's activity while the native camera is open.
  // A new activity may have an empty sessionStorage, so keep the small text
  // snapshot on disk as well. Images are never written to localStorage.
  try { localStorage.setItem(RECOVERY_KEY, snapshot); recoverable = true; } catch { /* Storage can be disabled. */ }
  // A document navigation requires a backup that survives losing the tab.
  return recoverable;
}

export function readRegistrationDraft(academicYear: string): RegistrationDraft | null {
  try {
    let snapshot: string | null = null;
    try { snapshot = sessionStorage.getItem(DRAFT_KEY); } catch { /* Try the recovery snapshot. */ }
    if (!snapshot) {
      try { snapshot = localStorage.getItem(RECOVERY_KEY); } catch { /* Storage can be disabled. */ }
    }
    const draft: RegistrationDraft | null = JSON.parse(snapshot || "null");
    if (!draft) return null;
    if (typeof draft.id !== "string" || draft.academicYear !== academicYear ||
        !Number.isFinite(draft.updatedAt) || Date.now() - draft.updatedAt > MAX_AGE ||
        !isInscriptionStep(draft.step) || draft.step === "selection" || draft.step === "success" ||
        !Number.isInteger(draft.formStep) || draft.formStep < 0 || draft.formStep > 3 ||
        !["l1", "others"].includes(draft.flow) ||
        !Array.isArray(draft.eligiblePortals) || !Array.isArray(draft.authorizedPortals) ||
        !draft.l1Data || !draft.othersData || !draft.values ||
        Object.values(draft.values).some(value => typeof value !== "string") ||
        (!["l1-form", "others-form", "portal-selection", "others-portal-selection"].includes(draft.step) &&
          (!draft.selectedPortal || typeof draft.selectedPortal.nomPortail !== "string"))) {
      clearRegistrationDraft(typeof draft.id === "string" ? draft.id : undefined);
      return null;
    }
    // Restore the tab snapshot before the form or the capture page checkpoints it.
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* Recovery still works. */ }
    return draft;
  } catch {
    clearRegistrationDraft();
    return null;
  }
}

interface StoredImages { id: string; updatedAt: number; images: RegistrationImages }
let database: Promise<IDBDatabase | null> | undefined;

function imageDatabase() {
  database ??= new Promise<IDBDatabase | null>(resolve => {
    try {
      const request = indexedDB.open("facsciences-inscription", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("images", { keyPath: "id" });
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        // Expire abandoned images, including those from closed tabs.
        const transaction = db.transaction("images", "readwrite");
        const cursor = transaction.objectStore("images").openCursor();
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          if (Date.now() - (cursor.result.value as StoredImages).updatedAt > MAX_AGE) cursor.result.delete();
          cursor.result.continue();
        };
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return database;
}

export async function readRegistrationImages(id: string): Promise<RegistrationImages | null> {
  const db = await imageDatabase();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const request = db.transaction("images").objectStore("images").get(id);
      request.onsuccess = () => {
        const record = request.result as StoredImages | undefined;
        resolve(record && Date.now() - record.updatedAt <= MAX_AGE ? record.images : null);
      };
      request.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function saveRegistrationImages(id: string, images: RegistrationImages) {
  const db = await imageDatabase();
  if (!db) return false;
  return new Promise<boolean>(resolve => {
    try {
      const transaction = db.transaction("images", "readwrite");
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = transaction.onabort = () => resolve(false);
      transaction.objectStore("images").put({ id, updatedAt: Date.now(), images } satisfies StoredImages);
    } catch { resolve(false); }
  });
}

export function clearRegistrationDraft(id?: string) {
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* Storage can be disabled. */ }
  try {
    const recovery = localStorage.getItem(RECOVERY_KEY);
    if (!id || (recovery && JSON.parse(recovery).id === id)) localStorage.removeItem(RECOVERY_KEY);
  } catch { /* Storage can be disabled. */ }
  clearCameraAttempt();
  if (id) void imageDatabase().then(db => {
    try { db?.transaction("images", "readwrite").objectStore("images").delete(id); } catch { /* Best effort cleanup. */ }
  });
}
