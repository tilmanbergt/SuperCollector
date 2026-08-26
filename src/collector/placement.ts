import {PluginFileAPI, PointUtils} from 'sn-plugin-lib';
import type {Element, Size} from 'sn-plugin-lib';
import {COLLECTOR_LAYOUT} from './collectorConfig';
import {recycleElements} from './recycle';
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

  /**
   * Original captured bounds before moving/scaling.
   */
  contentBounds: Rect;

  /**
   * Actual bounds after placement/scaling.
   *
   * For maxHeight scaling, strokes and geometry are scaled, but textboxes are
   * only moved. Therefore this may be larger than the scaled handwriting bounds.
   */
  placedContentBounds: Rect;

  pixelDelta: Point;

  /**
   * Scale applied to strokes and geometry only.
   * Textboxes remain unscaled.
   */
  visualScale: number;

  /**
   * Pixel-space anchor used for scaling strokes and geometry.
   */
  scaleAnchor: Point;

  /**
   * Fast path for moving stroke points.
   *
   * Only safe when visualScale === 1 and page sizes match.
   */
  emrDelta?: Point;
};
function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  );
}

function isUsableRect(rect: Rect | null): rect is Rect {
  return !!rect && rect.right > rect.left && rect.bottom > rect.top;
}


async function includeStrokePointBoundsFromElement(
  bounds: Rect | null,
  element: Element,
  pageSize: Size,
): Promise<Rect | null> {
  const accessor = element.stroke?.points;

  if (!accessor) {
    return bounds;
  }

  const count = await accessor.size();

  if (count <= 0) {
    return bounds;
  }

  const points = await accessor.getRange(0, count);
  let emrBounds: Rect | null = null;

  for (const emrPoint of points) {
    emrBounds = includePointInBounds(emrBounds, emrPoint);
  }

  if (!emrBounds) {
    return bounds;
  }

  /**
   * Convert virtual EMR bounds corners only.
   *
   * Four corners are slightly more defensive than only top-left/bottom-right,
   * while still avoiding per-point EMR -> pixel conversion.
   */
  const pixelCorners = [
    PointUtils.emrPoint2Android(
      {x: emrBounds.left, y: emrBounds.top},
      pageSize,
    ) as Point,
    PointUtils.emrPoint2Android(
      {x: emrBounds.right, y: emrBounds.top},
      pageSize,
    ) as Point,
    PointUtils.emrPoint2Android(
      {x: emrBounds.left, y: emrBounds.bottom},
      pageSize,
    ) as Point,
    PointUtils.emrPoint2Android(
      {x: emrBounds.right, y: emrBounds.bottom},
      pageSize,
    ) as Point,
  ];

  let nextBounds = bounds;

  for (const pixelPoint of pixelCorners) {
    nextBounds = includePointInBounds(nextBounds, pixelPoint);
  }

  return nextBounds;
}
async function getExistingElementPixelBounds(
  element: Element,
  pageSize: Size,
): Promise<Rect | null> {
  let bounds: Rect | null = null;

  if (element.textBox?.textRect) {
    return includeRectInBounds(null, element.textBox.textRect as Rect);
  }

  if (element.geometry) {
    const geometry = element.geometry;

    if (geometry.ellipseCenterPoint) {
      const rx = geometry.ellipseMajorAxisRadius ?? 0;
      const ry = geometry.ellipseMinorAxisRadius ?? 0;

      bounds = includeRectInBounds(bounds, {
        left: geometry.ellipseCenterPoint.x - rx,
        top: geometry.ellipseCenterPoint.y - ry,
        right: geometry.ellipseCenterPoint.x + rx,
        bottom: geometry.ellipseCenterPoint.y + ry,
      });
    }

    if (geometry.points?.length) {
      for (const point of geometry.points as Point[]) {
        bounds = includePointInBounds(bounds, point);
      }
    }

    return bounds;
  }

  if (element.picture?.rect) {
    return includeRectInBounds(null, element.picture.rect as Rect);
  }

  if (element.link) {
    return includeRectInBounds(null, {
      left: element.link.X,
      top: element.link.Y,
      right: element.link.X + element.link.width,
      bottom: element.link.Y + element.link.height,
    });
  }

  if (element.title) {
    return includeRectInBounds(null, {
      left: element.title.X,
      top: element.title.Y,
      right: element.title.X + element.title.width,
      bottom: element.title.Y + element.title.height,
    });
  }

  if (element.fiveStar?.points?.length) {
    for (const emrPoint of element.fiveStar.points as Point[]) {
      const pixelPoint = PointUtils.emrPoint2Android(
        emrPoint,
        pageSize,
      ) as Point;

      bounds = includePointInBounds(bounds, pixelPoint);
    }

    return bounds;
  }

   /**
     * For strokes, use stroke sample points directly.
     *
     * We derive min/max bounds in EMR first, then convert only the virtual
     * bounding corners to pixel coordinates. This avoids contour accessor work
     * and avoids per-point coordinate conversion.
     */
    return includeStrokePointBoundsFromElement(bounds, element, pageSize);
}
export type FindNextCollectorInsertionTopParams = {
  collectorPath: string;
  targetPage: number;
  insertRect: Rect;
  verticalGap: number;
};

