import {PluginFileAPI, PointUtils} from 'sn-plugin-lib';
import type {Size} from 'sn-plugin-lib';
import {COLLECTOR_LAYOUT} from './collectorConfig';
import {
  type CapturedGeometryItem,
  type CapturedLassoItem,
  type CapturedStrokeItem,
  type CapturedTextBoxItem,
} from './capturedLasso';
import {logDebug} from './debugLog';
import type {Point, Rect} from './geometry';

export type CollectorPlacement = {
  sourcePageSize: Size;
  targetPageSize: Size;
  contentBounds: Rect;
  pixelDelta: Point;

  /**
   * Fast path for moving stroke points.
   *
   * Stroke sample points are stored in EMR coordinates.
   * Text boxes and geometries are positioned in pixel coordinates.
   *
   * When source and target page sizes are equal, a pixel delta can be converted
   * once into an EMR delta and then applied directly to every stroke point.
   * This avoids doing EMR -> pixel -> EMR for every single stroke point.
   */
  emrDelta?: Point;
};

function includePointInBounds(bounds: Rect | null, point: Point): Rect {
  if (!bounds) {
    return {
      left: point.x,
      top: point.y,
      right: point.x,
      bottom: point.y,
    };
  }

  return {
    left: Math.min(bounds.left, point.x),
    top: Math.min(bounds.top, point.y),
    right: Math.max(bounds.right, point.x),
    bottom: Math.max(bounds.bottom, point.y),
  };
}

function includeRectInBounds(bounds: Rect | null, rect: Rect): Rect {
  let nextBounds = includePointInBounds(bounds, {
    x: rect.left,
    y: rect.top,
  });

  nextBounds = includePointInBounds(nextBounds, {
    x: rect.right,
    y: rect.bottom,
  });

  return nextBounds;
}

function requireApiResult<T>(
  label: string,
  response: {success: boolean; result?: T; error?: {message: string}},
): T {
  logDebug(`${label} response`, {
    success: response.success,
    hasResult: response.result !== undefined && response.result !== null,
    error: response.error?.message ?? null,
  });

  if (
    !response.success ||
    response.result === undefined ||
    response.result === null
  ) {
    throw new Error(response.error?.message ?? `${label} failed.`);
  }

  return response.result;
}

/**
 * For bounds we still need pixel coordinates, because text boxes/geometries
 * and COLLECTOR_LAYOUT are pixel-based.
 *
 * This is still per stroke point, but only once during placement calculation.
 * The much more expensive second loop during cloning is optimized below via
 * emrDelta.
 */
function includeStrokeBounds(
  bounds: Rect | null,
  item: CapturedStrokeItem,
  sourcePageSize: Size,
): Rect | null {
  let emrBounds: Rect | null = null;

  for (const emrPoint of item.points) {
    emrBounds = includePointInBounds(emrBounds, emrPoint);
  }

  if (!emrBounds) {
    return bounds;
  }

  const topLeft = PointUtils.emrPoint2Android(
    {x: emrBounds.left, y: emrBounds.top},
    sourcePageSize,
  ) as Point;

  const bottomRight = PointUtils.emrPoint2Android(
    {x: emrBounds.right, y: emrBounds.bottom},
    sourcePageSize,
  ) as Point;

  return includeRectInBounds(bounds, {
    left: Math.min(topLeft.x, bottomRight.x),
    top: Math.min(topLeft.y, bottomRight.y),
    right: Math.max(topLeft.x, bottomRight.x),
    bottom: Math.max(topLeft.y, bottomRight.y),
  });
}

function includeTextBounds(
  bounds: Rect | null,
  item: CapturedTextBoxItem,
): Rect {
  return includeRectInBounds(bounds, item.textRect);
}

function includeGeometryBounds(
  bounds: Rect | null,
  item: CapturedGeometryItem,
): Rect | null {
  let nextBounds = bounds;

  if (item.ellipseCenterPoint) {
    const rx = item.ellipseMajorAxisRadius ?? 0;
    const ry = item.ellipseMinorAxisRadius ?? 0;

    nextBounds = includeRectInBounds(nextBounds, {
      left: item.ellipseCenterPoint.x - rx,
      top: item.ellipseCenterPoint.y - ry,
      right: item.ellipseCenterPoint.x + rx,
      bottom: item.ellipseCenterPoint.y + ry,
    });
  }

  if (item.points?.length) {
    for (const point of item.points) {
      nextBounds = includePointInBounds(nextBounds, point);
    }
  }

  return nextBounds;
}

