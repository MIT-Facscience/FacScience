import React, { useState } from "react";
import { Link } from "react-router-dom";
import { motion, useAnimationControls, useReducedMotion } from "framer-motion";
import { Fade } from "@/components/animate-ui/primitives/effects/fade";
import {
  RefreshCcw,
  ChevronLeft,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Camera,
  Image as ImageIcon,
  Maximize2,
} from "lucide-react";
import Webcam from "react-webcam";
import Cropper, { type Area } from "react-easy-crop";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Loader } from "@/components/ui/loader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { canvasToJpeg, compressImage, compressImageBlob, PHOTO_SOURCE_OPTIONS } from "@/lib/imageCompression";
import getCroppedImg from "@/lib/imageUtils";
import { toast } from "sonner";
import { BACKEND_ADMIN_URL } from "@/lib/api";
import { useIsMobile } from "@/components/ui/use-mobile";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  InscriptionChoices,
  type RegistrationFlow,
} from "./InscriptionChoices";
import { periodLabel, type RegistrationPeriods } from "./registration-periods";
import {
  clearRegistrationDraft, isInscriptionStep, readRegistrationImages,
  saveRegistrationDraft, saveRegistrationImages,
} from "./registration-draft";
import type {
  AuthorizedPortal, EligiblePortal, InscriptionStep, L1StudentInfo,
  ReenrollmentData, RegistrationDraft,
} from "./registration-draft";

const studentSchema = z
  .object({
    nom: z.string().min(2, "Le nom est requis"),
    prenom: z.string().optional(),
    sexe: z.string().min(1, "Le sexe est requis"),
    dateNaissance: z.string().min(1, "La date de naissance est obligatoire"),
    lieuNaissance: z.string().min(2, "Le lieu de naissance est requis"),

    cin: z
      .string()
      .min(10, "Numéro CIN invalide")
      .max(20, "Numéro CIN invalide")
      .optional()
      .or(z.literal("")),
    dateDelivrance: z.string().optional(),

    adresse: z.string().min(5, "L'adresse est requise"),
    telephone: z.string().min(10, "Numéro de téléphone invalide"),
    email: z.string().email("Email invalide").optional().or(z.literal("")),
    referenceAdmin: z
      .string()
      .max(20, "La référence ne peut pas dépasser 20 caractères")
      .optional(),
    referencePedago: z
      .string()
      .max(20, "La référence ne peut pas dépasser 20 caractères")
      .optional(),
    referenceMixte: z
      .string()
      .max(20, "La référence ne peut pas dépasser 20 caractères")
      .optional(),
    referenceBancaire: z.string().optional(), // Keep for legacy if needed, or remove
  });

type StudentFormValues = z.infer<typeof studentSchema>;

interface L1Verification {
  portals: EligiblePortal[];
  studentInfo?: L1StudentInfo;
}

const formSteps: {
  id: string;
  title: string;
  fields: (keyof StudentFormValues)[];
}[] = [
  { id: "identity", title: "Identité", fields: ["nom", "prenom", "sexe"] },
  {
    id: "birth_location",
    title: "Naissance et adresse",
    fields: ["dateNaissance", "lieuNaissance", "adresse"],
  },
  { id: "cin", title: "Carte d’identité", fields: ["cin", "dateDelivrance"] },
  { id: "contact", title: "Contact", fields: ["telephone", "email"] },
];

