import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CameraOff, Image as ImageIcon, RefreshCcw, SwitchCamera, X } from "lucide-react";
import { canvasToJpeg } from "@/lib/imageCompression";
import "./photo-camera.css";

type Phase = "opening" | "ready" | "paused" | "capturing" | "error";

function cameraError(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Autorisez la caméra dans les paramètres du site, puis réessayez. Vous pouvez aussi choisir une photo.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Aucune caméra disponible. Choisissez une photo dans la galerie.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "La caméra est occupée. Fermez les autres applications qui l’utilisent, puis réessayez.";
  }
  return "Impossible d’ouvrir la caméra. Réessayez ou choisissez une photo.";
}

export function PhotoCamera({ onPhoto, onImport, onClose }: {
  onPhoto: (photo: Blob) => void;
  onImport: (photo: File) => void;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("opening");
  const [error, setError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [attempt, setAttempt] = useState(0);
  const view = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const capturing = useRef(false);
  const immersive = useRef(false);
  const closing = useRef(false);

  const stopCamera = useCallback(() => {
    generation.current++;
    stream.current?.getTracks().forEach(track => {
      track.onended = null;
      track.stop();
    });
    stream.current = null;
    if (video.current) {
      video.current.pause();
      video.current.srcObject = null;
    }
  }, []);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    stopCamera();
    onClose();
  }, [onClose, stopCamera]);

  useEffect(() => {
    mounted.current = true;
    const element = view.current;
    const pause = () => {
      stopCamera();
      if (!capturing.current) setPhase("paused");
    };
    const visibility = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", pause);
    return () => {
      mounted.current = false;
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", pause);
      stopCamera();
      if (element && document.fullscreenElement === element) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [stopCamera]);

  useEffect(() => {
    const fullscreen = () => {
      if (document.fullscreenElement === view.current) immersive.current = true;
      else if (immersive.current) {
        immersive.current = false;
        // Android back exits immersive mode first. Treat it as camera back,
        // while allowing permission prompts to interrupt fullscreen on opening.
        if (phase === "ready") close();
      }
    };
    document.addEventListener("fullscreenchange", fullscreen);
    return () => document.removeEventListener("fullscreenchange", fullscreen);
  }, [close, phase]);

  useEffect(() => {
    stopCamera();
    const request = generation.current;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const current = () => mounted.current && !closing.current && request === generation.current;
    const fail = (message: string) => {
      if (!current()) return;
      stopCamera();
      setError(message);
      setPhase("error");
    };
    const start = async () => {
      if (!current()) return;
      if (document.hidden) { setPhase("paused"); return; }
      setPhase("opening");
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        fail(window.isSecureContext
          ? "Ce navigateur ne permet pas d’ouvrir la caméra. Choisissez une photo."
          : "L’accès à la caméra nécessite une connexion HTTPS. Choisissez une photo ou ouvrez le site en HTTPS.");
        return;
      }
      timeout = setTimeout(() => fail("La caméra ne répond pas. Vérifiez son autorisation, puis réessayez."), 20_000);
      try {
        let opened: MediaStream;
        try {
          // Bound the sensor stream itself, before any preview or pixel buffer.
          // Never request a still image at the phone’s native 48–200 MP size.
          opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
            facingMode: { ideal: facing }, width: { ideal: 1600, max: 1920 },
            height: { ideal: 1200, max: 1440 }, frameRate: { ideal: 10, max: 15 },
          } });
        } catch (cause) {
          if (!current() || !(cause instanceof DOMException) || cause.name !== "OverconstrainedError") throw cause;
          opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
            facingMode: { ideal: facing }, width: { ideal: 960, max: 1280 },
            height: { ideal: 720, max: 960 }, frameRate: { ideal: 10, max: 15 },
          } });
        }
        if (!current() || document.hidden || !video.current) {
          opened.getTracks().forEach(track => track.stop());
          return;
        }
        const settings = opened.getVideoTracks()[0]?.getSettings();
        if (settings?.width && settings.height && (settings.width * settings.height > 1920 * 1440 ||
            Math.max(settings.width, settings.height) > 1920)) {
          opened.getTracks().forEach(track => track.stop());
          fail("La caméra ne propose pas de résolution adaptée. Choisissez une photo dans la galerie.");
          return;
        }
        stream.current = opened;
        for (const track of opened.getVideoTracks()) {
          track.onended = () => {
            if (!current()) return;
            stopCamera();
            setPhase("paused");
          };
        }
        video.current.srcObject = opened;
        await video.current.play();
        if (!current()) return;
        clearTimeout(timeout);
        setPhase("ready");
      } catch (cause) { fail(cameraError(cause)); }
      finally { clearTimeout(timeout); }
    };
    // React’s development remount must not leave two camera requests running.
    queueMicrotask(() => { void start(); });
    return () => { clearTimeout(timeout); stopCamera(); };
  }, [attempt, facing, stopCamera]);

  const capture = async () => {
    const preview = video.current;
    if (phase !== "ready" || capturing.current || !stream.current ||
        !preview?.videoWidth || !preview.videoHeight) return;
    capturing.current = true;
    setPhase("capturing");
    const canvas = document.createElement("canvas");
    try {
      const scale = Math.min(1, 1920 / Math.max(preview.videoWidth, preview.videoHeight));
      canvas.width = Math.max(1, Math.round(preview.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(preview.videoHeight * scale));
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Canvas unavailable");
      context.drawImage(preview, 0, 0, canvas.width, canvas.height);
      // Release the video and sensor before JPEG encoding and the crop preview.
      stopCamera();
      const photo = await canvasToJpeg(canvas, 0.95);
      if (mounted.current && !closing.current) onPhoto(photo);
    } catch {
      stopCamera();
      if (mounted.current && !closing.current) {
        setError("Impossible de prendre la photo. Réessayez ou choisissez une photo.");
        setPhase("error");
      }
    } finally {
      canvas.width = canvas.height = 0;
      capturing.current = false;
    }
  };

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
      <Dialog.Portal>
        <Dialog.Content ref={view} id="registration-camera" className="photo-camera" aria-describedby={undefined}
          onCloseAutoFocus={event => {
            event.preventDefault();
            document.getElementById("registration-camera-trigger")?.focus({ preventScroll: true });
          }}
          onPointerDownOutside={event => event.preventDefault()}>
          <header className="photo-camera__header">
            <button type="button" className="photo-camera__icon" aria-label="Fermer la caméra" onClick={close}>
              <X aria-hidden="true" />
            </button>
            <Dialog.Title className="photo-camera__title">Carte d’étudiant</Dialog.Title>
            <span aria-hidden="true" className="photo-camera__spacer" />
          </header>
          <div className="photo-camera__viewfinder">
            <video ref={video} autoPlay muted playsInline aria-label="Aperçu de la caméra"
              className={facing === "user" ? "photo-camera__video photo-camera__video--mirror" : "photo-camera__video"}
              style={{ visibility: phase === "ready" ? "visible" : "hidden" }} />
            {phase === "ready" ? (
              <p className="photo-camera__hint">Placez votre visage au centre</p>
            ) : (
              <div className="photo-camera__message" role={phase === "error" ? "alert" : "status"}>
                {(phase === "paused" || phase === "error") && <CameraOff aria-hidden="true" size={32} />}
                <p>{phase === "error" ? error : phase === "paused" ? "Caméra en pause" : phase === "capturing" ? "Préparation de la photo…" : "Ouverture de la caméra…"}</p>
                {(phase === "paused" || phase === "error") && (
                  <button type="button" className="photo-camera__retry" onClick={() => setAttempt(value => value + 1)}>
                    <RefreshCcw aria-hidden="true" size={18} /> {phase === "paused" ? "Reprendre la caméra" : "Réessayer"}
                  </button>
                )}
              </div>
            )}
          </div>
          <footer className="photo-camera__footer">
            <p className="photo-camera__mode">Photo</p>
            <div className="photo-camera__controls">
              <label className="photo-camera__icon photo-camera__gallery" aria-disabled={phase === "capturing"}>
                <ImageIcon aria-hidden="true" />
                <input type="file" accept="image/*" aria-label="Choisir une photo" disabled={phase === "capturing"}
                  onClick={() => { stopCamera(); setPhase("paused"); }}
                  onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) onImport(file);
                  }} />
              </label>
              <button type="button" className="photo-camera__shutter" aria-label="Prendre la photo"
                disabled={phase !== "ready"} onClick={() => { void capture(); }} />
              <button type="button" className="photo-camera__icon" aria-label="Changer de caméra"
                disabled={phase !== "ready"} onClick={() => { stopCamera(); setFacing(value => value === "user" ? "environment" : "user"); }}>
                <SwitchCamera aria-hidden="true" />
              </button>
            </div>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