function isSamePageSize(a: Size, b: Size): boolean {
  return a.width === b.width && a.height === b.height;
}

function createEmrDeltaForSameSizedPages(
  pixelDelta: Point,
  pageSize: Size,
): Point {
  const originEmr = PointUtils.androidPoint2Emr(
    {x: 0, y: 0},
    pageSize,
  ) as Point;

  const movedOriginEmr = PointUtils.androidPoint2Emr(
    pixelDelta,
    pageSize,
  ) as Point;

  return {
    x: movedOriginEmr.x - originEmr.x,
    y: movedOriginEmr.y - originEmr.y,
  };
}

export async function createCollectorPlacement(params: {
  sourcePath: string;
  sourcePage: number;
  targetPath: string;
  targetPage: number;
  items: CapturedLassoItem[];
  fallbackLassoRect: Rect;
}): Promise<CollectorPlacement> {
  logDebug('createCollectorPlacement start', {
    sourcePath: params.sourcePath,
    sourcePage: params.sourcePage,
    targetPath: params.targetPath,
    targetPage: params.targetPage,
    itemCount: params.items.length,
    itemKinds: params.items.map(item => item.kind),
    fallbackLassoRect: params.fallbackLassoRect,
  });

  const sourcePageSize = requireApiResult(
    'getPageSize source',
    await PluginFileAPI.getPageSize(params.sourcePath, params.sourcePage),
  );

  const targetPageSize = requireApiResult(
    'getPageSize target',
    await PluginFileAPI.getPageSize(params.targetPath, params.targetPage),
  );

  let bounds: Rect | null = null;

  for (const item of params.items) {
    if (item.kind === 'stroke') {
      logDebug('placement stroke point count', {
        sourceUuid: item.sourceUuid,
        sourceNumInPage: item.sourceNumInPage,
        pointCount: item.points.length,
      });

      bounds = includeStrokeBounds(bounds, item, sourcePageSize);
      continue;
    }

    if (item.kind === 'text') {
      bounds = includeTextBounds(bounds, item);
      continue;
    }

    if (item.kind === 'geometry') {
      bounds = includeGeometryBounds(bounds, item);
    }
  }

  if (!bounds) {
    logDebug('createCollectorPlacement using fallback lasso rect');
    bounds = params.fallbackLassoRect;
  }

  const pixelDelta = {
    x: COLLECTOR_LAYOUT.targetLeft - bounds.left,
    y: COLLECTOR_LAYOUT.targetTop - bounds.top,
  };

  const emrDelta = isSamePageSize(sourcePageSize, targetPageSize)
    ? createEmrDeltaForSameSizedPages(pixelDelta, sourcePageSize)
    : undefined;

  const placement: CollectorPlacement = {
    sourcePageSize,
    targetPageSize,
    contentBounds: bounds,
    pixelDelta,
    emrDelta,
  };

  logDebug('createCollectorPlacement complete', {
    sourcePageSize,
    targetPageSize,
    samePageSize: isSamePageSize(sourcePageSize, targetPageSize),
    contentBounds: bounds,
    pixelDelta,
    emrDelta: emrDelta ?? null,
    targetLeft: COLLECTOR_LAYOUT.targetLeft,
    targetTop: COLLECTOR_LAYOUT.targetTop,
  });

  return placement;
}

export function moveStrokePointToCollector(
  emrPoint: Point,
  placement: CollectorPlacement,
): Point {
  if (placement.emrDelta) {
    return {
      x: emrPoint.x + placement.emrDelta.x,
      y: emrPoint.y + placement.emrDelta.y,
    };
  }

  const sourcePixel = PointUtils.emrPoint2Android(
    emrPoint,
    placement.sourcePageSize,
  ) as Point;

  const movedPixel = {
    x: sourcePixel.x + placement.pixelDelta.x,
    y: sourcePixel.y + placement.pixelDelta.y,
  };

  return PointUtils.androidPoint2Emr(
    movedPixel,
    placement.targetPageSize,
  ) as Point;
}