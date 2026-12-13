/**
 * Coordinates ownership of the single shared LevelPlay banner ad unit across
 * screens (Home, History, Profile, Cart Detail).
 *
 * All four screens use the same LevelPlay banner ad unit ID. During tab
 * switches or stack transitions, the outgoing screen blurs in the same render
 * cycle that the incoming screen focuses. Without a short handoff settle
 * window, the incoming native `LevelPlayBannerAdView` can initialize and call
 * `loadAd()` while the outgoing native banner is still tearing down on the UI
 * thread, causing LevelPlay to drop or fail the load.
 */

const HANDOFF_SETTLE_MS = 180;

let nextOwnerId = 1;
let activeOwnerId: number | null = null;
let lastReleaseTimestamp = 0;

export function createBannerOwnerId(): number {
  return nextOwnerId++;
}

/**
 * Claims ownership of the banner slot and returns how many milliseconds the
 * caller should wait before mounting its native banner view.
 */
export function claimBannerSlot(ownerId: number): number {
  const hadOtherOwner = activeOwnerId !== null && activeOwnerId !== ownerId;
  activeOwnerId = ownerId;

  if (hadOtherOwner) {
    return HANDOFF_SETTLE_MS;
  }

  if (lastReleaseTimestamp === 0) {
    return 0;
  }

  const elapsed = Date.now() - lastReleaseTimestamp;
  return Math.max(0, HANDOFF_SETTLE_MS - elapsed);
}

/** Releases ownership and records the teardown timestamp for the next screen. */
export function releaseBannerSlot(ownerId: number): void {
  lastReleaseTimestamp = Date.now();
  if (activeOwnerId === ownerId) {
    activeOwnerId = null;
  }
}

export function isBannerSlotOwner(ownerId: number): boolean {
  return activeOwnerId === ownerId;
}

/** @internal Resets module state for deterministic unit tests. */
export function __resetForTests(): void {
  nextOwnerId = 1;
  activeOwnerId = null;
  lastReleaseTimestamp = 0;
}
