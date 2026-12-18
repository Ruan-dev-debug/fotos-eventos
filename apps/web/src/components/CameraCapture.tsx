import { useEffect, useRef, useState } from "react";

interface Props {
  onCapture: (photo: Blob) => void;
  onCancel: () => void;
}

/** Câmera do computador/celular (só funciona em https ou localhost). Desliga a câmera ao sair. */
export function CameraCapture({ onCapture, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } }, audio: false })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        const video = videoRef.current;
        if (video) {
          video.srcObject = s;
          void video.play?.().catch(() => undefined);
        }
        setReady(true);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(
          err.name === "NotAllowedError"
            ? "Você não permitiu o uso da câmera. Libere nas configurações do navegador ou escolha uma foto."
            : "Não conseguimos abrir a câmera. Escolha uma foto do aparelho.",
        );
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => blob && onCapture(blob), "image/jpeg", 0.92);
  }

  if (error) {
    return (
      <div className="camera" role="alert">
        <p className="camera-error">{error}</p>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Voltar
        </button>
      </div>
    );
  }

  return (
    <div className="camera">
      <div className="camera-frame">
        <video ref={videoRef} playsInline muted aria-label="Prévia da câmera" />
        <span className="camera-guide" aria-hidden="true" />
      </div>
      <p className="muted">Centralize o rosto, com boa luz e sem óculos escuros ou boné.</p>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={capture} disabled={!ready}>
          {ready ? "Tirar foto" : "Abrindo a câmera…"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
