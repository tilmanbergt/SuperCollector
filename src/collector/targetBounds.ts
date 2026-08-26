import {PluginCommAPI, PluginFileAPI, PointUtils} from 'sn-plugin-lib';
import type {Element, Size} from 'sn-plugin-lib';
import {logDebug} from './debugLog';
import type {Point, Rect} from './geometry';

type ApiResponse<T> = {
  success: boolean;
  result?: T;
  error?: {message: string};
};

export type CapturedTargetBounds = {
  notePath: string;
  page: number;
  rect: Rect;
};

function requireApiResult<T>(
  label: string,
  response: ApiResponse<T>,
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

function isUsableRect(rect: Rect | null): rect is Rect {
  return !!rect && rect.right > rect.left && rect.bottom > rect.top;
}

async function includeAccessorPointArrayBounds(
  bounds: Rect | null,
  accessor:
    | {
        size(): Promise<number>;
        getRange(start: number, count: number): Promise<Point[][]>;
      }
    | undefined
    | null,
): Promise<Rect | null> {
  if (!accessor) {
    return bounds;
  }

  const count = await accessor.size();

  if (count <= 0) {
    return bounds;
  }

  const contours = await accessor.getRange(0, count);
  let nextBounds = bounds;

  for (const contour of contours) {
    for (const point of contour) {
      nextBounds = includePointInBounds(nextBounds, point);
    }
  }

  return nextBounds;
}

async function includeStrokePointBoundsFromElement(
  bounds: Rect | null,
  element: Element,
  pageSize: Size,
): Promise<Rect | null> {
  if (!element.stroke?.points) {
    return bounds;
  }

  const count = await element.stroke.points.size();

  if (count <= 0) {
    return bounds;
  }

  const points = await element.stroke.points.getRange(0, count);
  let nextBounds = bounds;

  for (const emrPoint of points) {
    const pixelPoint = PointUtils.emrPoint2Android(
      emrPoint,
      pageSize,
    ) as Point;

    nextBounds = includePointInBounds(nextBounds, pixelPoint);
  }

  return nextBounds;
}

async function getElementPixelBounds(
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

  bounds = await includeAccessorPointArrayBounds(
    bounds,
    element.contoursSrc as
      | {
          size(): Promise<number>;
          getRange(start: number, count: number): Promise<Point[][]>;
        }
      | undefined
      | null,
  );

  if (isUsableRect(bounds)) {
    return bounds;
  }

  return includeStrokePointBoundsFromElement(bounds, element, pageSize);
}

function roundRectOutward(rect: Rect): Rect {
  return {
    left: Math.floor(rect.left),
    top: Math.floor(rect.top),
    right: Math.ceil(rect.right),
    bottom: Math.ceil(rect.bottom),
  };
}

/**
 * Captures the current note, current page, and the maximum pixel bounds of the
 * currently lasso-selected elements.
 *
 * This is intended for defining a collector target area visually.
 */
export async function captureCurrentLassoTargetBounds(): Promise<CapturedTargetBounds> {
  logDebug('captureCurrentLassoTargetBounds start');

  const notePath = requireApiResult(
    'getCurrentFilePath for target bounds',
    await PluginCommAPI.getCurrentFilePath(),
  );

  const page = requireApiResult(
    'getCurrentPageNum for target bounds',
    await PluginCommAPI.getCurrentPageNum(),
  );

  const pageSize = requireApiResult(
    'getPageSize for target bounds',
    await PluginFileAPI.getPageSize(notePath, page),
  );

  const elements = requireApiResult(
    'getLassoElements for target bounds',
    await PluginCommAPI.getLassoElements(),
  );

  if (elements.length === 0) {
    throw new Error(
      'No lasso-selected elements found. Lasso the target frame or area first.',
    );
  }

  let bounds: Rect | null = null;
  let boundedCount = 0;

  try {
    for (const element of elements) {
      const elementBounds = await getElementPixelBounds(element, pageSize);

      if (!isUsableRect(elementBounds)) {
        logDebug('captureCurrentLassoTargetBounds skipped element without bounds', {
          type: element.type,
          numInPage: element.numInPage,
          uuid: element.uuid,
        });
        continue;
      }

      bounds = includeRectInBounds(bounds, elementBounds);
      boundedCount += 1;

      logDebug('captureCurrentLassoTargetBounds included element', {
        type: element.type,
        numInPage: element.numInPage,
        uuid: element.uuid,
        elementBounds,
      });
    }
  } finally {
    for (const element of elements) {
      try {
        await element.recycle();
      } catch (error) {
        logDebug('captureCurrentLassoTargetBounds recycle failed', {
          type: element.type,
          numInPage: element.numInPage,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  if (!isUsableRect(bounds)) {
    throw new Error(
      'Could not determine bounds from the current lasso selection.',
    );
  }

  const rect = roundRectOutward(bounds);

  logDebug('captureCurrentLassoTargetBounds complete', {
    notePath,
    page,
    rect,
    boundedCount,
    selectedCount: elements.length,
  });

  return {
    notePath,
    page,
    rect,
  };
}