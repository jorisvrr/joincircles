"use client";
import { useRef } from "react";
import type { Photo } from "./upload";
import { Icon } from "./icons";

/** Photos in a post or message. Tapping one opens them full screen, to swipe through. */
export function Photos({ sources, by }: { sources: string[]; by: string }) {
  const viewer = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  if (!sources.length) return null;
  return (
    <>
      <div className="media" data-count={Math.min(sources.length, 4)}>
        {sources.slice(0, 4).map((src, i) => (
          <button
            key={src}
            type="button"
            aria-label={`Photo ${i + 1} of ${sources.length} by ${by}`}
            onClick={() => {
              viewer.current?.showModal();
              track.current?.scrollTo({ left: track.current.clientWidth * i, behavior: "instant" });
            }}
          >
            <img src={src} alt="" loading="lazy" decoding="async" />
            {i === 3 && sources.length > 4 && <span className="rest">+{sources.length - 4}</span>}
          </button>
        ))}
      </div>
      <dialog ref={viewer} className="viewer" aria-label={"Photos by " + by}>
        <form method="dialog">
          <button className="round" aria-label="Close">
            <Icon name="close" />
          </button>
        </form>
        <div className="track" ref={track} tabIndex={0} role="group" aria-label="Photos">
          {sources.map((src, i) => (
            <img key={src} src={src} alt={`Photo ${i + 1} of ${sources.length}`} loading="lazy" decoding="async" />
          ))}
        </div>
      </dialog>
    </>
  );
}

/** Photos added to something being written, each of which can still be taken out. */
export function Added({ photos, onRemove, onMove }: { photos: Photo[]; onRemove: (photo: Photo) => void; onMove?: (photo: Photo, by: -1 | 1) => void }) {
  if (!photos.length) return null;
  return (
    <ul className="added" aria-label="Photos added">
      {photos.map((p, i) => (
        <li key={p.path}>
          <img src={p.preview} alt="" />
          <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onRemove(p)}>
            <Icon name="close" />
          </button>
          {onMove && i > 0 && (
            <button type="button" className="earlier" aria-label={`Move photo ${i + 1} earlier`} onClick={() => onMove(p, -1)}>
              <Icon name="back" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
