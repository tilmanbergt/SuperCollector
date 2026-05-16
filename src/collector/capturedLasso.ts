import {PluginCommAPI} from 'sn-plugin-lib';
import type {Element} from 'sn-plugin-lib';
import type {Point, Rect} from './geometry';
import {logDebug, logError, logVerbose} from './debugLog';
const TYPE_STROKE = 0;
const TYPE_TEXT = 500;
const TYPE_GEO = 700;

export type CapturedStrokeItem = {
  kind: 'stroke';
  sourceUuid: string;
  sourceNumInPage: number;
  sourcePageNum: number;
  sourceLayerNum: number;
  thickness: number;
  maxX: number;
  maxY: number;
  penColor: number;
  penType: number;
  points: Point[];
  pressures: number[];
  flagDraw: boolean[];
  markPenDirection: Point[];
};

export type CapturedTextBoxItem = {
  kind: 'text';
  sourceUuid: string;
  sourceNumInPage: number;
  sourcePageNum: number;
  sourceLayerNum: number;
  thickness: number;
  textContentFull: string;
  textRect: Rect;
  fontSize: number;
  fontPath?: string;
  textAlign: number;
  textBold: number;
  textItalics: number;
  textFrameWidthType: number;
  textFrameStyle: number;
  textEditable: number;
};

export type CapturedGeometryItem = {
  kind: 'geometry';
  sourceUuid: string;
  sourceNumInPage: number;
  sourcePageNum: number;
  sourceLayerNum: number;
  thickness: number;
  geometryType: string;
  penColor: number;
  penType: number;
  penWidth: number;
  ellipseCenterPoint?: Point;
  ellipseMajorAxisRadius?: number;
  ellipseMinorAxisRadius?: number;
  ellipseAngle?: number;
  points?: Point[];
};

export type CapturedLassoItem =
  | CapturedStrokeItem
  | CapturedTextBoxItem
  | CapturedGeometryItem;

export type CapturedLasso = {
  sourcePath: string;
  sourcePage: number;
  lassoRect: Rect;
  items: CapturedLassoItem[];
  skippedCount: number;
};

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

async function readAccessorArray<T>(
  label: string,
  accessor:
    | {
        size(): Promise<number>;
        getRange(start: number, count: number): Promise<T[]>;
      }
    | undefined
    | null,
): Promise<T[]> {
  if (!accessor) {
    logDebug(`readAccessorArray skipped: ${label}`, {
      reason: 'missing accessor',
    });
    return [];
  }

  const count = await accessor.size();

  logVerbose(`readAccessorArray count: ${label}`, {count});

  if (count <= 0) {
    return [];
  }

  const values = await accessor.getRange(0, count);

  logVerbose(`readAccessorArray complete: ${label}`, {
    count: values.length,
  });

  return values;
}

async function snapshotStrokeElement(
  element: Element,
): Promise<CapturedStrokeItem | null> {
  if (!element.stroke) {
    return null;
  }

  logDebug('snapshotStrokeElement start', {
    uuid: element.uuid,
    numInPage: element.numInPage,
    pageNum: element.pageNum,
    layerNum: element.layerNum,
  });

  const points = await readAccessorArray<Point>(
    'stroke.points',
    element.stroke.points,
  );

  if (points.length === 0) {
    logDebug('snapshotStrokeElement skipped empty stroke', {
      uuid: element.uuid,
      numInPage: element.numInPage,
    });
    return null;
  }

  const pressures = await readAccessorArray<number>(
    'stroke.pressures',
    element.stroke.pressures,
  );

  const flagDraw = await readAccessorArray<boolean>(
    'stroke.flagDraw',
    element.stroke.flagDraw,
  );

  const markPenDirection = await readAccessorArray<Point>(
    'stroke.markPenDirection',
    element.stroke.markPenDirection,
  );

  const snapshot: CapturedStrokeItem = {
    kind: 'stroke',
    sourceUuid: element.uuid,
    sourceNumInPage: element.numInPage,
    sourcePageNum: element.pageNum,
    sourceLayerNum: element.layerNum,
    thickness: element.thickness,
    maxX: element.maxX,
    maxY: element.maxY,
    penColor: element.stroke.penColor,
    penType: element.stroke.penType,
    points,
    pressures,
    flagDraw,
    markPenDirection,
  };

  logDebug('snapshotStrokeElement complete', {
    sourceUuid: snapshot.sourceUuid,
    pointCount: snapshot.points.length,
    pressureCount: snapshot.pressures.length,
    flagDrawCount: snapshot.flagDraw.length,
    markPenDirectionCount: snapshot.markPenDirection.length,
  });

  return snapshot;
}

