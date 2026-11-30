"use client";

import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Crop = { x: number; y: number; zoom: number };
const initialCrop = { x: 50, y: 50, zoom: 1 };

export default function Photo({
  onSave,
}: {
  onSave: (blob: Blob, preview: string) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>(initialCrop);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  function choose(candidate?: File) {
    if (!candidate) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(candidate.type) ||
      candidate.size > 5 * 1024 * 1024
    ) {
      setError("Scegli un’immagine JPG, PNG o WebP fino a 5 MB.");
      return;
    }
    setError("");
    setImage(null);
    setCrop(initialCrop);
    setFile(candidate);
  }

  useEffect(() => {
    if (!file) return;
    const temporaryUrl = URL.createObjectURL(file);
    const source = new Image();
    source.onload = () => {
      if (source.naturalWidth * source.naturalHeight > 40_000_000) {
        setError(
          "La foto è troppo grande. Scegline una a risoluzione più bassa.",
        );
      } else {
        setImage(source);
      }
    };
    source.onerror = () =>
      setError("Non riesco a leggere questa foto. Scegline un’altra.");
    source.src = temporaryUrl;
    return () => {
      source.onload = null;
      source.onerror = null;
      URL.revokeObjectURL(temporaryUrl);
    };
  }, [file]);

  useEffect(() => {
    const context = canvas.current?.getContext("2d", { alpha: false });
    if (!image || !context) return;
    const side = Math.min(image.naturalWidth, image.naturalHeight) / crop.zoom;
    const sx = ((image.naturalWidth - side) * crop.x) / 100;
    const sy = ((image.naturalHeight - side) * crop.y) / 100;
    context.fillStyle = "#fff8ed";
    context.fillRect(0, 0, 512, 512);
    context.drawImage(image, sx, sy, side, side, 0, 0, 512, 512);
  }, [image, crop]);

  async function save() {
    const output = canvas.current;
    if (!output || busy) return;
    setError("");
    setBusy(true);
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        output.toBlob(
          (data) =>
            data ? resolve(data) : reject(Error("Immagine non valida")),
          "image/jpeg",
          0.85,
        ),
      );
      await onSave(blob, output.toDataURL("image/jpeg", 0.85));
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Caricamento non riuscito. Riprova.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2>
        La tua <em>foto.</em>
      </h2>
      <p>
        È facoltativa. Posizionala come preferisci e controlla il ritaglio
        nell’anteprima.
      </p>
      <label>
        <span className="photo-label">
          <ImagePlus size={17} /> Scegli dalla galleria
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(event) => choose(event.target.files?.[0])}
        />
      </label>
      <label>
        <span className="photo-label">
          <Camera size={17} /> Oppure scatta una foto
        </span>
        <input
          type="file"
          capture="user"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(event) => choose(event.target.files?.[0])}
        />
      </label>
      {image && (
        <>
          <canvas
            ref={canvas}
            width={512}
            height={512}
            className="photo-preview"
            role="img"
            aria-label="Anteprima del ritaglio"
          />
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max="3"
              step=".05"
              value={crop.zoom}
              disabled={busy}
              onChange={(event) =>
                setCrop({ ...crop, zoom: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Posizione orizzontale
            <input
              type="range"
              min="0"
              max="100"
              value={crop.x}
              disabled={busy}
              onChange={(event) =>
                setCrop({ ...crop, x: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Posizione verticale
            <input
              type="range"
              min="0"
              max="100"
              value={crop.y}
              disabled={busy}
              onChange={(event) =>
                setCrop({ ...crop, y: Number(event.target.value) })
              }
            />
          </label>
          <button className="primary" disabled={busy} onClick={save}>
            {busy ? "Salvataggio…" : "Salva la foto"}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
