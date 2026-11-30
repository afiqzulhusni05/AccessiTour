import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";

const VIEW = 280; // size of the square frame on screen, px
const OUT = 1024; // size of the square photo that is uploaded, px
const MAX_ZOOM = 4;

type Pos = { x: number; y: number; zoom: number }; // x, y: the photo's top-left corner inside the frame

/** Keeps the photo covering the whole frame: no empty edges, however it is moved or zoomed. */
function clamp(p: Pos, w: number, h: number): Pos {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, p.zoom));
  const s = (VIEW / Math.min(w, h)) * zoom;
  return { zoom, x: Math.min(0, Math.max(VIEW - w * s, p.x)), y: Math.min(0, Math.max(VIEW - h * s, p.y)) };
}

/**
 * Frames a new profile photo before it is uploaded: drag to move it, the slider (or + / −) to zoom, arrow keys to
 * nudge. The round guide shows how it will look; the square inside the frame is what is saved.
 */
export default function PhotoCropper({ file, onDone, onCancel }: {
  file: File;
  onDone: (cropped: File, preview: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [img, setImg] = useState<{ bmp: ImageBitmap; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [pos, setPos] = useState<Pos>({ x: 0, y: 0, zoom: 1 });
  const [busy, setBusy] = useState(false); // making the square photo

  useEffect(() => {
    const d = dialog.current!;
    if (!d.open) d.showModal();
    let live = true, url = "", bmp: ImageBitmap | null = null;
    createImageBitmap(file, { imageOrientation: "from-image" }).then((b) => {
      if (!live) return b.close();
      bmp = b;
      url = URL.createObjectURL(file);
      const s = VIEW / Math.min(b.width, b.height);
      setPos({ zoom: 1, x: (VIEW - b.width * s) / 2, y: (VIEW - b.height * s) / 2 }); // centred
      setImg({ bmp: b, url });
    }).catch(() => live && setFailed(true));
    return () => { live = false; bmp?.close(); if (url) URL.revokeObjectURL(url); };
  }, [file]);

  const w = img?.bmp.width ?? 1, h = img?.bmp.height ?? 1;
  const scale = (VIEW / Math.min(w, h)) * pos.zoom;
  const move = (dx: number, dy: number) => setPos((p) => clamp({ ...p, x: p.x + dx, y: p.y + dy }, w, h));
  /** Zooms around the middle of the frame, so what is in the centre stays there. */
  const zoomTo = (zoom: number) => setPos((p) => {
    const s0 = (VIEW / Math.min(w, h)) * p.zoom, s1 = (VIEW / Math.min(w, h)) * Math.min(MAX_ZOOM, Math.max(1, zoom));
    const cx = (VIEW / 2 - p.x) / s0, cy = (VIEW / 2 - p.y) / s0; // the photo point under the centre
    return clamp({ zoom, x: VIEW / 2 - cx * s1, y: VIEW / 2 - cy * s1 }, w, h);
  });

  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!img || e.button !== 0) return;
    e.preventDefault();
    let lastX = e.clientX, lastY = e.clientY;
    const onMove = (ev: PointerEvent) => { move(ev.clientX - lastX, ev.clientY - lastY); lastX = ev.clientX; lastY = ev.clientY; };
    const onUp = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 30 : 8;
    const k: Record<string, () => void> = {
      ArrowLeft: () => move(step, 0), ArrowRight: () => move(-step, 0), ArrowUp: () => move(0, step), ArrowDown: () => move(0, -step),
      "+": () => zoomTo(pos.zoom + 0.2), "=": () => zoomTo(pos.zoom + 0.2), "-": () => zoomTo(pos.zoom - 0.2),
    };
    if (k[e.key]) { e.preventDefault(); k[e.key](); }
  };

  const save = async () => {
    if (!img || busy) return;
    setBusy(true);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = OUT;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // a transparent PNG goes on white, as the server does
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.drawImage(img.bmp, -pos.x / scale, -pos.y / scale, VIEW / scale, VIEW / scale, 0, 0, OUT, OUT);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.9));
    if (!blob) { setBusy(false); return setFailed(true); }
    const cropped = new File([blob], "profile.jpg", { type: "image/jpeg" });
    onDone(cropped, URL.createObjectURL(cropped));
  };

  return (
    <dialog ref={dialog} className="guide-dialog cropper" aria-labelledby="crop-title" onClose={onCancel}>
      <h2 id="crop-title">{t("pcard.cropTitle")}</h2>
      {failed ? <p role="alert" className="error">{t("pcard.cropFailed")}</p> : (
        <>
          <p className="muted">{t("pcard.cropHint")}</p>
          <div className="cropframe" style={{ width: VIEW, height: VIEW }} onPointerDown={drag} onKeyDown={keys}
            tabIndex={0} role="application" aria-label={t("pcard.cropArea")}>
            {img && <img src={img.url} alt="" draggable={false}
              style={{ width: w * scale, height: h * scale, transform: `translate(${pos.x}px, ${pos.y}px)` }} />}
            <span className="cropmask" aria-hidden="true" />
          </div>
          <label className="cropzoom">
            <span aria-hidden="true">−</span>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={pos.zoom} disabled={!img}
              onChange={(e) => zoomTo(Number(e.target.value))} aria-label={t("pcard.cropZoom")} />
            <span aria-hidden="true">+</span>
          </label>
        </>
      )}
      <footer className="cropbtns">
        <button type="button" className="ghost" onClick={onCancel}>{t("collab.cancel")}</button>
        <button type="button" className="primary" disabled={!img || failed || busy} onClick={save}>{t(busy ? "pcard.cropMaking" : "pcard.cropUse")}</button>
      </footer>
    </dialog>
  );
}