export type AssertPlacementFitsCollectorRectParams = {
  targetLeft: number;
  targetTop: number;
  insertRect: Rect;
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
 * For bounds we need pixel coordinates, because collector layout is pixel-based.
 *
 * Optimization:
 * We first find stroke bounds in EMR coordinates, then convert only the two
 * bounding corners. This avoids EMR -> pixel conversion for every point during
 * bounds calculation.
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

function rectWidth(rect: Rect): number {
  return rect.right - rect.left;
}

function rectHeight(rect: Rect): number {
  return rect.bottom - rect.top;
}
function scalePointFromAnchor(
  point: Point,
  anchor: Point,
  targetAnchor: Point,
  scale: number,
): Point {
  return {
    x: targetAnchor.x + (point.x - anchor.x) * scale,
    y: targetAnchor.y + (point.y - anchor.y) * scale,
  };
}

function moveRectByDelta(rect: Rect, delta: Point): Rect {
  return {
    left: rect.left + delta.x,
    top: rect.top + delta.y,
    right: rect.right + delta.x,
    bottom: rect.bottom + delta.y,
  };
}

function scaleRectFromAnchor(
  rect: Rect,
  anchor: Point,
  targetAnchor: Point,
  scale: number,
): Rect {
  const topLeft = scalePointFromAnchor(
    {x: rect.left, y: rect.top},
    anchor,
    targetAnchor,
    scale,
  );

  const bottomRight = scalePointFromAnchor(
    {x: rect.right, y: rect.bottom},
    anchor,
    targetAnchor,
    scale,
  );

  return {
    left: Math.min(topLeft.x, bottomRight.x),
    top: Math.min(topLeft.y, bottomRight.y),
    right: Math.max(topLeft.x, bottomRight.x),
    bottom: Math.max(topLeft.y, bottomRight.y),
  };
}

function calculateVisualScale(params: {
  contentBounds: Rect;
  scaleMode?: {kind: 'preserve'} | {kind: 'maxHeight'; maxHeight: number};
}): number {
  const contentHeight = rectHeight(params.contentBounds);

  if (
    params.scaleMode?.kind !== 'maxHeight' ||
    params.scaleMode.maxHeight <= 0 ||
    contentHeight <= 0
  ) {
    return 1;
  }

  if (contentHeight <= params.scaleMode.maxHeight) {
    return 1;
  }

  return params.scaleMode.maxHeight / contentHeight;
}
/**
 * Placeholder method for future page scanning.
 *
 * Later this should:
 * 1. call PluginFileAPI.getElements(targetPage, collectorPath)
 * 2. derive bounds of elements intersecting insertRect
 * 3. return lowestBottom + verticalGap
 * 4. throw if no room remains
 *
 * For now, it deliberately returns the fixed top edge, so we can test the
 * no-insertNotePage path first.
 */
export async function findNextCollectorInsertionTop(
  params: FindNextCollectorInsertionTopParams,
): Promise<number> {
  logDebug('findNextCollectorInsertionTop start', {
    collectorPath: params.collectorPath,
    targetPage: params.targetPage,
    insertRect: params.insertRect,
    verticalGap: params.verticalGap,
  });

  const targetPageSize = requireApiResult(
    'getPageSize collector target',
    await PluginFileAPI.getPageSize(params.collectorPath, params.targetPage),
  );

  const elements = requireApiResult(
    'getElements collector target page',
    await PluginFileAPI.getElements(params.targetPage, params.collectorPath),
  );

  let lowestBottomInInsertRect: number | null = null;
  let consideredCount = 0;
  let intersectingCount = 0;

  try {
    for (const element of elements) {
      consideredCount += 1;

      const bounds = await getExistingElementPixelBounds(
        element,
        targetPageSize,
      );

      if (!isUsableRect(bounds)) {
        logDebug('findNextCollectorInsertionTop skipped element without bounds', {
          type: element.type,
          numInPage: element.numInPage,
          uuid: element.uuid,
        });
        continue;
      }

      if (!rectsIntersect(bounds, params.insertRect)) {
        continue;
      }

      intersectingCount += 1;

      lowestBottomInInsertRect =
        lowestBottomInInsertRect === null
          ? bounds.bottom
          : Math.max(lowestBottomInInsertRect, bounds.bottom);

    }
     } finally {
       await recycleElements(elements, 'collector target page scan');
     }


  const nextTop =
    lowestBottomInInsertRect === null
      ? params.insertRect.top
      : lowestBottomInInsertRect + params.verticalGap;

  logDebug('findNextCollectorInsertionTop complete', {
    consideredCount,
    intersectingCount,
    lowestBottomInInsertRect,
    nextTop,
    insertRect: params.insertRect,
  });

  if (nextTop >= params.insertRect.bottom) {
    throw new Error(
      'Collector insert area is full on the fixed target page.',
    );
  }

  return nextTop;
}
/**
 * Checks whether the moved content would fit into the configured collector area.
 *
 * contentBounds is the original source bounds.
 * targetLeft/targetTop is where its top-left corner will be placed.
 */
export function assertPlacementFitsCollectorRect(
  contentBounds: Rect,
  params: AssertPlacementFitsCollectorRectParams,
): void {
  const movedRect: Rect = {
    left: params.targetLeft,
    top: params.targetTop,
    right: params.targetLeft + rectWidth(contentBounds),
    bottom: params.targetTop + rectHeight(contentBounds),
  };

  logDebug('assertPlacementFitsCollectorRect', {
    contentBounds,
    movedRect,
    insertRect: params.insertRect,
  });

  if (movedRect.left < params.insertRect.left) {
    throw new Error('Copied content would start left of the collector insert area.');
  }

  if (movedRect.top < params.insertRect.top) {
    throw new Error('Copied content would start above the collector insert area.');
  }

  if (movedRect.right > params.insertRect.right) {
    throw new Error(
      'Copied content is too wide for the collector insert area on the fixed target page.',
    );
  }

  if (movedRect.bottom > params.insertRect.bottom) {
    throw new Error(
      'Copied content does not fit below the current collector insert position on the fixed target page.',
    );
  }
}
function includePlacedItemBounds(params: {
  placedBounds: Rect | null;
  item: CapturedLassoItem;
  sourcePageSize: Size;
  originalBounds: Rect;
  targetAnchor: Point;
  pixelDelta: Point;
  scale: number;
}): Rect | null {
  let itemBounds: Rect | null = null;

  if (params.item.kind === 'stroke') {
    itemBounds = includeStrokeBounds(
      null,
      params.item,
      params.sourcePageSize,
    );
  } else if (params.item.kind === 'text') {
    itemBounds = includeTextBounds(null, params.item);
  } else if (params.item.kind === 'geometry') {
    itemBounds = includeGeometryBounds(null, params.item);
  }

  if (!itemBounds) {
    return params.placedBounds;
  }

  const placedItemBounds =
    params.item.kind === 'text'
      ? moveRectByDelta(itemBounds, params.pixelDelta)
      : scaleRectFromAnchor(
          itemBounds,
          {
            x: params.originalBounds.left,
            y: params.originalBounds.top,
          },
          params.targetAnchor,
          params.scale,
        );

  return includeRectInBounds(params.placedBounds, placedItemBounds);
}
export async function createCollectorPlacement(params: {
  sourcePath: string;
  sourcePage: number;
  targetPath: string;
  targetPage: number;
  items: CapturedLassoItem[];
  fallbackLassoRect: Rect;

  targetLeft?: number;
  targetTop?: number;

  scaleMode?: {kind: 'preserve'} | {kind: 'maxHeight'; maxHeight: number};
}): Promise<CollectorPlacement> {
  const targetLeft = params.targetLeft ?? COLLECTOR_LAYOUT.targetLeft;
  const targetTop = params.targetTop ?? COLLECTOR_LAYOUT.targetTop;

  logDebug('createCollectorPlacement start', {
    sourcePath: params.sourcePath,
    sourcePage: params.sourcePage,
    targetPath: params.targetPath,
    targetPage: params.targetPage,
    itemCount: params.items.length,
    itemKinds: params.items.map(item => item.kind),
    fallbackLassoRect: params.fallbackLassoRect,
    targetLeft,
    targetTop,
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
    x: targetLeft - bounds.left,
    y: targetTop - bounds.top,
  };

  const visualScale = calculateVisualScale({
    contentBounds: bounds,
    scaleMode: params.scaleMode,
  });

  const targetAnchor = {
    x: targetLeft,
    y: targetTop,
  };

  let placedContentBounds: Rect | null = null;

  for (const item of params.items) {
    placedContentBounds = includePlacedItemBounds({
      placedBounds: placedContentBounds,
      item,
      sourcePageSize,
      originalBounds: bounds,
      targetAnchor,
      pixelDelta,
      scale: visualScale,
    });
  }

  if (!placedContentBounds) {
    placedContentBounds =
      visualScale === 1
        ? moveRectByDelta(bounds, pixelDelta)
        : scaleRectFromAnchor(
            bounds,
            {x: bounds.left, y: bounds.top},
            targetAnchor,
            visualScale,
          );
  }

  const emrDelta =
    visualScale === 1 && isSamePageSize(sourcePageSize, targetPageSize)
      ? createEmrDeltaForSameSizedPages(pixelDelta, sourcePageSize)
      : undefined;

  const placement: CollectorPlacement = {
    sourcePageSize,
    targetPageSize,
    contentBounds: bounds,
    placedContentBounds,
    pixelDelta,
    visualScale,
    scaleAnchor: {
      x: bounds.left,
      y: bounds.top,
    },
    emrDelta,
  };

  logDebug('createCollectorPlacement complete', {
    sourcePageSize,
    targetPageSize,
    samePageSize: isSamePageSize(sourcePageSize, targetPageSize),
    contentBounds: bounds,
    pixelDelta,
    emrDelta: emrDelta ?? null,
    targetLeft,
    targetTop,
    placedContentBounds,
    visualScale,
  });

  return placement;
}

type PointTransform = (point: Point) => Point;

type AffineTransform = {
  ax: number;
  bx: number;
  cx: number;
  ay: number;
  by: number;
  cy: number;
};

function applyAffineTransform(transform: AffineTransform, point: Point): Point {
  return {
    x: transform.ax * point.x + transform.bx * point.y + transform.cx,
    y: transform.ay * point.x + transform.by * point.y + transform.cy,
  };
}

function createEmrToPixelTransform(pageSize: Size): AffineTransform {
  const origin = PointUtils.emrPoint2Android({x: 0, y: 0}, pageSize) as Point;
  const xUnit = PointUtils.emrPoint2Android({x: 1, y: 0}, pageSize) as Point;
  const yUnit = PointUtils.emrPoint2Android({x: 0, y: 1}, pageSize) as Point;

  return {
    ax: xUnit.x - origin.x,
    bx: yUnit.x - origin.x,
    cx: origin.x,
    ay: xUnit.y - origin.y,
    by: yUnit.y - origin.y,
    cy: origin.y,
  };
}

function createPixelToEmrTransform(pageSize: Size): AffineTransform {
  const origin = PointUtils.androidPoint2Emr({x: 0, y: 0}, pageSize) as Point;
  const xUnit = PointUtils.androidPoint2Emr({x: 1, y: 0}, pageSize) as Point;
  const yUnit = PointUtils.androidPoint2Emr({x: 0, y: 1}, pageSize) as Point;

  return {
    ax: xUnit.x - origin.x,
    bx: yUnit.x - origin.x,
    cx: origin.x,
    ay: xUnit.y - origin.y,
    by: yUnit.y - origin.y,
    cy: origin.y,
  };
}

/**
 * Creates a per-placement stroke mover.
 *
 * This avoids calling PointUtils twice for every stroke point during scaled
 * placement. PointUtils conversion is affine for supported Supernote page
 * sizes, so we can sample the conversion once and reuse it for all points.
 */
export function createStrokePointMover(
  placement: CollectorPlacement,
): PointTransform {
  if (placement.emrDelta && placement.visualScale === 1) {
    return point => ({
      x: point.x + placement.emrDelta!.x,
      y: point.y + placement.emrDelta!.y,
    });
  }

  try {
    const sourceEmrToPixel = createEmrToPixelTransform(
      placement.sourcePageSize,
    );
    const targetPixelToEmr = createPixelToEmrTransform(
      placement.targetPageSize,
    );

    return emrPoint => {
      const sourcePixel = applyAffineTransform(sourceEmrToPixel, emrPoint);

      const movedPixel = {
        x:
          placement.scaleAnchor.x +
          placement.pixelDelta.x +
          (sourcePixel.x - placement.scaleAnchor.x) *
            placement.visualScale,
        y:
          placement.scaleAnchor.y +
          placement.pixelDelta.y +
          (sourcePixel.y - placement.scaleAnchor.y) *
            placement.visualScale,
      };

      return applyAffineTransform(targetPixelToEmr, movedPixel);
    };
  } catch (error) {
    logDebug('createStrokePointMover falling back to PointUtils per point', {
      error: error instanceof Error ? error.message : String(error),
    });

    return point => moveStrokePointToCollector(point, placement);
  }
}

export function moveVisualPointToCollector(
  point: Point,
  placement: CollectorPlacement,
): Point {
  return {
    x:
      placement.scaleAnchor.x +
      placement.pixelDelta.x +
      (point.x - placement.scaleAnchor.x) * placement.visualScale,
    y:
      placement.scaleAnchor.y +
      placement.pixelDelta.y +
      (point.y - placement.scaleAnchor.y) * placement.visualScale,
  };
}
export function moveStrokePointToCollector(
  emrPoint: Point,
  placement: CollectorPlacement,
): Point {
  if (placement.emrDelta && placement.visualScale === 1) {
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
    x:
      placement.scaleAnchor.x +
      placement.pixelDelta.x +
      (sourcePixel.x - placement.scaleAnchor.x) * placement.visualScale,
    y:
      placement.scaleAnchor.y +
      placement.pixelDelta.y +
      (sourcePixel.y - placement.scaleAnchor.y) * placement.visualScale,
  };

  return PointUtils.androidPoint2Emr(
    movedPixel,
    placement.targetPageSize,
  ) as Point;
}