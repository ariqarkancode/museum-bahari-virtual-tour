import type { Collection } from "@/types/virtual-tour";
import { IconButton } from "@/components/ui/IconButton";
import { AudioGuidePlayer } from "@/components/audio/AudioGuidePlayer";
import { CollectionImage } from "./CollectionImage";
import { getCollectionDisplayDescription, getCollectionDisplayTitle } from "@/lib/collection";

type CollectionDetailProps = {
  collection: Collection;
  onClose: () => void;
  /**
   * Accepted for contract stability with CollectionSheet/page.tsx, which
   * already wire it to the existing "transcript" sheet state — but F3
   * explicitly excludes implementing transcript, so nothing here renders
   * an entry point into it yet. Reconnecting it later is a one-line change.
   */
  onOpenTranscript?: () => void;
};

/**
 * Full state: photo, title, description, audio player. Reads as a museum
 * information panel — no cross-navigation CTA lives here ("Explore Next"
 * was removed and never comes back, per Wireframe Set v0.2 R1).
 *
 * F4: none of the 28 current collections have a `description` (no
 * fabricated copy) — rather than leaving a blank gap in a layout that's
 * always shown a description block, this shows a neutral, honestly-worded
 * placeholder ("brief's option B — description block is part of the
 * established Full-state rhythm, title -> body -> divider -> audio).
 * `officialName`/`officialDescription` are read first wherever they
 * exist (see lib/collection.ts) — currently always `undefined`.
 *
 * The audio player renders (Hi-Fi Design v1.0 shows one in this state)
 * but is visually disabled — audio is out of scope through F4; see
 * AudioGuidePlayer's own comment for why disabled beats silently inert.
 */
export function CollectionDetail({ collection, onClose }: CollectionDetailProps) {
  const title = getCollectionDisplayTitle(collection);
  const description = getCollectionDisplayDescription(collection);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between px-4 pt-1">
        <span aria-hidden="true" />
        <IconButton
          label="Tutup"
          onClick={onClose}
          icon={
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true">
              <path
                d="M6 6l12 12M18 6L6 18"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
              />
            </svg>
          }
        />
      </div>

      {/* Box-fit fix (Master's report, 2026-12-02/03, three rounds):
          round 1 forced a box height (`h-26`, then `h-80`) — leaves empty
          bars whenever the photo's real aspect ratio doesn't match that
          box. Round 2 kept `h-auto` (own aspect ratio, correct) but added
          `max-h-[50vh]` as a desktop safety cap — round 3's own live
          check (2026-12-03) found THAT cap is what was still leaving
          Master's reported side white space: once a photo's full-width
          height exceeds 50vh, the img's own replaced-element sizing
          clamps height to the cap and recomputes WIDTH back down to keep
          the aspect ratio — exactly the gap Master kept seeing, just
          moved from vertical to horizontal. Master's requirement has
          been the same every round and takes priority over any height
          concern he's never raised: full width, zero white space, period.
          Fix: no cap at all. `w-full h-auto` — width is always 100%,
          height is always whatever that implies, no clamp to fight it.
          `shrink-0` stays: this block sits OUTSIDE the scrollable text
          region below (its own `overflow-y-auto` div), in normal
          document flow, so it can never become sticky/fixed and cover
          the text while scrolling — a tall photo just pushes the text
          start down, never over it. */}
      <CollectionImage
        src={collection.detailImage}
        alt={title}
        fit="contain"
        className="w-full h-auto shrink-0"
      />

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {/* Font fix (Master's report, 2026-12-02): "font-display" (Fraunces,
            the same ornate serif used for the landing page's "MUSEUM
            BAHARI" branding) looked out of place as a ship title read
            inline with plain body text — changed to "font-body" (Inter).
            Scoped to just this h2 (and CollectionPeek's matching title
            below), not the shared --font-display CSS variable, so the
            landing page's own branding is untouched. */}
        <h2 className="font-body text-xl font-semibold text-ink">{title}</h2>
        {description ? (
          <p className="mt-2 text-sm leading-relaxed text-ink">{description}</p>
        ) : (
          <p className="mt-2 text-sm italic text-ink-muted">
            Deskripsi koleksi akan ditambahkan setelah validasi kurator.
          </p>
        )}

        <div className="mt-4 border-y border-border py-3">
          <AudioGuidePlayer collection={collection} />
        </div>
      </div>
    </div>
  );
}
