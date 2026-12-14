"use client";

// T41b: tap the plate. Tap where a missed dish sits; Plate crops around it, CLIP ranks just that spot,
// and spotPicks blends it with the whole-photo ranking.

import { useRef, useState } from "react";
import { toImagePoint, cropBox, spotPicks, type Box, type Scored } from "@/core/spot";

type Dish = { id: number; name: string };

export function TapPlate<D extends Dish>({ imageUrl, full, pickedIds, dishesById, rankCrop, onPick }: {
  imageUrl: string;                              // the shrunk photo /log already shows
  full: Scored[];                                // whole-photo ranking (your scoreDishes output)
  pickedIds: number[];                           // already on the plate
  dishesById: Map<string, D>;                    // dishId (string) -> dish
  rankCrop: (cropUrl: string) => Promise<Scored[]>;   // runs CLIP + scoreDishes on the crop
  onPick: (dish: D) => void;
}) {
  const img = useRef<HTMLImageElement>(null);
  const [mark, setMark] = useState<{ tapX: number; tapY: number; box: Box; scale: number } | null>(null);
  const [picks, setPicks] = useState<Scored[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onTap(e: React.MouseEvent<HTMLImageElement>) {
    const el = img.current;
    if (!el || busy || !el.naturalWidth) return;
    const rect = el.getBoundingClientRect();
    const shown = { w: rect.width, h: rect.height };
    const natural = { w: el.naturalWidth, h: el.naturalHeight };
    const tapShown = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    const p = toImagePoint(tapShown, shown, natural);
    const box = cropBox(p, natural);
    setMark({ tapX: tapShown.x, tapY: tapShown.y, box, scale: shown.w / natural.w });
    setPicks(null);
    setError(null);
    setBusy(true);

    let url: string | null = null;
    try {
      // cut the square out on a canvas, on the phone
      const c = document.createElement("canvas");
      c.width = box.w; c.height = box.h;
      c.getContext("2d")!.drawImage(el, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't cut the photo"))), "image/jpeg", 0.9));
      url = URL.createObjectURL(blob);

      const crop = await rankCrop(url);
      setPicks(spotPicks(crop, full, { exclude: pickedIds.map(String), k: 5 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (url) URL.revokeObjectURL(url);
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ position: "relative", borderRadius: 14, overflow: "hidden" }}>
        <img ref={img} src={imageUrl} alt="Your plate. Tap a dish the list missed." onClick={onTap}
          style={{ width: "100%", display: "block", cursor: "crosshair" }} />
        {mark && (
          <>
            <div aria-hidden="true" style={{
              position: "absolute", left: mark.box.x * mark.scale, top: mark.box.y * mark.scale,
              width: mark.box.w * mark.scale, height: mark.box.h * mark.scale,
              border: "2px solid rgba(255,255,255,0.95)", borderRadius: 12,
              boxShadow: "0 0 0 9999px rgba(18,18,18,0.28)", pointerEvents: "none",
            }} />
            <div aria-hidden="true" style={{
              position: "absolute", left: mark.tapX - 7, top: mark.tapY - 7, width: 14, height: 14, borderRadius: 7,
              background: "#fff", boxShadow: "0 0 0 2px var(--ink)", pointerEvents: "none",
            }} />
          </>
        )}
      </div>

      <div className="muted" style={{ fontSize: 13 }}>
        {busy ? "Looking at that spot…" : mark ? "Tap somewhere else to look again." : "Something missing below? Tap it on the photo."}
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      {picks && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="q" style={{ fontSize: 15 }}>In this spot</div>
          {picks.length === 0 && <div className="muted" style={{ fontSize: 13 }}>Nothing new here. Try search below.</div>}
          {picks.map((s) => {
            const d = dishesById.get(s.dishId);
            if (!d) return null;
            return (
              <button key={s.dishId} type="button" className="option"
                onClick={() => { onPick(d); setPicks((ps) => ps?.filter((x) => x.dishId !== s.dishId) ?? null); }}
                style={{ width: "100%", minHeight: 48, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 14px", textAlign: "left" }}>
                <span>{d.name}</span>
                <span className="muted" style={{ fontSize: 13 }}>{Math.round(s.p * 100)}%</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}