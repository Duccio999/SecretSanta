"use client";

import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  AvatarError,
  avatarLimit,
  avatarProgress,
  type AvatarDraft,
  type AvatarStage,
} from "@/lib/avatar";
import {
  cropPixels,
  initialCrop,
  maxZoom,
  moveCrop,
  sourceRegion,
  type Crop,
  type Point,
  type Size,
} from "@/lib/photo-crop";

const acceptedImages =
  "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.heic,.heif";
const maxInputBytes = 30 * 1024 * 1024;
const maxEditingEdge = 2048;

type ImageSource = Size & { drawable: CanvasImageSource };

function prepareSource(image: HTMLImageElement): ImageSource {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height || width * height > 64_000_000) {
    throw new Error(
      "Foto troppo grande per il ritaglio. Esportala a una risoluzione più bassa e riprova.",
    );
  }
  if (Math.max(width, height) <= maxEditingEdge)
    return { drawable: image, width, height };

  const scale = maxEditingEdge / Math.max(width, height);
  const resized = document.createElement("canvas");
  resized.width = Math.max(1, Math.round(width * scale));
  resized.height = Math.max(1, Math.round(height * scale));
  const context = resized.getContext("2d");
  if (!context) throw new Error("Il browser non riesce a elaborare la foto.");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, resized.width, resized.height);
  return { drawable: resized, width: resized.width, height: resized.height };
}

function drawCrop(canvas: HTMLCanvasElement, source: ImageSource, crop: Crop) {
  const context = canvas.getContext("2d", { alpha: false });
  if (!context)
    throw new AvatarError(
      "prepare",
      "Non riesco a preparare il ritaglio su questo browser.",
    );
  const { x, y, side } = sourceRegion(source, crop);
  context.fillStyle = "#fff8ed";
  context.fillRect(0, 0, cropPixels, cropPixels);
  context.imageSmoothingQuality = "high";
  context.drawImage(
    source.drawable,
    x,
    y,
    side,
    side,
    0,
    0,
    cropPixels,
    cropPixels,
  );
}

function encodeCrop(canvas: HTMLCanvasElement): Promise<AvatarDraft> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (
          !blob ||
          blob.type !== "image/jpeg" ||
          blob.size === 0 ||
          blob.size > avatarLimit
        ) {
          reject(
            new AvatarError(
              "prepare",
              "Non riesco a creare un JPEG valido. Scegli un’altra foto e riprova.",
            ),
          );
          return;
        }
        const reader = new FileReader();
        reader.onload = () =>
          resolve({ blob, preview: String(reader.result), checkpoint: "new" });
        reader.onerror = () =>
          reject(
            new AvatarError(
              "prepare",
              "Non riesco a preparare l’anteprima della foto.",
            ),
          );
        reader.readAsDataURL(blob);
      },
      "image/jpeg",
      0.86,
    );
  });
}

