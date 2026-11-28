"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, LoaderCircle, Trash2, Upload, X } from "lucide-react";
import Image from "next/image";
import "./avatar-photo-editor.css";

export default function AvatarPhotoEditor({
  photoUrl,
  initials,
  label,
  onSave,
  onRemove,
}: {
  photoUrl: string;
  initials: string;
  label: string;
  onSave: (file: File) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [cropX, setCropX] = useState(50);
  const [cropY, setCropY] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [previewReady, setPreviewReady] = useState(false);

  useEffect(() => {
    if (!previewUrl) return;
    setPreviewReady(false);
    const image = new window.Image();
    image.onload = () => {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) {
        setError("Could not preview this image in your browser.");
        return;
      }
      const cropSize = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
      const left = (image.naturalWidth - cropSize) * cropX / 100;
      const top = (image.naturalHeight - cropSize) * cropY / 100;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, left, top, cropSize, cropSize, 0, 0, canvas.width, canvas.height);
      setPreviewReady(true);
      setError("");
    };
    image.onerror = () => {
      setPreviewReady(false);
      setError("Could not read the selected image.");
    };
    image.src = previewUrl;
  }, [previewUrl, cropX, cropY, zoom]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function chooseFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG, or WEBP image.");
      return;
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setError("Profile photos must be smaller than 5 MB.");
      return;
    }
    setCropX(50);
    setCropY(50);
    setZoom(1);
    setPreviewUrl(URL.createObjectURL(file));
    setError("");
  }

  function closeEditor() {
    setPreviewUrl("");
    setPreviewReady(false);
    setError("");
  }

  async function savePhoto() {
    const canvas = canvasRef.current;
    if (!canvas || !previewReady) return;
    setSaving(true);
    setError("");
    try {
      const output = document.createElement("canvas");
      output.width = 512;
      output.height = 512;
      const context = output.getContext("2d");
      if (!context) throw new Error("Could not prepare the cropped photo.");
      context.drawImage(canvas, 0, 0, output.width, output.height);
      const blob = await new Promise<Blob | null>(resolve => output.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) throw new Error("Could not prepare the cropped photo.");
      await onSave(new File([blob], "profile-photo.jpg", { type: "image/jpeg" }));
      closeEditor();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this photo.");
    } finally {
      setSaving(false);
    }
  }

  async function removePhoto() {
    if (!window.confirm("Remove this profile photo?")) return;
    setSaving(true);
    setError("");
    try {
      await onRemove();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not remove this photo.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="avatar-photo-editor">
    <div className="avatar-photo-current" aria-label={photoUrl ? `${label} photo` : `${label} avatar`}>
      {photoUrl ? <Image src={photoUrl} alt="" width={58} height={58} unoptimized /> : <span>{initials || <ImagePlus size={22} />}</span>}
    </div>
    <div className="avatar-photo-actions">
      <button type="button" className="secondary-action" onClick={() => galleryRef.current?.click()} disabled={saving}><Upload size={15} />{photoUrl ? "Change Photo" : "Upload Photo"}</button>
      <button type="button" className="secondary-action" onClick={() => cameraRef.current?.click()} disabled={saving}><Camera size={15} />Take Photo</button>
      {photoUrl && <button type="button" className="avatar-remove-action" onClick={() => void removePhoto()} disabled={saving}><Trash2 size={15} />Remove Photo</button>}
      <input ref={galleryRef} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseFile} aria-label={`Choose ${label} photo`} />
      <input ref={cameraRef} hidden type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={chooseFile} aria-label={`Take ${label} photo`} />
    </div>
    {error && !previewUrl && <p className="avatar-crop-error" role="alert">{error}</p>}
    {previewUrl && <div className="modal-backdrop avatar-crop-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) closeEditor(); }}>
      <section className="avatar-crop-modal" role="dialog" aria-modal="true" aria-labelledby="avatar-crop-title">
        <header><div><h2 id="avatar-crop-title">Preview and crop photo</h2><p>Adjust the square crop before saving.</p></div><button type="button" className="close-modal" onClick={closeEditor} disabled={saving} aria-label="Close photo editor"><X size={18} /></button></header>
        <div className="avatar-crop-preview"><canvas ref={canvasRef} width={512} height={512} /></div>
        <div className="avatar-crop-controls">
          <label>Zoom<input type="range" min="1" max="3" step="0.05" value={zoom} onChange={event => setZoom(Number(event.target.value))} /></label>
          <label>Horizontal position<input type="range" min="0" max="100" value={cropX} onChange={event => setCropX(Number(event.target.value))} /></label>
          <label>Vertical position<input type="range" min="0" max="100" value={cropY} onChange={event => setCropY(Number(event.target.value))} /></label>
        </div>
        {error && <p className="avatar-crop-error" role="alert">{error}</p>}
        <footer><button type="button" className="secondary-action" onClick={closeEditor} disabled={saving}>Cancel</button><button type="button" className="primary-action" onClick={() => void savePhoto()} disabled={saving || !previewReady}>{saving && <LoaderCircle size={15} className="lead-search-spinner" />}{saving ? "Saving…" : "Save Photo"}</button></footer>
      </section>
    </div>}
  </div>;
}
