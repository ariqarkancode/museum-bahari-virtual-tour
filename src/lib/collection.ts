import type { Collection } from "@/types/virtual-tour";

/**
 * Prefers curator-approved metadata once it exists; falls back to the
 * development title until then. `officialName` is always `undefined` in
 * the current prototype (F4) — nothing fabricates it — so today this
 * always resolves to `title`, but every call site already reads through
 * this function rather than `collection.title` directly, so nothing
 * downstream needs to change the day real metadata lands.
 */
export function getCollectionDisplayTitle(collection: Collection): string {
  return collection.officialName ?? collection.title;
}

/**
 * Same preference order for the description: curator-approved text first,
 * then the development description, then the one-line visual-only
 * `shortDescription` (Master's direction, 2026-11-25 — most collections
 * only ever had `shortDescription` filled in, so the Full-state popup
 * was showing the "awaiting curator validation" placeholder for nearly
 * every collection even though a plain visual line already existed;
 * falling back here fixes all of them at once instead of duplicating
 * text into `description` record-by-record). `undefined` only if none of
 * the three exist. Callers must still handle the `undefined` case
 * explicitly (hide the block, or show the neutral placeholder) — never
 * invent text here.
 */
export function getCollectionDisplayDescription(collection: Collection): string | undefined {
  return collection.officialDescription ?? collection.description ?? collection.shortDescription;
}