function gesture(
  points: Map<number, Point>,
): { center: Point; distance: number } | undefined {
  const [a, b] = points.values();
  if (!a) return undefined;
  if (!b) return { center: a, distance: 0 };
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

export default function Photo({
  onSave,
}: {
  onSave: (
    draft: AvatarDraft,
    progress: (stage: AvatarStage) => void,
  ) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState<ImageSource | null>(null);
  const [crop, setCrop] = useState(initialCrop);
  const [decodeError, setDecodeError] = useState("");
  const [saveError, setSaveError] = useState<AvatarError>();
  const [stage, setStage] = useState<AvatarStage>();
  const pending = useRef(false);
  const prepared = useRef<AvatarDraft | null>(null);
  const cropRef = useRef(initialCrop);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const busy = !!stage;

  function updateCrop(next: Crop) {
    cropRef.current = next;
    prepared.current = null;
    setSaveError(undefined);
    setCrop(next);
  }

  function choose(candidate?: File) {
    if (!candidate || pending.current) return;
    if (
      candidate.size > maxInputBytes ||
      candidate.size === 0 ||
      !(candidate.type
        ? /^image\/(jpeg|png|webp|avif|heic|heif)$/.test(candidate.type)
        : /\.(jpe?g|png|webp|avif|heic|heif)$/i.test(candidate.name))
    ) {
      setDecodeError("Scegli una fotografia compatibile fino a 30 MB.");
      return;
    }
    setDecodeError("");
    setSource(null);
    updateCrop(initialCrop);
    setFile(candidate);
  }

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        setSource(prepareSource(image));
      } catch (error) {
        setDecodeError(
          error instanceof Error
            ? error.message
            : "Non riesco a preparare questa foto.",
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setDecodeError(
        "Il browser non riesce a leggere questa foto. Se è in formato HEIC, esportala in JPEG e riprova.",
      );
    };
    image.src = url;
    return () => {
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (source && canvas.current) {
      try {
        drawCrop(canvas.current, source, crop);
      } catch {
        setDecodeError("Non riesco a mostrare il ritaglio su questo browser.");
      }
    }
  }, [source, crop]);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };
  }

  function startGesture(event: PointerEvent<HTMLCanvasElement>) {
    if (
      pending.current ||
      (event.pointerType === "mouse" && event.button !== 0) ||
      pointers.current.size >= 2
    )
      return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, point(event));
  }

  function changeGesture(event: PointerEvent<HTMLCanvasElement>) {
    if (pending.current || !source || !pointers.current.has(event.pointerId))
      return;
    const previous = gesture(pointers.current);
    pointers.current.set(event.pointerId, point(event));
    const current = gesture(pointers.current);
    if (!previous || !current) return;
    const scale =
      previous.distance > 0 && current.distance > 0
        ? current.distance / previous.distance
        : 1;
    updateCrop(
      moveCrop(source, cropRef.current, previous.center, current.center, scale),
    );
  }

  function endGesture(event: PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(event.pointerId);
  }

  async function save() {
    const output = canvas.current;
    if (!output || !source || pending.current) return;
    pending.current = true;
    pointers.current.clear();
    setSaveError(undefined);
    setStage("prepare");
    try {
      if (!prepared.current) {
        drawCrop(output, source, cropRef.current);
        prepared.current = await encodeCrop(output);
      }
      await onSave(prepared.current, setStage);
    } catch (error) {
      setSaveError(
        error instanceof AvatarError
          ? error
          : new AvatarError(
              "prepare",
              "Non riesco a preparare la foto. Scegline un’altra e riprova.",
            ),
      );
    } finally {
      pending.current = false;
      setStage(undefined);
    }
  }

  const buttonText =
    prepared.current?.checkpoint === "uploaded"
      ? "Riprova il collegamento"
      : prepared.current?.checkpoint === "linked"
        ? "Riprova l’anteprima"
        : "Salva la foto";

  return (
    <>
      <h2>
        La tua <em>foto.</em>
      </h2>
      <p>È facoltativa. Sceglila dalla galleria o scattane una.</p>
      <div className="photo-sources">
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => gallery.current?.click()}
        >
          <ImagePlus size={18} aria-hidden /> Scegli dalla galleria
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => camera.current?.click()}
        >
          <Camera size={18} aria-hidden /> Scatta una foto
        </button>
        <input
          ref={gallery}
          hidden
          type="file"
          aria-label="File dalla galleria"
          accept={acceptedImages}
          disabled={busy}
          onChange={(event) => {
            choose(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }}
        />
        <input
          ref={camera}
          hidden
          type="file"
          aria-label="File dalla fotocamera"
          accept={acceptedImages}
          capture="user"
          disabled={busy}
          onChange={(event) => {
            choose(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }}
        />
      </div>
      {source && (
        <>
          <canvas
            ref={canvas}
            width={cropPixels}
            height={cropPixels}
            className="photo-preview"
            role="img"
            aria-label="Anteprima del ritaglio"
            aria-describedby="crop-hint"
            onPointerDown={startGesture}
            onPointerMove={changeGesture}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
            onLostPointerCapture={endGesture}
          />
          <p className="photo-hint" id="crop-hint">
            Trascina la foto con un dito e usa due dita per lo zoom. Puoi anche
            usare i cursori.
          </p>
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max={maxZoom}
              step=".01"
              value={crop.zoom}
              disabled={busy}
              onChange={(event) =>
                updateCrop({
                  ...cropRef.current,
                  zoom: Number(event.target.value),
                })
              }
            />
          </label>
          <label>
            Posizione orizzontale
            <input
              type="range"
              min="0"
              max="100"
              step="any"
              value={crop.x}
              disabled={busy}
              onChange={(event) =>
                updateCrop({
                  ...cropRef.current,
                  x: Number(event.target.value),
                })
              }
            />
          </label>
          <label>
            Posizione verticale
            <input
              type="range"
              min="0"
              max="100"
              step="any"
              value={crop.y}
              disabled={busy}
              onChange={(event) =>
                updateCrop({
                  ...cropRef.current,
                  y: Number(event.target.value),
                })
              }
            />
          </label>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={save}
          >
            {busy ? "Salvataggio…" : buttonText}
          </button>
        </>
      )}
      {stage && (
        <p className="photo-progress" role="status">
          <span aria-hidden />
          {avatarProgress[stage]}
        </p>
      )}
      {decodeError && <p role="alert">{decodeError}</p>}
      {saveError && <p role="alert">{saveError.message}</p>}
    </>
  );
}
