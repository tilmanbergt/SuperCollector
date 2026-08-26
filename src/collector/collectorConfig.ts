export const COLLECTOR_NOTE_PATH =
  '/storage/emulated/0/Note/2 Areas/Supernote Plugins/Collector.note';

export const COLLECTOR_PAGE_TEMPLATE = 'style_white';

/**
 * Zero-based page index.
 *
 * 0 means page 1 in the visible Supernote UI.
 * Change this when you want another fixed collector page.
 */
export const COLLECTOR_FIXED_TARGET_PAGE = 0;

/**
 * Pixel-coordinate insertion area on the fixed collector page.
 *
 * This is intentionally conservative for A5X portrait 1404 x 1872.
 * Adjust later after testing.
 */
export const COLLECTOR_INSERT_RECT = {
  left: 96,
  top: 96,
  right: 1308,
  bottom: 1776,
};

export const COLLECTOR_LAYOUT = {
  targetLeft: 96,
  targetTop: 96,
  maxTargetWidth: 1200,
  verticalGap: 32,
};

export const COLLECTOR_LINK_LAYOUT = {
  fontSize: 24,
  height: 34,
  width: 360,
  gapBelowLink: 12,

  /**
   * Source page link placement.
   * The link is placed just below the original lasso rect when possible.
   */
  sourceLinkGapFromLasso: 12,
  sourceLinkLeftFallback: 96,
  sourceLinkTopFallback: 96,
};