export default function InscriptionForm({
  academicYear,
  initialFlow,
  initialDraft,
  onCompletionChange,
  periods,
}: {
  academicYear: string;
  initialFlow: RegistrationFlow;
  initialDraft: RegistrationDraft | null;
  onCompletionChange: (isComplete: boolean) => void;
  periods: RegistrationPeriods;
}) {
  const startYear = Number(academicYear.split("-")[0]);
  const previousAcademicYear = `${startYear - 1}-${startYear}`;
  const [step, setStep] = useState<InscriptionStep>(
    initialDraft?.step ?? (initialFlow === "others" ? "others-form" : "l1-form"),
  );
  const draftId = React.useRef(initialDraft?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const [isRestoring, setIsRestoring] = useState(!!initialDraft);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = React.useRef(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const processingImageRef = React.useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [flow, setFlow] = useState<RegistrationFlow | null>(initialFlow);
  const [isForeignBac, setIsForeignBac] = useState(initialDraft?.isForeignBac ?? false);
  const [receiptMode, setReceiptMode] = useState<"separate" | "combined">(initialDraft?.receiptMode ?? "separate");
  const [eligiblePortals, setEligiblePortals] = useState<EligiblePortal[]>(initialDraft?.eligiblePortals ?? []);
  const [authorizedPortals, setAuthorizedPortals] = useState<
    AuthorizedPortal[]
  >(initialDraft?.authorizedPortals ?? []);
  const [selectedPortal, setSelectedPortal] = useState<EligiblePortal | null>(
    initialDraft?.selectedPortal ?? null,
  );
  const [photo, setPhoto] = useState<string | null>(null); // Final cropped photo
  const [rawPhoto, setRawPhoto] = useState<Blob | string | null>(null);
  const [rawPhotoUrl, setRawPhotoUrl] = useState<string | null>(null);
  React.useEffect(() => {
    if (!rawPhoto || typeof rawPhoto === "string") {
      setRawPhotoUrl(rawPhoto);
      return;
    }
    const url = URL.createObjectURL(rawPhoto);
    setRawPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [rawPhoto]);
  const [enrollmentResult, setEnrollmentResult] = useState<{
    numInscription: string;
    nomPortail?: string;
    statut?: string;
    niveau?: string;
    nom?: string;
    prenom?: string;
  } | null>(null);

  // Identity document state
  const [cinRectoImage, setCinRectoImage] = useState<string | null>(null);
  const [cinVersoImage, setCinVersoImage] = useState<string | null>(null);
  const [acteNaissanceImage, setActeNaissanceImage] = useState<string | null>(
    null,
  );
  const [hasNoCin, setHasNoCin] = useState(initialDraft?.hasNoCin ?? false);

  // Crop state
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const cropImageRef = React.useRef<React.RefObject<HTMLImageElement> | null>(null);
  const [mode, setMode] = useState<"choice" | "camera" | "crop">("choice");

  const [cameraError, setCameraError] = useState<boolean | string>(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [nativeCameraAttempted, setNativeCameraAttempted] = useState(initialDraft?.step === "photo-capture");
  const webcamRef = React.useRef<Webcam>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);

  const isMobile = useIsMobile();

  // Form states
  const [l1Data, setL1Data] = useState(initialDraft?.l1Data ?? { baccNum: "", baccYear: "" });
  const [othersData, setOthersData] = useState(initialDraft?.othersData ?? { inscriptionNum: "" });
  const [reenrollmentData, setReenrollmentData] = useState<ReenrollmentData | null>(initialDraft?.reenrollmentData ?? null);

  // Multi-step form state
  const [formStep, setFormStep] = useState(initialDraft?.formStep ?? 0);
  const scrollAreaRef = React.useRef<HTMLDivElement>(null);
  const isNavigatingBack = React.useRef(false);
  const currentStepRef = React.useRef<InscriptionStep>(step);
  const currentFormStepRef = React.useRef(formStep);
  const skipCurrentStage = React.useRef(false);
  const restoredHistory = React.useRef(!initialDraft);

  // Keep ref in sync for the popstate listener closure
  React.useEffect(() => {
    currentStepRef.current = step;
    currentFormStepRef.current = formStep;
  }, [step, formStep]);

  // Listen for back button / popstate events
  React.useEffect(() => {
    const handleBrowserBack = (event: PopStateEvent) => {
      const state = event.state;
      if (isInscriptionStep(state?.step) && Number.isInteger(state.formStep) &&
          ["choice", "camera", "crop"].includes(state.mode) &&
          [null, "l1", "others"].includes(state.flow)) {
        // The labelled back button goes to the previous stage, even if a camera
        // preview or a recovered document left several entries for this stage.
        if (skipCurrentStage.current && state.step === currentStepRef.current &&
            (state.step !== "student-info" || state.formStep === currentFormStepRef.current)) {
          window.history.back();
          return;
        }
        skipCurrentStage.current = false;
        isNavigatingBack.current = true;
        let { step: s, formStep: fs, mode: m, flow: f } = state;
        if (f === "others" && (s === "identity-documents" || s === "student-info")) {
          s = "photo-capture";
          fs = 0;
          m = "choice";
        }

        // Special case: if we are on the success page, back button should go to selection
        if (currentStepRef.current === "success") {
          s = "selection";
          fs = 0;
          m = "choice";
          f = null;
          // Replace the state in history to effectively "clear" the path on future backs/forwards
          window.history.replaceState(
            {
              ...window.history.state,
              step: "selection",
              formStep: 0,
              mode: "choice",
              flow: null,
            },
            "",
          );
        }

        // Sync all relevant states
        setStep(s);
        setFormStep(fs);
        // Crop previews are transient: a browser history entry may outlive the image.
        setMode(m === "crop" ? "choice" : m);
        setFlow(f);

        // Cleanup photo states if moving out of crop mode
        setRawPhoto(null);

        setError(null);

        // Small delay to ensure React processes updates before allowing new pushStates
        setTimeout(() => {
          isNavigatingBack.current = false;
        }, 100);
      } else skipCurrentStage.current = false;
    };

    window.addEventListener("popstate", handleBrowserBack);
    return () => window.removeEventListener("popstate", handleBrowserBack);
  }, []);

  // Push new state captured locally when navigating forward
  React.useEffect(() => {
    if (isNavigatingBack.current || isRestoring) return;
    if (!restoredHistory.current) {
      restoredHistory.current = true;
      window.history.replaceState({ ...window.history.state, step, formStep, mode, flow }, "");
      return;
    }

    // Skip pushing if the state is identical to avoid cluttering history
    const currentState = window.history.state;
    if (
      currentState &&
      currentState.step === step &&
      currentState.formStep === formStep &&
      currentState.mode === mode &&
      currentState.flow === flow
    ) {
      return;
    }

    window.history.pushState(
      { ...window.history.state, step, formStep, mode, flow },
      "",
    );
  }, [step, formStep, mode, flow, isRestoring]);

  const formatDateForInput = (dateStr: string | null | undefined) => {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return "";
      return d.toISOString().split("T")[0];
    } catch {
      return "";
    }
  };

  const requiresAdministrative = !isForeignBac;
  const requiresPedagogical = isForeignBac || !selectedPortal?.estProfessionnalisant;
  const allowsCombinedReceipt = requiresAdministrative && requiresPedagogical;
  const usesCombinedReceipt = allowsCombinedReceipt && receiptMode === "combined";
  const referenceFields: {
    name: "referenceAdmin" | "referencePedago" | "referenceMixte";
    label: string;
  }[] = usesCombinedReceipt
    ? [{ name: "referenceMixte", label: "Droits administratif et pédagogique" }]
    : [
        ...(requiresAdministrative
          ? [{ name: "referenceAdmin" as const, label: "Droit administratif" }]
          : []),
        ...(requiresPedagogical
          ? [{ name: "referencePedago" as const, label: "Droit pédagogique" }]
          : []),
      ];
  const registrationSchema = studentSchema.superRefine((data, ctx) => {
    for (const { name } of referenceFields) {
      if ((data[name]?.trim().length ?? 0) < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Saisissez une référence d’au moins 3 caractères.",
          path: [name],
        });
      }
    }
  });
  const form = useForm<StudentFormValues>({
    resolver: zodResolver(registrationSchema),
    defaultValues: {
      nom: "",
      prenom: "",
      sexe: "M",
      dateNaissance: "",
      lieuNaissance: "",
      cin: "",
      dateDelivrance: "",
      adresse: "",
      telephone: "",
      email: "",
      referenceAdmin: "",
      referencePedago: "",
      referenceMixte: "",
      referenceBancaire: "",
      ...initialDraft?.values,
    },
  });

  React.useEffect(() => {
    if (!initialDraft) return;
    let cancelled = false;
    void readRegistrationImages(initialDraft.id).then(images => {
      if (cancelled) return;
      if (images) {
        setPhoto(images.photo);
        setCinRectoImage(images.cinRectoImage);
        setCinVersoImage(images.cinVersoImage);
        setActeNaissanceImage(images.acteNaissanceImage);
        if (initialDraft.step === "photo-capture" && images.rawPhoto) {
          setRawPhoto(images.rawPhoto);
          setMode("crop");
        }
      }
      // Keep the verified dossier and references if image storage is unavailable.
      if (initialDraft.flow === "others" && ["identity-documents", "student-info"].includes(initialDraft.step)) {
        setStep("photo-capture");
        setFormStep(0);
      } else if (["identity-documents", "student-info"].includes(initialDraft.step) && !images?.photo) {
        setStep("photo-capture");
      } else if (initialDraft.step === "student-info" &&
          !images?.acteNaissanceImage && !(images?.cinRectoImage && images.cinVersoImage)) {
        setStep("identity-documents");
      }
      setIsRestoring(false);
    });
    return () => { cancelled = true; };
  }, [initialDraft]);

  const persistDraft = React.useCallback(() => {
    if (isRestoring || !flow || step === "selection" || step === "success") return;
    saveRegistrationDraft({
      id: draftId.current, academicYear, updatedAt: Date.now(), step, formStep, flow,
      isForeignBac, receiptMode, eligiblePortals, authorizedPortals, selectedPortal,
      l1Data, othersData, reenrollmentData, hasNoCin, values: form.getValues(),
    });
  }, [academicYear, authorizedPortals, eligiblePortals, flow, form, formStep,
    hasNoCin, isForeignBac, isRestoring, l1Data, othersData, receiptMode, reenrollmentData, selectedPortal, step]);

  React.useEffect(() => {
    if (step === "selection" || step === "success") {
      clearRegistrationDraft(draftId.current);
      return;
    }
    persistDraft();
    const subscription = form.watch(() => persistDraft());
    const checkpoint = () => persistDraft();
    window.addEventListener("pagehide", checkpoint);
    document.addEventListener("visibilitychange", checkpoint);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("pagehide", checkpoint);
      document.removeEventListener("visibilitychange", checkpoint);
    };
  }, [form, persistDraft, step]);

  const hasStoredImages = React.useRef(!!initialDraft);
  React.useEffect(() => {
    if (isRestoring || step === "selection" || step === "success") return;
    if (!hasStoredImages.current && !photo && !rawPhoto && !cinRectoImage && !cinVersoImage && !acteNaissanceImage) return;
    hasStoredImages.current = true;
    void saveRegistrationImages(draftId.current, { photo, rawPhoto, cinRectoImage, cinVersoImage, acteNaissanceImage });
  }, [acteNaissanceImage, cinRectoImage, cinVersoImage, isRestoring, photo, rawPhoto, step]);

  const changeReceiptMode = (value: "separate" | "combined") => {
    setReceiptMode(value);
    form.setValue("referenceAdmin", "");
    form.setValue("referencePedago", "");
    form.setValue("referenceMixte", "");
    form.clearErrors(["referenceAdmin", "referencePedago", "referenceMixte"]);
  };

  const dateNaissanceValue = form.watch("dateNaissance");

  const isMajor = React.useMemo(() => {
    if (!dateNaissanceValue) return true;
    try {
      const birth = new Date(dateNaissanceValue);
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
        age--;
      }
      return age >= 18;
    } catch {
      return false;
    }
  }, [dateNaissanceValue]);

  const activeSteps = React.useMemo(() => {
    return formSteps.filter((step) => {
      if (step.id === "cin") return isMajor && !hasNoCin;
      return true;
    });
  }, [isMajor, hasNoCin]);

  React.useEffect(() => {
    onCompletionChange(step === "success");
  }, [step, onCompletionChange]);

  const reduceMotion = useReducedMotion();
  const contentAnimation = useAnimationControls();
  const flowOpen = !flow || periods[flow].enabled;
  React.useEffect(() => {
    if (isRestoring || isSubmitting || (!flowOpen && step !== "selection" && step !== "success")) return;
    if (reduceMotion) {
      contentAnimation.set({ opacity: 1, y: 0 });
      return;
    }
    void contentAnimation.start({
      opacity: [0.65, 1],
      y: [6, 0],
      transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
    });
    return () => contentAnimation.stop();
  }, [contentAnimation, flow, flowOpen, formStep, isRestoring, isSubmitting, reduceMotion, step]);

  // Scroll to top on step changes
  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (scrollAreaRef.current) {
      scrollAreaRef.current.querySelector<HTMLElement>("h1, h2")?.focus({ preventScroll: true });
    }
  }, [step, formStep]);

  const nextFormStep = async () => {
    const fields = activeSteps[formStep].fields;
    const output = await form.trigger(fields);
    if (output) {
      setFormStep((s) => Math.min(s + 1, activeSteps.length - 1));
    }
  };

  const handleBack = () => {
    if (step === "selection") {
      // If at the beginning, we shouldn't really go "back" within the app
      return;
    }
    skipCurrentStage.current = true;
    window.history.back();
  };

  const handlePortalSelect = (portal: EligiblePortal) => {
    setSelectedPortal({
      ...portal,
      niveau: portal.niveau || portal.Niveau,
    });
    if (portal.studentInfo) {
      const info = portal.studentInfo;
      const [nom = "", ...prenoms] = (info.nomPrenom || "").trim().split(/\s+/);
      const email = info.email || "";
      const tel = info.tel || "";
      setIsForeignBac(info.estBacEtranger === true);
      form.setValue("nom", nom);
      form.setValue("prenom", prenoms.join(" "));
      form.setValue("sexe", info.sexe || "M");
      form.setValue("dateNaissance", formatDateForInput(info.dateNaissance));
      form.setValue("lieuNaissance", info.lieuNaissance || "");
      form.setValue("email", email.toLowerCase() === "scitechscolarite@gmail.com" ? "" : email);
      form.setValue("telephone", tel && !tel.startsWith("0") ? `0${tel}` : tel);
      form.setValue("cin", info.cin || "");
      form.setValue("dateDelivrance", formatDateForInput(info.dateDelivrance));
    }
    const idMpn = portal.idMpn;
    if (idMpn) {
      setReenrollmentData((current) => ({
        idEtudiant: portal.studentInfo?.idEtudiant ?? current?.idEtudiant ?? 0,
        idMpn,
        codeRedoublement: portal.nextCode,
      }));
    } else {
      setReenrollmentData(null);
    }
    setStep("bank-reference");
  };

  const onCropComplete = (_croppedArea: Area, croppedAreaPixels: Area) => {
    setCroppedAreaPixels(croppedAreaPixels);
  };

  const processImage = async (operation: () => Promise<void>) => {
    if (processingImageRef.current) return;
    processingImageRef.current = true;
    setIsProcessingImage(true);
    setError(null);
    try {
      await operation();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Impossible de préparer l’image. Réessayez.");
    } finally {
      processingImageRef.current = false;
      setIsProcessingImage(false);
    }
  };

  const handleCropValidation = async () => {
    if (!rawPhotoUrl || !croppedAreaPixels) return;
    await processImage(async () => {
      const croppedImage = await getCroppedImg(rawPhotoUrl, croppedAreaPixels, cropImageRef.current?.current);
      if (currentStepRef.current !== "photo-capture") return;
      setPhoto(croppedImage);
      setRawPhoto(null);
      setMode("choice");
      if (flow !== "others") setStep("identity-documents");
    });
  };

  const onStudentInfoSubmit = async (data: StudentFormValues) => {
    // Double check we are on the last step
    if ((flow !== "others" && formStep !== activeSteps.length - 1) || submittingRef.current || processingImageRef.current) {
      return;
    }
    if (!photo) {
      setError("Ajoutez une nouvelle photo pour votre carte d’étudiant.");
      setStep("photo-capture");
      return;
    }
    if (flow === "others" && (!reenrollmentData?.idMpn || !othersData.inscriptionNum.trim())) {
      setError("Vérifiez à nouveau votre numéro d’inscription.");
      setStep("others-form");
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setError(null);
    try {
      const payment = {
        photoBase64: photo,
        referenceAdmin: requiresAdministrative && !usesCombinedReceipt ? data.referenceAdmin?.trim() : undefined,
        referencePedago: requiresPedagogical && !usesCombinedReceipt ? data.referencePedago?.trim() : undefined,
        referenceMixte: usesCombinedReceipt ? data.referenceMixte?.trim() : undefined,
        anneeUniversitaire: academicYear,
      };
      const payload = flow === "others" ? {
        ...payment,
        numInscription: othersData.inscriptionNum.trim(),
        idMpn: reenrollmentData!.idMpn,
      } : {
        // First registration
        numBacc: flow === "l1" ? l1Data.baccNum || undefined : undefined,
        anneeBacc: flow === "l1" && l1Data.baccYear ? parseInt(l1Data.baccYear) : undefined,

        // Selection
        idPortail: selectedPortal?.idPortail || 0,

        // Identité
        nom: data.nom,
        prenom: data.prenom,
        sexe: data.sexe,
        dateNaissance: data.dateNaissance,
        lieuNaissance: data.lieuNaissance,

        // CIN
        cin: !hasNoCin && data.cin ? data.cin : undefined,
        dateDelivrance:
          !hasNoCin && data.dateDelivrance ? data.dateDelivrance : undefined,

        // Identity Documents
        cinRectoBase64: !hasNoCin && isMajor ? cinRectoImage : undefined,
        cinVersoBase64: !hasNoCin && isMajor ? cinVersoImage : undefined,
        acteNaissanceBase64:
          hasNoCin || !isMajor ? acteNaissanceImage : undefined,

        // Contact
        adresse: data.adresse,
        telephone: data.telephone,
        email: data.email,

        ...payment,
        idEtudiant: reenrollmentData?.idEtudiant,
        idMpn: reenrollmentData?.idMpn,
        codeRedoublement: reenrollmentData?.codeRedoublement,
      };

      const response = await fetch(
        `${BACKEND_ADMIN_URL}/api/inscription/${flow === "others" ? "create-reinscription" : "create"}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      if (!response.ok) {
        const errorText = await response.text();

        // Handle duplicate enrollment
        if (response.status === 409) {
          try {
            const conflictData = JSON.parse(errorText);
            const formValues = form.getValues();

            if (conflictData.photoBase64) {
              setPhoto(conflictData.photoBase64);
            }
            setEnrollmentResult({
              numInscription: conflictData.numInscription,
              nomPortail: conflictData.nomPortail,
              statut: conflictData.statut || "En attente de validation",
              niveau:
                conflictData.niveau ||
                (flow === "others" && selectedPortal
                  ? selectedPortal.niveau
                  : "L1"),
              nom: conflictData.nom || formValues.nom,
              prenom: conflictData.prenom || formValues.prenom,
            });
            toast.success("Vous êtes déjà inscrit !");
            setStep("success");
            return;
          } catch {
            // fallback to generic error if JSON parse fails
          }
        }

        throw new Error(errorText || "Erreur lors de l'inscription");
      }

      const result = await response.json();
      const formValues = form.getValues();

      if (result.photoBase64) {
        setPhoto(result.photoBase64);
      }
      setEnrollmentResult({
        numInscription: result.numInscription,
        nomPortail: result.nomPortail,
        statut: result.statut || "En attente de validation",
        niveau:
          result.niveau ||
          (flow === "others" && selectedPortal ? selectedPortal.niveau : "L1"),
        nom: result.nom || formValues.nom,
        prenom: result.prenom || formValues.prenom,
      });
      toast.success("Inscription réussie !");
      setStep("success");
    } catch (error) {
      console.error("Erreur de soumission :", error);
      const msg =
        error instanceof Error
          ? error.message
          : "Une erreur est survenue lors de la soumission.";
      setError(msg);
      toast.error(msg);
      // Move back to first form step if error on fields might be there,
      // but for now let's stay on current step to show the error message.
      // setFormStep(0);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleRetake = () => {
    setPhoto(null);
    setRawPhoto(null);
    setMode("choice");
    setCameraError(false);
  };

  const capture = () => {
    void processImage(async () => {
      const video = webcamRef.current?.video;
      if (!video?.videoWidth || !video.videoHeight) throw new Error("La caméra n’est pas encore prête. Réessayez.");
      const canvas = document.createElement("canvas");
      try {
        const scale = Math.min(1, PHOTO_SOURCE_OPTIONS.maxDimension / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Impossible de préparer la photo sur cet appareil.");
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        // Release the live camera before encoding/cropping, including on phones.
        (video.srcObject as MediaStream | null)?.getTracks().forEach(track => track.stop());
        setMode("choice");
        const source = await canvasToJpeg(canvas, PHOTO_SOURCE_OPTIONS.quality);
        if (currentStepRef.current !== "photo-capture") return;
        setCrop({ x: 0, y: 0 });
        setZoom(1);
        setCroppedAreaPixels(null);
        setRawPhoto(source);
        setMode("crop");
      } finally {
        canvas.width = canvas.height = 0;
      }
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so same file can be selected again
    e.target.value = "";
    if (!file) return;
    void processImage(async () => {
      const source = await compressImageBlob(file, PHOTO_SOURCE_OPTIONS);
      if (currentStepRef.current !== "photo-capture") return;
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setCroppedAreaPixels(null);
      setRawPhoto(source);
      setMode("crop");
    });
  };

  const triggerNativeCamera = () => {
    persistDraft();
    setError(null);
    // Some Android camera apps return no file after a memory interruption.
    // Keep the lighter, in-page option accessible even without a JS error.
    setNativeCameraAttempted(true);
    cameraInputRef.current?.click();
  };

  const openInlineCamera = () => {
    persistDraft();
    setError(null);
    setCameraError(false);
    setCameraReady(false);
    setMode("camera");
  };

  const triggerFileUpload = (onFileRead: (result: string) => void) => {
    if (processingImageRef.current) return;
    persistDraft();
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.style.display = "none";

    const handleChange = (e: Event) => {
      const target = e.target as HTMLInputElement;
      const file = target.files?.[0];
      if (file) {
        void processImage(async () => {
          const image = await compressImage(file);
          if (currentStepRef.current === "identity-documents") onFileRead(image);
        });
      }
      // Cleanup: remove from DOM and remove listener
      input.removeEventListener("change", handleChange);
      if (document.body.contains(input)) {
        document.body.removeChild(input);
      }
    };

    input.addEventListener("change", handleChange);
    input.addEventListener("cancel", () => input.remove(), { once: true });
    document.body.appendChild(input);
    input.click();
  };

  const handleL1Submit = async () => {
    setFlow("l1");
    if (!l1Data.baccNum || !l1Data.baccYear) {
      setError("Veuillez remplir tous les champs.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const query = new URLSearchParams({
        numBacc: l1Data.baccNum.trim(),
        anneeBacc: l1Data.baccYear.trim(),
      });
      const responses = await Promise.all(
        ["verify-l1", "verify-l1-pro"].map((endpoint) =>
          fetch(BACKEND_ADMIN_URL + "/api/Inscription/" + endpoint + "?" + query),
        ),
      );
      const [academicResponse, professionalResponse] = responses;
      // The professional lookup checks the student's ID, including shared provisional bac numbers.
      const existingRegistration = professionalResponse.status === 409
        ? professionalResponse
        : academicResponse.status === 409 && professionalResponse.status === 404
          ? academicResponse
          : null;
      if (existingRegistration) {
        const result = await existingRegistration.json();
        setPhoto(result.photoBase64 || null);
        setEnrollmentResult({
          numInscription: result.numInscription,
          nomPortail: result.nomPortail,
          statut: result.statut || "En attente de validation",
          niveau: result.niveau || "L1",
          nom: result.nom,
          prenom: result.prenom,
        });
        setStep("success");
        return;
      }

      const results = await Promise.all(
        responses.map(async (response): Promise<L1Verification | null> => {
          if (response.status === 404 || response.status === 409) return null;
          if (!response.ok) {
            throw new Error(
              await response.text() || "Impossible de vérifier votre inscription. Réessayez.",
            );
          }
          return response.json();
        }),
      );
      const portals = results.flatMap((data, index) =>
        (data?.portals || []).map((portal) => ({
          ...portal,
          idPortail: portal.idPortail || 0,
          idPreinscription: portal.idPreinscription || 0,
          estProfessionnalisant: index === 1,
          studentInfo: data?.studentInfo,
        })),
      );
      const uniquePortals = [...new Map(portals.map((portal) => [
        portal.idMpn ? "mpn-" + portal.idMpn : "portail-" + portal.idPortail,
        portal,
      ])).values()];

      if (uniquePortals.length === 0) {
        throw new Error(
          "Aucune sélection ni autorisation trouvée. Vérifiez le numéro et l’année du bac.",
        );
      }

      setEligiblePortals(uniquePortals);
      if (uniquePortals.length === 1) {
        handlePortalSelect(uniquePortals[0]);
      } else {
        setStep("portal-selection");
      }
    } catch (err) {
      console.error("L1 Verification Error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Une erreur inattendue est survenue.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleOthersSubmit = async () => {
    setFlow("others");
    if (!othersData.inscriptionNum) {
      setError(
        `Veuillez entrer votre numéro d'inscription ${previousAcademicYear}.`,
      );
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `${BACKEND_ADMIN_URL}/api/Inscription/verify-reinscription?numInscription=${encodeURIComponent(othersData.inscriptionNum)}`,
      );
      if (!response.ok) {
        if (response.status === 409) {
          const conflictData = await response.json();
          if (conflictData.photoBase64) {
            setPhoto(conflictData.photoBase64);
          }
          setEnrollmentResult({
            numInscription: conflictData.numInscription,
            nomPortail: conflictData.nomPortail,
            statut: conflictData.statut || "En attente de validation",
            niveau: conflictData.niveau || "Réinscription",
            nom: conflictData.nom,
            prenom: conflictData.prenom,
          });
          setStep("success");
          return;
        }
        const errorText = await response.text();
        throw new Error(
          errorText ||
            `Numéro d'inscription non reconnu ou non autorisé pour ${academicYear}.`,
        );
      }

      const data = await response.json();

      const { studentInfo, authorizedPortals: portals } = data;
      if (!Array.isArray(portals) || portals.length === 0) {
        throw new Error("Aucun portail autorisé pour cette année universitaire.");
      }
      if (studentInfo.numInscription) setOthersData({ inscriptionNum: studentInfo.numInscription });
      setIsForeignBac(studentInfo.estBacEtranger === true);
      form.setValue("nom", studentInfo.nom || "");
      form.setValue("prenom", studentInfo.prenom || "");
      form.setValue("sexe", studentInfo.sexe || "M");
      form.setValue(
        "dateNaissance",
        formatDateForInput(studentInfo.dateNaissance),
      );
      form.setValue("lieuNaissance", studentInfo.lieuNaissance || "");
      form.setValue("cin", studentInfo.cin || "");
      form.setValue(
        "dateDelivrance",
        formatDateForInput(studentInfo.dateDelivrance),
      );
      form.setValue("email", studentInfo.email || "");
      const formattedTel =
        studentInfo.tel && !studentInfo.tel.startsWith("0")
          ? `0${studentInfo.tel}`
          : studentInfo.tel || "";
      form.setValue("telephone", formattedTel);
      form.setValue("adresse", studentInfo.adresse || "");

      setPhoto(null);
      setRawPhoto(null);
      setCinRectoImage(null);
      setCinVersoImage(null);
      setActeNaissanceImage(null);

      setAuthorizedPortals(portals);

      // Re-enrollment data structure (temp storage until portal chosen)
      setReenrollmentData({
        idEtudiant: studentInfo.idEtudiant,
        idMpn: portals[0].idMpn, // Default
        codeRedoublement: portals[0].nextCode,
      });

      if (portals.length > 1) {
        setStep("others-portal-selection");
      } else {
        const authorizedPortal = portals[0];
        setSelectedPortal({
          idPortail: 0,
          estProfessionnalisant: authorizedPortal.estProfessionnalisant,
          nomPortail: authorizedPortal.nomPortail,
          abbreviation: authorizedPortal.abbreviation,
          niveau: authorizedPortal.niveau,
          idPreinscription: 0,
          statut:
            authorizedPortal.statusLibelle ||
            (authorizedPortal.estRedoublant
              ? "Autorisé à redoubler"
              : "Autorisé à s'inscrire"),
        });
        setStep("bank-reference");
      }
    } catch (err) {
      console.error("Re-enrollment Verification Error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Une erreur inattendue est survenue.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (isSubmitting || isRestoring) {
    return (
      <div
        role="status"
        className="mx-auto flex min-h-64 max-w-2xl items-center justify-center gap-3 rounded-xl border border-slate-200/80 bg-white px-6 text-sm text-slate-600"
      >
        <Loader className="text-primary" />
        {isRestoring ? "Reprise de votre inscription…" : "Enregistrement de votre inscription…"}
      </div>
    );
  }

  const stage =
    step === "bank-reference"
      ? 1
      : step === "photo-capture" || step === "identity-documents"
        ? 2
        : step === "student-info"
          ? 3
          : 0;
  if (flow && step !== "selection" && step !== "success" && !periods[flow].enabled) {
    return <div className="space-y-5">
      <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        {flow === "l1" ? "Première inscription en L1" : "Réinscription"} · {periodLabel(periods[flow])}
      </p>
      <InscriptionChoices periods={periods} onSelect={value => {
        setError(null); setFlow(value); setStep(value === "others" ? "others-form" : "l1-form");
      }} />
    </div>;
  }
  return (
    <div
      className={cn(
        "relative",
        step !== "selection" && "mx-auto w-full max-w-2xl",
        step !== "selection" && step !== "success" && "pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-0",
      )}
    >
      <Fade ref={scrollAreaRef} initial={false} animate={contentAnimation}>
        {step === "selection" && (
          <InscriptionChoices
            periods={periods}
            onSelect={(value) => {
              setError(null);
              setFlow(value);
              setStep(value === "others" ? "others-form" : "l1-form");
            }}
          />
        )}

        {(step === "l1-form" || step === "others-form") && (
          <section
            key="form"
            className="w-full rounded-xl border border-slate-200/80 bg-white p-4 sm:p-8"
          >
            <div className="mb-6 sm:mb-8">
              <button
                onClick={handleBack}
                className="mb-3 -ml-2 flex min-h-10 sm:mb-5 items-center rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ChevronLeft className="w-3 h-3 mr-1" /> Choisir une inscription
              </button>
              <h2
                tabIndex={-1}
                className="text-xl font-semibold tracking-tight text-slate-900 outline-none sm:text-2xl"
              >
                Identification
              </h2>
              {error && (
                <div
                  role="alert"
                  className="mt-4 p-3 bg-red-50 border border-red-100 rounded-lg flex items-start gap-3 text-red-600 text-xs"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <p>{error}</p>
                </div>
              )}
            </div>

            <form
              className="space-y-5"
              onSubmit={(event) => {
                event.preventDefault();
                if (isLoading) return;
                if (step === "l1-form") void handleL1Submit();
                else void handleOthersSubmit();
              }}
            >
              {step === "l1-form" ? (
                <>
                  <div className="space-y-2">
                    <Label
                      htmlFor="baccNum"
                      className="text-sm font-medium text-slate-700"
                    >
                      Numéro du bac
                    </Label>
                    <Input
                      id="baccNum"
                      inputMode="numeric"
                      autoComplete="off"
                      disabled={isLoading}
                      className="h-11 rounded-lg border-slate-200 bg-slate-50/70 px-3.5 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                      placeholder="ex: 3700115"
                      value={l1Data.baccNum}
                      onChange={(e) =>
                        setL1Data({ ...l1Data, baccNum: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label
                      htmlFor="baccYear"
                      className="text-sm font-medium text-slate-700"
                    >
                      Année du bac
                    </Label>
                    <Input
                      id="baccYear"
                      inputMode="numeric"
                      maxLength={4}
                      autoComplete="off"
                      disabled={isLoading}
                      className="h-11 rounded-lg border-slate-200 bg-slate-50/70 px-3.5 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                      placeholder={String(startYear)}
                      value={l1Data.baccYear}
                      onChange={(e) =>
                        setL1Data({ ...l1Data, baccYear: e.target.value })
                      }
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <Label
                    htmlFor="inscriptionNum"
                    className="text-sm font-medium text-slate-700"
                  >
                    Numéro d'inscription {previousAcademicYear}
                  </Label>
                  <Input
                    id="inscriptionNum"
                    autoComplete="off"
                    disabled={isLoading}
                    className="h-11 rounded-lg border-slate-200 bg-slate-50/70 px-3.5 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                    placeholder={`ex: UA00000FS${startYear}L1/01-05`}
                    value={othersData.inscriptionNum}
                    onChange={(e) =>
                      setOthersData({
                        ...othersData,
                        inscriptionNum: e.target.value,
                      })
                    }
                  />
                </div>
              )}

              <Button
                type="submit"
                disabled={isLoading}
                className="w-full bg-primary hover:bg-primary/90 text-white font-medium h-11 transition-colors rounded-lg shadow-none mt-2 sm:mt-4"
              >
                {isLoading ? (
                  <>
                    <Loader compact className="mr-2" />
                    Vérification...
                  </>
                ) : (
                  "Continuer"
                )}
              </Button>
            </form>
          </section>
        )}

        {step === "portal-selection" && (
          <section
            key="portal-selection"
            className="w-full rounded-xl border border-slate-200/80 bg-white p-4 sm:p-8"
          >
            <div className="mb-6 text-left">
              <button
                onClick={handleBack}
                className="mb-3 -ml-2 flex min-h-10 sm:mb-5 items-center rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ChevronLeft className="w-3 h-3 mr-1" /> Identification
              </button>
              <h2
                tabIndex={-1}
                className="text-xl font-semibold tracking-tight text-slate-900 outline-none sm:text-2xl"
              >
                Portails disponibles
              </h2>
              <p className="text-slate-500 text-sm mt-1">
                Choisissez votre portail.
              </p>
            </div>

            <div className="space-y-3">
              {eligiblePortals.map((portal) => (
                <motion.button
                  key={portal.idMpn ? `mpn-${portal.idMpn}` : `portail-${portal.idPortail}`}
                  onClick={() => handlePortalSelect(portal)}
                  whileHover={reduceMotion ? undefined : { x: 3 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.99 }}
                  transition={{ duration: 0.15 }}
                  className="w-full group text-left p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-primary/[0.025] hover:border-primary/20 transition-colors motion-reduce:transition-none flex items-center justify-between"
                >
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div className="flex-1 min-w-0">
                      {portal.estProfessionnalisant && portal.mention && (
                        <div className="text-xs font-semibold text-slate-500 tracking-normal leading-none mb-1 group-hover:text-primary transition-colors">
                          {portal.mention}
                        </div>
                      )}
                      <div className="font-medium text-slate-700 text-sm leading-relaxed group-hover:text-primary transition-colors break-words">
                        {portal.nomPortail}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <CheckCircle2 className={`w-3 h-3 ${portal.statut === "Réorienté(e)" ? "text-amber-600" : "text-emerald-500"}`} />
                        <span className={`text-xs font-semibold tracking-normal ${portal.statut === "Réorienté(e)" ? "text-amber-700" : "text-emerald-600"}`}>
                          {portal.statut.toLowerCase().includes("admissible")
                            ? "Admissible"
                            : portal.statut}
                        </span>
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-primary/70 transition-colors" />
                </motion.button>
              ))}
            </div>
          </section>
        )}

        {step === "others-portal-selection" && (
          <section
            key="others-portal-selection"
            className="w-full rounded-xl border border-slate-200/80 bg-white p-4 sm:p-8"
          >
            <div className="mb-6 text-left">
              <button
                onClick={handleBack}
                className="mb-3 -ml-2 flex min-h-10 sm:mb-5 items-center rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ChevronLeft className="w-3 h-3 mr-1" /> Identification
              </button>
              <h2
                tabIndex={-1}
                className="text-xl font-semibold tracking-tight text-slate-900 outline-none sm:text-2xl"
              >
                Portails autorisés
              </h2>
              <p className="text-slate-500 text-sm mt-1">
                Choisissez votre portail.
              </p>
            </div>

            <div className="space-y-4">
              {authorizedPortals.map((portal, idx) => (
                <motion.button
                  key={idx}
                  onClick={() => handlePortalSelect(portal)}
                  whileHover={reduceMotion ? undefined : { x: 3 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.99 }}
                  transition={{ duration: 0.15 }}
                  className="w-full group text-left p-5 rounded-lg border border-slate-200 bg-slate-50/30 hover:bg-primary/[0.025] hover:border-primary/20 transition-colors motion-reduce:transition-none flex items-center justify-between relative overflow-hidden"
                >
                  <div className="flex flex-col gap-2 relative z-10 w-full pr-8">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-primary/5 text-primary tracking-normal">
                        {portal.abbreviation || "PORTAIL"}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-500 tracking-normal">
                        {portal.niveau}
                      </span>
                    </div>

                    <div className="font-medium text-slate-800 text-sm sm:text-base leading-tight">
                      {portal.nomPortail}
                    </div>

                    <div className="flex items-center gap-2">
                      <div
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${
                          portal.estRedoublant
                            ? "bg-amber-50 border-amber-100 text-amber-700 shadow-none "
                            : "bg-emerald-50 border-emerald-100 text-emerald-700"
                        }`}
                      >
                        <div
                          className={`w-1.5 h-1.5 rounded-full ${portal.estRedoublant ? "bg-amber-500" : "bg-emerald-500"} `}
                        />
                        <span className="text-xs font-medium tracking-tight">
                          {portal.statusLibelle}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex-shrink-0 relative z-10">
                    <div className="w-10 h-10 rounded-full bg-white border border-slate-100 flex items-center justify-center group-hover:border-primary/20 transition-colors shadow-none">
                      <ArrowRight className="w-5 h-5 text-slate-300 group-hover:text-primary transition-colors" />
                    </div>
                  </div>
                </motion.button>
              ))}
            </div>

          </section>
        )}

        {step === "photo-capture" && (
          <section
            key="photo-capture"
            className="w-full rounded-xl border border-slate-200/80 bg-white p-4 sm:p-8"
          >
            <div className="mb-6 text-left">
              <button
                onClick={handleBack}
                className="mb-3 -ml-2 flex min-h-10 sm:mb-5 items-center rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ChevronLeft className="w-3 h-3 mr-1" /> Paiement
              </button>
              <h2
                tabIndex={-1}
                className="text-xl font-semibold tracking-tight text-slate-900 outline-none sm:text-2xl"
              >
                Votre photo
              </h2>
              <p className="text-slate-500 text-sm mt-1">
                Pour votre carte d’étudiant, utilisez une photo de face nette.
              </p>

            </div>

            <div className="flex flex-col items-center justify-center min-h-64">
              <input
                type="file"
                accept="image/*"
                ref={fileInputRef}
                className="hidden"
                onClick={persistDraft}
                onChange={handleFileUpload}
              />
              <input
                type="file"
                accept="image/*"
                capture="user"
                ref={cameraInputRef}
                className="hidden"
                onClick={persistDraft}
                onChange={handleFileUpload}
              />

              {!photo && !rawPhoto && (
                <>
                  {mode === "choice" && (
                    <div className="grid w-full gap-3 sm:grid-cols-2">
                      <button
                        disabled={isProcessingImage}
                        onClick={() => {
                          const phone = isMobile || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
                          if (phone || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) triggerNativeCamera();
                          else openInlineCamera();
                        }}
                        className="flex flex-col items-center justify-center p-5 rounded-lg border border-slate-100 bg-slate-50 hover:border-primary hover:bg-primary/5 transition-colors gap-4 group"
                      >
                        <div className="size-12 rounded-lg bg-primary/10 flex items-center justify-center transition-transform">
                          <Camera className="size-5 text-primary" />
                        </div>
                        <span className="font-medium text-slate-700">
                          Prendre une photo
                        </span>
                      </button>

                      <button
                        disabled={isProcessingImage}
                        onClick={() => fileInputRef.current?.click()}
                        className="flex flex-col items-center justify-center p-5 rounded-lg border border-slate-100 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50 transition-colors gap-4 group"
                      >
                        <div className="size-12 rounded-lg bg-primary/5 flex items-center justify-center transition-transform">
                          <ImageIcon className="w-8 h-8 text-primary" />
                        </div>
                        <span className="font-medium text-slate-700">
                          Importer / Galerie
                        </span>
                      </button>
                      {(error || nativeCameraAttempted) && window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function" && (
                        <Button onClick={openInlineCamera} variant="outline" className="sm:col-span-2">
                          Utiliser la caméra intégrée
                        </Button>
                      )}
                    </div>
                  )}

                  {mode === "camera" && (
                    <div className="flex flex-col items-center gap-6 w-full">
                      <div className="relative w-full max-w-[320px] aspect-[4/5] bg-slate-900 rounded-lg overflow-hidden">
                        {!cameraError ? (
                          <Webcam
                            audio={false}
                            ref={webcamRef}
                            videoConstraints={{
                              facingMode: "user",
                              width: { ideal: 1920, max: 2560 },
                              height: { ideal: 1440, max: 2560 },
                            }}
                            onUserMediaError={(err) => {
                              setCameraReady(false);
                              const errorMessage =
                                typeof err === "string"
                                  ? err
                                  : err.message ||
                                    err.name ||
                                    "Erreur inconnue";
                              setCameraError(errorMessage);
                            }}
                            onCanPlay={() => setCameraReady(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-slate-400 bg-slate-800">
                            <Camera className="w-12 h-12 mb-4 opacity-50" />
                            <p className="text-sm text-center font-medium text-slate-300">
                              Caméra inaccessible
                            </p>
                            <p className="text-xs text-center text-slate-500 mt-1 mb-4 max-w-[200px] break-words">
                              {typeof cameraError === "string"
                                ? cameraError
                                : "Vérifiez vos permissions"}
                            </p>
                          </div>
                        )}
                      </div>
                      {cameraError ? (
                        <Button onClick={triggerNativeCamera} variant="outline" className="w-full max-w-xs">
                          Utiliser l’appareil photo
                        </Button>
                      ) : (
                        <Button
                          onClick={capture}
                          disabled={isProcessingImage || !cameraReady}
                          className="w-full max-w-xs bg-primary hover:bg-primary/90 text-white h-11 rounded-lg font-medium transition-colors shadow-none"
                        >
                          <Camera className="w-5 h-5 mr-2" />
                          Capturer
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}

              {rawPhoto && rawPhotoUrl && mode === "crop" && (
                <div className="w-full flex flex-col items-center gap-6">
                  <div className="relative w-full max-w-[300px] h-[300px] bg-slate-900 rounded-xl overflow-hidden">
                    <Cropper
                      image={rawPhotoUrl}
                      crop={crop}
                      zoom={zoom}
                      aspect={1}
                      onCropChange={setCrop}
                      onCropComplete={onCropComplete}
                      onZoomChange={setZoom}
                      setImageRef={ref => { cropImageRef.current = ref; }}
                      mediaProps={{ onError: () => {
                        setError("Image illisible. Choisissez une autre photo.");
                        setRawPhoto(null);
                        setMode("choice");
                      } }}
                    />
                  </div>
                  <div className="w-full max-w-[300px] px-4">
                    <div className="flex items-center gap-2 mb-2 text-xs font-medium text-slate-400 tracking-normal">
                      <Maximize2 className="w-3 h-3" /> Zoom
                    </div>
                    <Slider
                      disabled={isProcessingImage}
                      value={[zoom]}
                      min={1}
                      max={3}
                      step={0.1}
                      onValueChange={(value) => setZoom(value[0])}
                      className="w-full"
                    />
                  </div>
                  <Button
                    onClick={handleCropValidation}
                    disabled={isProcessingImage || !croppedAreaPixels}
                    className="w-full max-w-xs bg-primary hover:bg-primary/90 text-white h-11 rounded-lg font-medium shadow-none"
                  >
                    {isProcessingImage ? (
                      <><Loader compact className="mr-2" />Préparation…</>
                    ) : (
                      <><CheckCircle2 className="mr-2 size-5" />Valider la photo</>
                    )}
                  </Button>
                </div>
              )}

              {photo && (
                <div className="flex flex-col items-center gap-6">
                  <div className="relative size-48 overflow-hidden rounded-lg">
                    <img
                      src={photo}
                      alt="Photo pour la carte d’étudiant"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex gap-2 w-full max-w-xs">
                    <Button
                      onClick={handleRetake}
                      variant="outline"
                      className="flex-1 border-slate-200 hover:bg-slate-50 text-slate-700 h-11 rounded-xl font-medium"
                    >
                      <RefreshCcw className="w-4 h-4 mr-2" />
                      Changer
                    </Button>
                    <Button
                      aria-label={flow === "others" ? "Terminer la réinscription" : undefined}
                      onClick={() => {
                        if (flow === "others") void onStudentInfoSubmit(form.getValues());
                        else setStep("identity-documents");
                      }}
                      className="flex-1 bg-primary hover:bg-primary/90 text-white h-11 rounded-xl font-medium shadow-none"
                    >
                      <CheckCircle2 className="w-5 h-5 mr-2" />
                      {flow === "others" ? "Terminer" : "Continuer"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
            {isProcessingImage && !rawPhoto && (
              <p role="status" className="mt-4 text-center text-sm text-slate-500">Préparation de l’image…</p>
            )}
            {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
          </section>
        )}

        {step === "bank-reference" && (
          <section className="w-full rounded-xl border border-slate-200/80 bg-white p-4 sm:p-8">
            <button
              onClick={handleBack}
              className="mb-3 -ml-2 flex min-h-10 items-center rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary sm:mb-5"
            >
              <ChevronLeft className="mr-1 size-3" />
              {(flow === "others" ? authorizedPortals : eligiblePortals).length > 1
                ? "Formation"
                : "Identification"}
            </button>
            <h2 tabIndex={-1} className="mb-5 text-xl font-semibold tracking-tight text-slate-900 outline-none sm:text-2xl">
              Références bancaires
            </h2>
            <form
              className="space-y-5"
              onSubmit={async (event) => {
                event.preventDefault();
                const valid = referenceFields.length === 0 || await form.trigger(referenceFields.map(({ name }) => name));
                if (valid) {
                  setError(null);
                  setMode("choice");
                  setStep("photo-capture");
                }
              }}
            >
              {allowsCombinedReceipt && (
                <fieldset className="flex flex-wrap gap-x-5">
                  <legend className="sr-only">Type de reçu</legend>
                  {([
                    ["separate", "Reçus séparés"],
                    ["combined", "Reçu unique"],
                  ] as const).map(([value, label]) => (
                    <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700">
                      <input
                        type="radio"
                        name="receiptMode"
                        value={value}
                        checked={receiptMode === value}
                        onChange={() => changeReceiptMode(value)}
                        className="size-4 accent-primary"
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
              )}
              {referenceFields.map(({ name, label }) => (
                <div key={name} className="space-y-2">
                  <Label htmlFor={name} className="text-sm font-medium text-slate-700">{label}</Label>
                  <Input
                    id={name}
                    {...form.register(name)}
                    onChange={(event) => form.setValue(name, event.target.value, { shouldDirty: true, shouldValidate: true })}
                    maxLength={20}
                    aria-required="true"
                    aria-invalid={!!form.formState.errors[name]}
                    aria-describedby={form.formState.errors[name] ? name + "-error" : undefined}
                    placeholder="Référence"
                    className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-base shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10 sm:text-sm"
                  />
                  {form.formState.errors[name] && (
                    <p id={name + "-error"} role="alert" className="text-xs text-red-600">{form.formState.errors[name]?.message}</p>
                  )}
                </div>
              ))}
              <p className="text-xs leading-relaxed text-slate-500">
                {referenceFields.length > 0
                  ? "Paiement par borne : indiquez le numéro de transaction."
                  : "Aucune référence bancaire à renseigner pour ce dossier."}
              </p>
              <Button type="submit" className="h-11 w-full rounded-lg bg-primary font-medium text-white shadow-none hover:bg-primary/90">
                Continuer
              </Button>
            </form>
          </section>
        )}

        {step === "identity-documents" && (
          <section
            key="identity-documents"
            className="w-full rounded-xl border border-slate-200/80 bg-white p-4 sm:p-8"
          >
            <div className="mb-6 text-left">
              <button
                onClick={handleBack}
                className="mb-3 -ml-2 flex min-h-10 sm:mb-5 items-center rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ChevronLeft className="w-3 h-3 mr-1" /> Photo d’identité
              </button>
              <h2
                tabIndex={-1}
                className="text-xl font-semibold tracking-tight text-slate-900 outline-none sm:text-2xl"
              >
                {isMajor ? "Pièce d’identité" : "Acte de naissance"}
              </h2>
              <p className="text-slate-500 text-sm mt-1">
                {isMajor
                  ? "Ajoutez le recto et le verso de votre carte d’identité."
                  : "Ajoutez une photo de votre acte de naissance."}
              </p>
            </div>

            {/* For adults: CIN upload or birth certificate if no CIN */}
            {isMajor ? (
              <div className="space-y-6">
                {/* No CIN checkbox */}
                <label className="flex items-center gap-3 p-4 bg-amber-50 border border-amber-100 rounded-xl cursor-pointer hover:bg-amber-100 transition-colors">
                  <input
                    type="checkbox"
                    checked={hasNoCin}
                    disabled={isProcessingImage}
                    onChange={(e) => setHasNoCin(e.target.checked)}
                    className="w-5 h-5 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span className="text-sm font-medium text-amber-800">
                    Je n'ai pas encore de CIN
                  </span>
                </label>

                {!hasNoCin ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* CIN Recto */}
                    <div className="space-y-2">
                      <Label className="text-xs font-medium text-slate-700">
                        CIN - Recto *
                      </Label>
                      <button
                        type="button"
                        className={`relative w-full border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                          cinRectoImage
                            ? "border-emerald-300 bg-emerald-50"
                            : "border-slate-200 hover:border-primary/70 hover:bg-primary/5"
                        }`}
                        disabled={isProcessingImage}
                        onClick={() => triggerFileUpload(setCinRectoImage)}
                      >
                        {cinRectoImage ? (
                          <img
                            src={cinRectoImage}
                            alt="CIN Recto"
                            className="max-h-32 rounded-lg object-contain"
                          />
                        ) : (
                          <>
                            <ImageIcon className="w-8 h-8 text-slate-400 mb-2" />
                            <span className="text-xs text-slate-500 font-medium">
                              Ajouter une photo
                            </span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* CIN Verso */}
                    <div className="space-y-2">
                      <Label className="text-xs font-medium text-slate-700">
                        CIN - Verso *
                      </Label>
                      <button
                        type="button"
                        className={`relative w-full border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                          cinVersoImage
                            ? "border-emerald-300 bg-emerald-50"
                            : "border-slate-200 hover:border-primary/70 hover:bg-primary/5"
                        }`}
                        disabled={isProcessingImage}
                        onClick={() => triggerFileUpload(setCinVersoImage)}
                      >
                        {cinVersoImage ? (
                          <img
                            src={cinVersoImage}
                            alt="CIN Verso"
                            className="max-h-32 rounded-lg object-contain"
                          />
                        ) : (
                          <>
                            <ImageIcon className="w-8 h-8 text-slate-400 mb-2" />
                            <span className="text-xs text-slate-500 font-medium">
                              Ajouter une photo
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Birth certificate for adults without CIN */
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-slate-700">
                      Acte de naissance *
                    </Label>
                    <button
                      type="button"
                      className={`relative w-full border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                        acteNaissanceImage
                          ? "border-emerald-300 bg-emerald-50"
                          : "border-slate-200 hover:border-primary/70 hover:bg-primary/5"
                      }`}
                      disabled={isProcessingImage}
                      onClick={() => triggerFileUpload(setActeNaissanceImage)}
                    >
                      {acteNaissanceImage ? (
                        <img
                          src={acteNaissanceImage}
                          alt="Acte de naissance"
                          className="max-h-40 rounded-lg object-contain"
                        />
                      ) : (
                        <>
                          <ImageIcon className="w-10 h-10 text-slate-400 mb-2" />
                          <span className="text-sm text-slate-500 font-medium">
                            Ajouter une photo
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* For minors: only birth certificate */
              <div className="space-y-2">
                <Label className="text-xs font-medium text-slate-700">
                  Acte de naissance *
                </Label>
                <button
                  type="button"
                  className={`relative w-full border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                    acteNaissanceImage
                      ? "border-emerald-300 bg-emerald-50"
                      : "border-slate-200 hover:border-primary/70 hover:bg-primary/5"
                  }`}
                  disabled={isProcessingImage}
                  onClick={() => triggerFileUpload(setActeNaissanceImage)}
                >
                  {acteNaissanceImage ? (
                    <img
                      src={acteNaissanceImage}
                      alt="Acte de naissance"
                      className="max-h-40 rounded-lg object-contain"
                    />
                  ) : (
                    <>
                      <ImageIcon className="w-10 h-10 text-slate-400 mb-2" />
                      <span className="text-sm text-slate-500 font-medium">
                        Ajouter une photo
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            {isProcessingImage && (
              <p role="status" className="mt-4 flex items-center gap-2 text-sm text-slate-500">
                <Loader compact />Préparation de l’image…
              </p>
            )}
            <Button
              disabled={isProcessingImage}
              onClick={() => {
                // Validate that required documents are uploaded
                if (isMajor && !hasNoCin) {
                  if (!cinRectoImage || !cinVersoImage) {
                    setError(
                      "Veuillez uploader le recto et verso de votre CIN",
                    );
                    return;
                  }
                } else {
                  if (!acteNaissanceImage) {
                    setError("Veuillez uploader votre acte de naissance");
                    return;
                  }
                }
                setError(null);
                setStep("student-info");
              }}
              className="w-full bg-primary hover:bg-primary/90 text-white font-medium h-11 rounded-xl shadow-none transition-colors mt-6"
            >
              Continuer <ArrowRight className="w-4 h-4 ml-2" />
            </Button>

            {error && (
              <div role="alert" className="mt-4 p-3 bg-red-50 border border-red-100 rounded-lg flex items-start gap-3 text-red-600 text-xs">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <p>{error}</p>
              </div>
            )}
          </section>
        )}

        {step === "student-info" && (
          <section
            key="student-info"
            className="w-full rounded-xl border border-slate-200/80 bg-white p-4 sm:p-8"
          >
            <div className="mb-6 text-left">
              <button
                onClick={handleBack}
                className="mb-3 -ml-2 flex min-h-10 sm:mb-5 items-center rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ChevronLeft className="w-3 h-3 mr-1" />{" "}
                {formStep > 0 ? "Étape précédente" : "Pièces d’identité"}
              </button>
              <h2
                tabIndex={-1}
                className="text-xl font-semibold tracking-tight text-slate-900 outline-none sm:text-2xl"
              >
                {activeSteps[formStep].title}
              </h2>
              <p className="text-slate-500 text-sm mt-1">
                Étape {formStep + 1} sur {activeSteps.length}
              </p>

              {/* Progress Bar */}
              <div className="w-full bg-slate-100 h-1 mt-4 rounded-full overflow-hidden">
                <motion.div
                  className="h-full w-full origin-left bg-primary"
                  initial={false}
                  animate={{ scaleX: (formStep + 1) / activeSteps.length }}
                  transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
                />
              </div>
            </div>

            <div>
              <Form {...form}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    // Real submission is handled by onClick to avoid premature triggers
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (formStep < activeSteps.length - 1) {
                        nextFormStep();
                      } else {
                        form.handleSubmit(onStudentInfoSubmit)();
                      }
                    }
                  }}
                  className="space-y-6"
                >
                  {/* Identité */}
                  <div
                    className={
                      activeSteps[formStep].id === "identity"
                        ? "space-y-4 "
                        : "hidden"
                    }
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="nom"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">Nom *</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Nom"
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="prenom"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">Prénoms</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Prénoms"
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="sexe"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">Sexe *</FormLabel>
                            <Select
                              onValueChange={field.onChange}
                              defaultValue={field.value}
                            >
                              <FormControl>
                                <SelectTrigger className="w-full rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none data-[size=default]:h-11 focus-visible:bg-white focus-visible:ring-primary/10">
                                  <SelectValue placeholder="Séléctionner" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="M">Masculin</SelectItem>
                                <SelectItem value="F">Féminin</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>

                  {/* Naissance & Localisation */}
                  <div
                    className={
                      activeSteps[formStep].id === "birth_location"
                        ? "space-y-4 "
                        : "hidden"
                    }
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-slate-50 pb-4">
                      <FormField
                        control={form.control}
                        name="dateNaissance"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">
                              Date de naissance *
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="date"
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="lieuNaissance"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">
                              Lieu de naissance *
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Ville / Commune"
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="adresse"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel className="text-xs">
                              Adresse actuelle *
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Lot / Logement"
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>

                  {/* CIN */}
                  <div
                    className={
                      activeSteps[formStep].id === "cin"
                        ? "space-y-4 "
                        : "hidden"
                    }
                  >
                    <div className="p-4 bg-primary/5 text-primary text-xs rounded-lg mb-4">
                      Le numéro CIN est obligatoire pour les étudiants majeurs.
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="cin"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel className="text-xs">
                              Numéro CIN
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="12 Chiffres"
                                maxLength={12}
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="dateDelivrance"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">
                              Délivré le
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="date"
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>

                  {/* Contact */}
                  <div
                    className={
                      activeSteps[formStep].id === "contact"
                        ? "space-y-4 "
                        : "hidden"
                    }
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="telephone"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">
                              Téléphone Personnel *
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="tel"
                                placeholder="03x xx xxx xx"
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel className="text-xs">
                              Email Personnel
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="email"
                                placeholder="exemple@gmail.com"
                                {...field}
                                className="h-11 rounded-lg border-slate-200 bg-slate-50/70 text-sm shadow-none placeholder:text-slate-400 focus-visible:bg-white focus-visible:ring-primary/10"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>

                  <div className="flex gap-4 pt-4 flex-col">
                    {error && (
                      <div role="alert" className="p-3 bg-red-50 border border-red-100 rounded-lg flex items-start gap-3 text-red-600 text-xs mb-2">
                        <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                        <p>{error}</p>
                      </div>
                    )}
                    {formStep === activeSteps.length - 1 ? (
                      <Button
                        type="button"
                        disabled={isLoading || isSubmitting}
                        onClick={() => {
                          form.handleSubmit(onStudentInfoSubmit, (errors) => {
                            console.error("Validation errors:", errors);
                            const firstError = Object.values(errors)[0];
                            if (firstError) {
                              toast.error(`Erreur: ${firstError.message}`);
                            } else {
                              toast.error(
                                "Veuillez vérifier les champs du formulaire.",
                              );
                            }
                          })();
                        }}
                        className="w-full bg-primary hover:bg-primary/90 text-white font-medium h-11 rounded-lg shadow-none"
                      >
                        {isSubmitting ? (
                          <>
                            <Loader compact className="mr-2" />
                            Traitement...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-5 h-5 mr-2" />
                            Terminer l'inscription
                          </>
                        )}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          nextFormStep();
                        }}
                        className="w-full bg-primary hover:bg-primary/90 text-white font-medium h-11 rounded-lg"
                      >
                        Continuer <ArrowRight className="w-4 h-4 ml-2" />
                      </Button>
                    )}
                  </div>
                </form>
              </Form>
            </div>
          </section>
        )}

        {step === "success" && (
          <section
            key="success"
            aria-labelledby="confirmation-title"
            className="mx-auto w-full max-w-lg py-1 text-center sm:py-2"
          >
            <div className="mb-6">
              <h1
                id="confirmation-title"
                tabIndex={-1}
                className="text-xl font-semibold tracking-tight text-slate-900 outline-none sm:text-2xl"
              >
                Inscription enregistrée
              </h1>
              <p className="mt-1 text-sm tabular-nums text-slate-500">
                {academicYear}
              </p>
            </div>

            {photo && (
              <img
                src={photo}
                alt="Photo d’identité"
                width={160}
                height={160}
                className="mx-auto mb-4 size-36 rounded-lg object-cover sm:size-40"
              />
            )}
            <div className="space-y-1">
              <p className="break-words text-lg font-semibold leading-snug text-slate-900 sm:text-xl">
                {enrollmentResult?.nom || form.getValues().nom}
              </p>
              {(enrollmentResult?.prenom || form.getValues().prenom) && (
                <p className="break-words text-base leading-snug text-slate-600">
                  {enrollmentResult?.prenom || form.getValues().prenom}
                </p>
              )}
              <p className="pt-2 text-sm leading-relaxed text-slate-600">
                {(enrollmentResult?.niveau || selectedPortal?.niveau) && (
                  <span className="mr-2 inline-block rounded bg-primary/5 px-1.5 py-0.5 text-xs font-medium text-primary">
                    {enrollmentResult?.niveau || selectedPortal?.niveau}
                  </span>
                )}
                {enrollmentResult?.nomPortail || selectedPortal?.nomPortail}
              </p>
            </div>

            <div className="my-6 border-y border-slate-200/80 py-5">
              <p className="text-xs text-slate-500">Numéro d’inscription</p>
              <p className="mt-1 select-all break-all text-xl font-semibold tabular-nums tracking-tight text-primary sm:text-2xl">
                {enrollmentResult?.numInscription}
              </p>
            </div>

            <div className="mb-6 flex items-start gap-3 border-l-[3px] border-amber-500 bg-amber-50 px-4 py-3 text-left text-sm leading-relaxed text-amber-950">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-700" aria-hidden="true" />
              <p>
                <strong className="font-semibold">Conservez ce numéro d’inscription.</strong>{" "}
                Il est indispensable pour prendre votre <strong className="font-semibold">carte d’étudiant</strong>.
              </p>
            </div>

            <div className="flex flex-col gap-1">
              <Button
                onClick={() => {
                  setStep("selection");
                  setIsLoading(false);
                  setError(null);
                  setEligiblePortals([]);
                  setSelectedPortal(null);
                  setPhoto(null);
                  setRawPhoto(null);
                  setEnrollmentResult(null);
                  setCinRectoImage(null);
                  setCinVersoImage(null);
                  setActeNaissanceImage(null);
                  setHasNoCin(false);
                  setCrop({ x: 0, y: 0 });
                  setZoom(1);
                  setCroppedAreaPixels(null);
                  setMode("choice");
                  setCameraError(false);
                  setL1Data({ baccNum: "", baccYear: "" });
                  setOthersData({ inscriptionNum: "" });
                  setReenrollmentData(null);
                  setFormStep(0);
                  form.reset();
                }}
                className="h-11 w-full rounded-lg bg-primary font-medium text-white shadow-none hover:bg-primary/90"
              >
                Nouvelle inscription
              </Button>
              <Button
                asChild
                variant="link"
                className="h-11 self-center text-sm font-medium text-slate-500 hover:text-primary"
              >
                <Link to="/">Retour à l’accueil</Link>
              </Button>
            </div>
          </section>
        )}
      </Fade>
      {step !== "selection" && step !== "success" && (
        <nav
          aria-label="Étapes de l’inscription"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:static sm:mt-6 sm:border-0 sm:bg-transparent sm:p-0"
        >
          <p
            className={cn(
              "mb-2.5 flex items-baseline gap-3 text-xs text-slate-500",
              stage === 0 && "sm:hidden",
            )}
          >
            <span className="shrink-0 tabular-nums sm:hidden">
              Étape {stage + 1} sur {flow === "others" ? 3 : 4}
            </span>
            {stage > 0 && selectedPortal && (
              <span className="min-w-0 truncate font-medium text-slate-700 sm:whitespace-normal" title={selectedPortal.nomPortail}>
                {selectedPortal.nomPortail}
              </span>
            )}
          </p>
          <ol className={cn("grid gap-2 text-xs sm:gap-4", flow === "others" ? "grid-cols-3" : "grid-cols-4")}>
            {(flow === "others" ? ["Identification", "Paiement", "Photo"] : ["Identification", "Paiement", "Documents", "Informations"]).map(
              (title, index) => (
                <li
                  key={title}
                  aria-current={index === stage ? "step" : undefined}
                  className={cn(
                    "relative min-w-0 border-t-2 border-slate-200 sm:pt-2.5",
                    index <= stage
                      ? "text-primary"
                      : "text-slate-400",
                  )}
                >
                  <motion.span
                    aria-hidden="true"
                    className="absolute -top-0.5 inset-x-0 h-0.5 origin-left bg-primary"
                    initial={false}
                    animate={{ scaleX: index <= stage ? 1 : 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
                  />
                  <span className="sr-only sm:not-sr-only">{title}</span>
                </li>
              ),
            )}
          </ol>
        </nav>
      )}
    </div>
  );
}
