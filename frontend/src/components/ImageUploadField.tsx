import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import type { Area, Point } from "react-easy-crop";
import { ImagePlus, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";

const Cropper = lazy(() => import("react-easy-crop"));
const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const maxSourceSize = 40 * 1024 * 1024;
const maxOutputSize = 5 * 1024 * 1024;
const maxOutputDimension = 2560;

type Props = {
  label: string;
  onImageReady: (file: File) => void | Promise<void>;
  previewUrl?: string;
  buttonLabel?: string;
  className?: string;
};

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("Could not prepare the edited image.")),
      type,
      quality
    );
  });
}

function getRotatedSize(width: number, height: number, rotation: number) {
  const radians = (rotation * Math.PI) / 180;
  return {
    width: Math.abs(Math.cos(radians) * width) + Math.abs(Math.sin(radians) * height),
    height: Math.abs(Math.sin(radians) * width) + Math.abs(Math.cos(radians) * height),
  };
}

function getFileType(file: File) {
  if (file.type) return file.type.toLowerCase();
  const extension = file.name.split(".").pop()?.toLowerCase();
  return extension === "jpg" || extension === "jpeg"
    ? "image/jpeg"
    : extension === "png"
      ? "image/png"
      : extension === "webp"
        ? "image/webp"
        : extension === "gif"
          ? "image/gif"
          : "";
}

async function createEditedImage(
  file: File,
  imageUrl: string,
  crop: Area,
  rotation: number
) {
  const image = new Image();
  image.src = imageUrl;
  await image.decode();
  if (image.naturalWidth > 16_384 || image.naturalHeight > 16_384 ||
    image.naturalWidth * image.naturalHeight > 100_000_000) {
    throw new Error("This image is too large to edit safely. Choose a smaller image.");
  }

  const rotatedSize = getRotatedSize(image.naturalWidth, image.naturalHeight, rotation);
  const rotatedCanvas = document.createElement("canvas");
  rotatedCanvas.width = Math.ceil(rotatedSize.width);
  rotatedCanvas.height = Math.ceil(rotatedSize.height);
  const rotatedContext = rotatedCanvas.getContext("2d");
  if (!rotatedContext) throw new Error("Your browser could not edit this image.");
  rotatedContext.translate(rotatedCanvas.width / 2, rotatedCanvas.height / 2);
  rotatedContext.rotate((rotation * Math.PI) / 180);
  rotatedContext.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);

  const scale = Math.min(1, maxOutputDimension / Math.max(crop.width, crop.height));
  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = Math.max(1, Math.round(crop.width * scale));
  outputCanvas.height = Math.max(1, Math.round(crop.height * scale));
  const outputContext = outputCanvas.getContext("2d");
  if (!outputContext) throw new Error("Your browser could not edit this image.");
  outputContext.drawImage(
    rotatedCanvas,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    outputCanvas.width,
    outputCanvas.height
  );

  const sourceType = getFileType(file);
  let outputType = sourceType === "image/jpeg" || sourceType === "image/webp"
    ? sourceType
    : "image/png";
  let output = await canvasBlob(outputCanvas, outputType, 0.92);
  outputType = output.type || outputType;
  let attempts = 0;

  while (output.size > maxOutputSize && attempts < 6) {
    if (outputType === "image/png") {
      const jpegCanvas = document.createElement("canvas");
      jpegCanvas.width = outputCanvas.width;
      jpegCanvas.height = outputCanvas.height;
      const jpegContext = jpegCanvas.getContext("2d");
      if (!jpegContext) throw new Error("Your browser could not compress this image.");
      jpegContext.fillStyle = "#fff";
      jpegContext.fillRect(0, 0, jpegCanvas.width, jpegCanvas.height);
      jpegContext.drawImage(outputCanvas, 0, 0);
      outputCanvas.width = jpegCanvas.width;
      outputCanvas.height = jpegCanvas.height;
      outputCanvas.getContext("2d")?.drawImage(jpegCanvas, 0, 0);
      outputType = "image/jpeg";
    } else {
      outputCanvas.width = Math.max(1, Math.floor(outputCanvas.width * 0.8));
      outputCanvas.height = Math.max(1, Math.floor(outputCanvas.height * 0.8));
      const resizedContext = outputCanvas.getContext("2d");
      if (!resizedContext) throw new Error("Your browser could not compress this image.");
      if (outputType === "image/jpeg") {
        resizedContext.fillStyle = "#fff";
        resizedContext.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
      }
      resizedContext.drawImage(rotatedCanvas, crop.x, crop.y, crop.width, crop.height, 0, 0, outputCanvas.width, outputCanvas.height);
    }
    output = await canvasBlob(outputCanvas, outputType, 0.86);
    outputType = output.type || outputType;
    attempts += 1;
  }

  if (output.size > maxOutputSize) {
    throw new Error("This crop is still larger than 5 MB. Try a smaller crop.");
  }

  const extension = outputType === "image/jpeg" ? "jpg" : outputType === "image/webp" ? "webp" : "png";
  const name = file.name.replace(/\.[^.]+$/, "") || "edited-image";
  return new File([output], `${name}.${extension}`, { type: outputType, lastModified: Date.now() });
}

