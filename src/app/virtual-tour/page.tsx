"use client";

import { Suspense, useCallback, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { Collection, CollectionSheetState, Hotspot } from "@/types/virtual-tour";
import {
  collections,
  getCollectionById,
  rooms,
} from "@/data/mock-tour";
import { PanoramaViewer } from "@/components/virtual-tour/PanoramaViewer";
import { RoomControls } from "@/components/virtual-tour/RoomControls";
import { CollectionSheet } from "@/components/collection/CollectionSheet";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useAmbience } from "@/hooks/useAmbience";
import { Button } from "@/components/ui/Button";
import { WelcomeIntro } from "@/components/ui/WelcomeIntro";

const AMBIENCE_URL = "/audio/museum-ambience.mp3";

/**
 * QR/deep-link proof-of-concept (`/c/[collectionId]` redirects here as
 * `?collection=COL-14`). This USED to resolve `primarySceneId`/
 * `deepLinkSceneId` -> `getCollectionPlacement` into a starting room +
 * camera angle, teleporting the visitor straight to the scanned ship's
 * own scene. Master's explicit call (2026-12-03, confirmed via
 * AskUserQuestion after his report of a deep link landing on "scene
 * COL-5" instead of the tour's own starting room): every entry, deep
 * link or not, starts at the SAME place — the tour's normal `rooms[0]`
 * entrance — and the visitor navigates from there like any other
 * visitor. The scanned ship's card still opens automatically once the
 * panorama loads (see `handlePanoramaLoad` below, unchanged) — only the
 * camera/scene jump is gone; `deepLinkCollectionId` and the "Masuk"
 * landing gate (`showDeepLinkIntro`) are untouched and still work off
 * the same URL param. `getCollectionPlacement`/`primarySceneId`/
 * `deepLinkSceneId` stay as dead-but-intact data plumbing — resurrecting
 * the camera jump later, if ever wanted again, is a one-line revert of
 * this function's body, not a new feature.
 */
function resolveDeepLinkEntry(): {
  initialRoomId: string;
  initialCameraOverride?: { pitch: number; yaw: number };
} {
  return { initialRoomId: rooms[0].id };
}

/**
 * F1 wired the full data path —
 *   TourRoom -> PanoramaViewer -> hotspots -> CollectionSheet -> Collection
 * — using local component state (Section 7 of the blueprint; no store
 * needed for Phase 1).
 *
 * F2B: `PanoramaViewer` now owns a single multi-scene tour (all of
 * `rooms`) instead of one room at a time, so this page hands it the whole
 * list plus the starting room id, and mirrors whichever room the tour
 * actually lands on back into `currentRoomId` via `onRoomChange` — the
 * tour's own `scenechange` event is the source of truth (see
 * usePanorama.tsx), this state is a read-only reflection of it, not a
 * second thing that drives navigation.
 *
 * F3: `handleHotspotActivate`'s collection branch (built in F1, dormant
 * through F2A/F2B) is now live — CollectionHotspot taps reach it for real.
 * `selectedCollection` is set to `null` on a lookup miss rather than left
 * alone, and the sheet still opens either way: a dangling `collectionId`
 * must surface as a handled "not found" state in the sheet, not a tap
 * that silently does nothing (see CollectionSheet). `suspendInteraction`
 * on `PanoramaViewer` makes the panorama `inert` while the sheet is open,
 * so background hotspots can't be focused/dragged into confusing states
 * underneath an open dialog.
 */
function VirtualTourPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // QR/deep-link (client request): resolved once, from the URL as it was
  // on first render — see `resolveDeepLinkEntry`'s own doc comment for why
  // a lazy `useState` initializer, not a `useMemo`/plain read, is what
  // "compute once" has to mean here (mirrors how `currentRoomId` below
  // already seeds itself from `rooms[0].id` once and never re-derives).
  const [{ initialRoomId, initialCameraOverride }] = useState(() => resolveDeepLinkEntry());
  // Read once alongside the above, for the "open the sheet once loaded"
  // effect further down — same one-shot-at-mount contract.
  const [deepLinkCollectionId] = useState(() => searchParams.get("collection"));

  // Landing-screen gate for QR/deep-link entries (Master's report,
  // 2026-12-02: entering via a `/c/COL-xx` sticker or a shared
  // `?collection=` link jumped straight to the scanned ship's scene+card,
  // skipping the normal "Museum Bahari — Kunjungan Virtual" / "Masuk"
  // screen every other visitor sees first). Only ever `true` at mount
  // when a deep-link id is present — a normal `/virtual-tour` visit
  // (already reached `/`'s own landing screen to get here) renders
  // exactly as before, no gate shown. Dismissing it never re-navigates
  // or re-fetches anything: the panorama has already been loading behind
  // it (see `initialRoomId`/`initialCameraOverride` above, and
  // `handlePanoramaLoad` below, both unconditional on this flag), so by
  // the time a visitor taps "Masuk" here the right scene — and, once
  // loaded, its collection card — is already in place underneath,
  // exactly like a normal visit's own "Masuk" tap lands mid-room.
  const [showDeepLinkIntro, setShowDeepLinkIntro] = useState(
    () => deepLinkCollectionId !== null,
  );

  const [currentRoomId, setCurrentRoomId] = useState(initialRoomId);
  const [selectedCollection, setSelectedCollection] = useState<Collection | null>(
    null,
  );
  const [sheetState, setSheetState] = useState<CollectionSheetState>("closed");
  // Background ambience (client request): one looping element for the
  // whole tour session, owned by this hook — see its own doc comment for
  // why it lives here (page level, not per-room) and never restarts on
  // scene navigation. `isAmbienceOn`/`onToggleAmbience` below now mirror
  // the element's REAL play state (never an assumed/optimistic flag), so
  // RoomControls' existing speaker button needs no changes of its own.
  const { isPlaying: isAmbienceOn, toggle: toggleAmbience, play: playAmbience } = useAmbience(AMBIENCE_URL);
  const [isLoading] = useState(false);
  const [error] = useState<string | null>(null);

  const handleRoomChange = useCallback((roomId: string) => {
    setCurrentRoomId(roomId);
  }, []);

  // Shared by the physical orange hotspot path (below) and the
  // zone-persistent drawer (see ZoneCollectionsDrawer's onSelect) — a
  // collection opens the exact same sheet regardless of which of the two
  // ever-coexisting entry points it came from.
  const openCollection = useCallback((collectionId: string) => {
    // Always opens the sheet, even if the lookup misses — an entry point
    // with a dangling `collectionId` must not just silently do nothing.
    // CollectionSheet renders a "Koleksi tidak ditemukan." panel when
    // `collection` is null but the sheet isn't closed (see its guard).
    const collection = getCollectionById(collectionId) ?? null;
    setSelectedCollection(collection);
    setSheetState("peek");
  }, []);

  const handleHotspotActivate = useCallback(
    (hotspot: Hotspot) => {
      if (hotspot.type !== "collection") return;
      openCollection(hotspot.collectionId);
    },
    [openCollection],
  );

  // QR/deep-link: opens the SAME CollectionSheet the physical hotspot/zone
  // drawer already open (via the same `openCollection`, no separate sheet
  // logic) — but only once the panorama has actually finished its first
  // load (`PanoramaViewer`'s own `onLoad`, which itself only ever fires
  // once), so the sheet doesn't appear before the scene is visible. A
  // `useRef` guard (not just relying on `onLoad` firing once) makes this
  // resilient even if a future change ever calls `onLoad` more than once.
  const hasOpenedDeepLinkCollection = useRef(false);
  const handlePanoramaLoad = useCallback(() => {
    if (!deepLinkCollectionId) return;
    if (hasOpenedDeepLinkCollection.current) return;
    hasOpenedDeepLinkCollection.current = true;
    openCollection(deepLinkCollectionId);
  }, [deepLinkCollectionId, openCollection]);

  if (isLoading) {
    return (
      <main className="flex min-h-dvh flex-1">
        <LoadingState />
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-dvh flex-1">
        <ErrorState onRetry={() => router.refresh()} />
      </main>
    );
  }

  return (
    // `data-current-room-id` surfaces the mirrored room state on the DOM —
    // genuinely read by nothing in-app yet, but it's the state Section 7
    // of the blueprint asks the frontend to maintain, and having it
    // observable is what let this phase's browser smoke test assert that
    // React and Pannellum's scene state actually stay synchronized.
    <main
      // flex-col (not the row default): `<main>` holds exactly one in-flow
      // child (PanoramaViewer's wrapper below) plus two absolutely-
      // positioned overlays (RoomControls, CollectionSheet) that don't
      // participate in flex layout at all — so direction only matters for
      // that one child, and column direction is what lets it claim height
      // via flex-grow (see PanoramaViewer's wrapper) instead of a
      // percentage `height: 100%`, which doesn't reliably resolve against
      // a flex container whose own height comes from `min-h-dvh` + a
      // flex-item `flex-1` on itself (confirmed via computed-style
      // inspection — `<main>` measured a real, definite 812px, but the
      // percentage-height child still computed to 0px).
      className="relative flex flex-col min-h-dvh flex-1 overflow-hidden bg-deep"
      data-current-room-id={currentRoomId}
    >
      <PanoramaViewer
        rooms={rooms}
        collections={collections}
        // Seeds the tour's starting scene only — must stay the fixed
        // starting room, NOT `currentRoomId`. Feeding the mirrored,
        // navigation-driven state back in here would re-trigger the tour
        // viewer's init effect (see usePanorama.tsx) on every hotspot tap,
        // destroying and recreating the whole viewer exactly like F2A did
        // — the thing F2B's multi-scene tour exists to avoid. Normally
        // `rooms[0].id`; a resolved QR/deep-link (see `resolveDeepLinkEntry`
        // above) is the only thing that ever makes this anything else.
        initialRoomId={initialRoomId}
        // QR/deep-link only — `undefined` for every normal `/virtual-tour`
        // visit, in which case `PanoramaViewer`/`usePanorama` behave exactly
        // as before this feature existed.
        initialCameraOverride={initialCameraOverride}
        onRoomChange={handleRoomChange}
        onHotspotActivate={handleHotspotActivate}
        onLoad={handlePanoramaLoad}
        suspendInteraction={sheetState !== "closed"}
      />

      <RoomControls
        onExit={() => router.push("/")}
        onToggleAmbience={toggleAmbience}
        isAmbienceOn={isAmbienceOn}
      />

      <CollectionSheet
        state={sheetState}
        collection={selectedCollection}
        onExpand={() => setSheetState("full")}
        onClose={() => setSheetState("closed")}
        onOpenTranscript={() => setSheetState("transcript")}
        onCollapseTranscript={() => setSheetState("full")}
      />

      {showDeepLinkIntro && (
        <div className="absolute inset-0 z-50 bg-parchment">
          <WelcomeIntro
            cta={
              <Button
                className="w-full"
                onClick={() => {
                  setShowDeepLinkIntro(false);
                  void playAmbience();
                }}
              >
                Masuk
              </Button>
            }
          />
        </div>
      )}
    </main>
  );
}

/**
 * `VirtualTourPageInner` calls `useSearchParams()` (for the QR/deep-link
 * `?collection=` param), which Next.js requires a `<Suspense>` boundary
 * around in a Client Component page — otherwise a production build fails
 * with "Missing Suspense boundary with useSearchParams". The fallback is
 * the same `LoadingState` the page already showed for its own (currently
 * always-false) `isLoading` branch, so a visitor never sees a different
 * loading affordance depending on which one happens to apply.
 */
export default function VirtualTourPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh flex-1">
          <LoadingState />
        </main>
      }
    >
      <VirtualTourPageInner />
    </Suspense>
  );
}