function snapshotTextBoxElement(
  element: Element,
): CapturedTextBoxItem | null {
  if (!element.textBox || element.type !== TYPE_TEXT) {
    return null;
  }

  const textBox = element.textBox;

  return {
    kind: 'text',
    sourceUuid: element.uuid,
    sourceNumInPage: element.numInPage,
    sourcePageNum: element.pageNum,
    sourceLayerNum: element.layerNum,
    thickness: element.thickness,
    textContentFull: textBox.textContentFull,
    textRect: textBox.textRect as Rect,
    fontSize: textBox.fontSize,
    fontPath: textBox.fontPath,
    textAlign: textBox.textAlign,
    textBold: textBox.textBold,
    textItalics: textBox.textItalics,
    textFrameWidthType: textBox.textFrameWidthType,
    textFrameStyle: textBox.textFrameStyle,
    textEditable: textBox.textEditable,
  };
}

function snapshotGeometryElement(
  element: Element,
): CapturedGeometryItem | null {
  if (!element.geometry || element.type !== TYPE_GEO) {
    return null;
  }

  const geometry = element.geometry;

  return {
    kind: 'geometry',
    sourceUuid: element.uuid,
    sourceNumInPage: element.numInPage,
    sourcePageNum: element.pageNum,
    sourceLayerNum: element.layerNum,
    thickness: element.thickness,
    geometryType: geometry.type,
    penColor: geometry.penColor,
    penType: geometry.penType,
    penWidth: geometry.penWidth,
    ellipseCenterPoint: geometry.ellipseCenterPoint as Point | undefined,
    ellipseMajorAxisRadius: geometry.ellipseMajorAxisRadius,
    ellipseMinorAxisRadius: geometry.ellipseMinorAxisRadius,
    ellipseAngle: geometry.ellipseAngle,
    points: geometry.points as Point[] | undefined,
  };
}

async function snapshotLassoElement(
  element: Element,
): Promise<CapturedLassoItem | null> {
  if (element.type === TYPE_STROKE) {
    return snapshotStrokeElement(element);
  }

  if (element.type === TYPE_TEXT) {
    return snapshotTextBoxElement(element);
  }

  if (element.type === TYPE_GEO) {
    return snapshotGeometryElement(element);
  }

  logDebug('snapshotLassoElement skipped unsupported type', {
    type: element.type,
    uuid: element.uuid,
    numInPage: element.numInPage,
  });

  return null;
}

export async function captureCurrentLasso(): Promise<CapturedLasso> {
  logDebug('captureCurrentLasso start');

  const sourcePath = requireApiResult(
    'getCurrentFilePath',
    await PluginCommAPI.getCurrentFilePath(),
  );

  const sourcePage = requireApiResult(
    'getCurrentPageNum',
    await PluginCommAPI.getCurrentPageNum(),
  );

  const lassoRect = requireApiResult(
    'getLassoRect',
    await PluginCommAPI.getLassoRect(),
  ) as Rect;

  const sourceElements = requireApiResult(
    'getLassoElements',
    await PluginCommAPI.getLassoElements(),
  );

  logDebug('captureCurrentLasso raw elements', {
    sourcePath,
    sourcePage,
    lassoRect,
    elementCount: sourceElements.length,
    elementTypes: sourceElements.map(element => element.type),
    identities: sourceElements.map(element => ({
      type: element.type,
      uuid: element.uuid,
      numInPage: element.numInPage,
      pageNum: element.pageNum,
      layerNum: element.layerNum,
      status: element.status,
    })),
  });

  const items: CapturedLassoItem[] = [];
  let skippedCount = 0;

  for (const element of sourceElements) {
    try {
      const item = await snapshotLassoElement(element);

      if (item) {
        items.push(item);
      } else {
        skippedCount += 1;
      }
    } catch (error) {
      skippedCount += 1;
      logError('snapshot lasso element failed', error, {
        type: element.type,
        uuid: element.uuid,
        numInPage: element.numInPage,
      });
    }
  }

  logDebug('captureCurrentLasso snapshot complete', {
    itemCount: items.length,
    skippedCount,
    itemKinds: items.map(item => item.kind),
  });

  return {
    sourcePath,
    sourcePage,
    lassoRect,
    items,
    skippedCount,
  };
}