export default function ImageUploadField({
  label,
  onImageReady,
  previewUrl,
  buttonLabel = "Choose image",
  className = "",
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrls = useRef<string[]>([]);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [aspect, setAspect] = useState(4 / 5);
  const [freeform, setFreeform] = useState(false);
  const [customAspect, setCustomAspect] = useState(4 / 5);
  const [croppedArea, setCroppedArea] = useState<Area | null>(null);
  const [preview, setPreview] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => {
    objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const clearObjectUrls = useCallback(() => {
    objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.current = [];
  }, []);

  function openFile(file: File | undefined) {
    if (!file) return;
    const type = getFileType(file);
    if (!acceptedImageTypes.has(type)) {
      setError("Choose a JPEG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > maxSourceSize) {
      setError("Choose an image smaller than 40 MB so it can be edited safely.");
      return;
    }
    clearObjectUrls();
    setError("");
    setPendingFile(file);
    const url = URL.createObjectURL(file);
    objectUrls.current.push(url);
    setImageUrl(url);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
    setAspect(4 / 5);
    setFreeform(false);
    setCustomAspect(4 / 5);
    setCroppedArea(null);
    setPreview("");
    setShowPreview(false);
  }

  const closeEditor = useCallback(() => {
    clearObjectUrls();
    setPendingFile(null);
    setImageUrl("");
    setPreview("");
    setShowPreview(false);
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }, [clearObjectUrls]);

  function chooseAspect(value: string) {
    setFreeform(value === "free");
    if (value === "free") {
      setAspect(customAspect);
      return;
    }
    const ratio = value === "square" ? 1 : value === "portrait" ? 4 / 5 : 16 / 9;
    setAspect(ratio);
  }

  async function renderCrop() {
    if (!pendingFile || !imageUrl || !croppedArea) {
      throw new Error("Wait for the image crop to finish loading.");
    }
    return createEditedImage(pendingFile, imageUrl, croppedArea, rotation);
  }

  async function previewCrop() {
    setBusy(true);
    setError("");
    try {
      const file = await renderCrop();
      const url = URL.createObjectURL(file);
      objectUrls.current.push(url);
      setPreview(url);
      setShowPreview(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not prepare the image preview.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCrop() {
    setBusy(true);
    setError("");
    try {
      const file = await renderCrop();
      await onImageReady(file);
      closeEditor();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the edited image.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!pendingFile) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) closeEditor();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pendingFile, busy, closeEditor]);

  return (
    <>
      <div className={className}>
        <span className="block text-sm font-medium text-stone-700">{label}</span>
        {previewUrl && (
          <img src={previewUrl} alt={`${label} preview`} className="mt-2 max-h-36 w-full rounded-lg object-cover" />
        )}
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            aria-label={label}
            onChange={(event) => openFile(event.target.files?.[0])}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => {
              setError("");
              inputRef.current?.click();
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50"
          >
            <ImagePlus size={16} />{buttonLabel}
          </button>
          <span className="min-w-0 break-all text-xs text-stone-500">
            {pendingFile?.name ?? "JPEG, PNG, WebP or GIF · up to 40 MB"}
          </span>
        </div>
        {error && !pendingFile && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
      </div>

      {pendingFile && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-3"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) closeEditor();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="image-editor-title"
            className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-6"
          >
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2 id="image-editor-title" className="text-lg font-semibold text-stone-900">Edit image</h2>
                <p className="mt-1 text-sm text-stone-500">Crop, reposition, zoom, and rotate before saving.</p>
              </div>
              <button type="button" onClick={closeEditor} disabled={busy} aria-label="Close image editor" className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 disabled:opacity-50">
                <X size={20} />
              </button>
            </header>

            <div className="mt-4 overflow-hidden rounded-xl bg-stone-950">
              {showPreview && preview ? (
                <div className="flex h-[min(55dvh,420px)] items-center justify-center p-3">
                  <img src={preview} alt="Edited image preview" className="max-h-full max-w-full object-contain" />
                </div>
              ) : (
                <div className="relative h-[min(55dvh,420px)] min-h-[220px] w-full touch-none">
                  <Suspense fallback={<span className="absolute inset-0 flex items-center justify-center text-sm text-white">Loading image editor...</span>}>
                    <Cropper
                      image={imageUrl}
                      crop={crop}
                      zoom={zoom}
                      rotation={rotation}
                      aspect={aspect}
                      minZoom={1}
                      maxZoom={4}
                      cropShape="rect"
                      showGrid
                      style={{}}
                      classes={{}}
                      restrictPosition
                      mediaProps={{}}
                      cropperProps={{}}
                      zoomSpeed={1}
                      keyboardStep={1}
                      onCropChange={setCrop}
                      onZoomChange={setZoom}
                      onCropComplete={(_area, pixels) => setCroppedArea(pixels)}
                    />
                  </Suspense>
                </div>
              )}
            </div>

            {!showPreview && (
              <div className="mt-4 space-y-4">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">Crop ratio</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      ["free", "Freeform"],
                      ["square", "1:1"],
                      ["portrait", "4:5"],
                      ["landscape", "16:9"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => chooseAspect(value)}
                        aria-pressed={value === "free" ? freeform : !freeform && aspect === (value === "square" ? 1 : value === "portrait" ? 4 / 5 : 16 / 9)}
                        className={`rounded-lg border px-3 py-2 text-sm ${value === "free" ? freeform : !freeform && aspect === (value === "square" ? 1 : value === "portrait" ? 4 / 5 : 16 / 9) ? "border-[#512c58] bg-[#f6edff] text-[#421b4a]" : "border-stone-200 text-stone-600 hover:bg-stone-50"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {freeform && (
                  <label className="block text-sm text-stone-600">
                    Freeform crop width-to-height ratio: {aspect.toFixed(2)}
                    <input
                      type="range"
                      min="0.5"
                      max="2.5"
                      step="0.05"
                      value={aspect}
                      onChange={(event) => {
                        const ratio = Number(event.target.value);
                        setAspect(ratio);
                        setCustomAspect(ratio);
                      }}
                      aria-label="Freeform crop ratio"
                      className="mt-2 block w-full accent-[#512c58]"
                    />
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setRotation((value) => value - 90)} aria-label="Rotate image left" className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50"><RotateCcw size={18} /></button>
                  <button type="button" onClick={() => setRotation((value) => value + 90)} aria-label="Rotate image right" className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50"><RotateCw size={18} /></button>
                  <ZoomOut size={17} className="ml-1 text-stone-500" />
                  <input
                    type="range"
                    min="1"
                    max="4"
                    step="0.01"
                    value={zoom}
                    onChange={(event) => setZoom(Number(event.target.value))}
                    aria-label="Zoom image"
                    className="min-w-24 flex-1 accent-[#512c58]"
                  />
                  <ZoomIn size={17} className="text-stone-500" />
                </div>
              </div>
            )}

            {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

            <footer className="mt-5 flex flex-col-reverse gap-2 border-t border-stone-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="rounded-lg px-3 py-2.5 text-sm font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-50">
                  Choose another
                </button>
                <button type="button" onClick={closeEditor} disabled={busy} className="rounded-lg px-3 py-2.5 text-sm font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-50">
                  Cancel
                </button>
              </div>
              {showPreview ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowPreview(false)} disabled={busy} className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700">
                    Back to edit
                  </button>
                  <button type="button" onClick={() => void saveCrop()} disabled={busy} className="rounded-lg bg-[#512c58] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                    {busy ? "Saving..." : "Save image"}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => void previewCrop()} disabled={busy || !croppedArea} className="rounded-lg bg-[#512c58] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                  {busy ? "Preparing..." : "Preview crop"}
                </button>
              )}
            </footer>
            <p className="mt-3 text-xs text-stone-400">Edited images are saved at up to 5 MB. Animated GIFs are saved as a still image.</p>
          </section>
        </div>
      )}
    </>
  );
}
