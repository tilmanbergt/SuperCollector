import {PluginCommAPI} from 'sn-plugin-lib';
import type {Element} from 'sn-plugin-lib';
import {
  type CapturedGeometryItem,
  type CapturedLassoItem,
  type CapturedStrokeItem,
  type CapturedTextBoxItem,
} from './capturedLasso';
import {movePoint, moveRect, type Point} from './geometry';
import {
  createStrokePointMover,
  moveVisualPointToCollector,
  type CollectorPlacement,
} from './placement';
import {logVerbose, logDebug, logError} from './debugLog';

const TYPE_STROKE = 0;
const TYPE_TEXT = 500;
const TYPE_GEO = 700;

type CloneResult = {
  clonedElements: Element[];
  copiedCount: number;
  skippedCount: number;
};

type WritableAccessor<T> = {
  setRange(index: number, endIndex: number, valueArray: T[]): Promise<boolean>;
};

async function writeAccessorRange<T>(
  label: string,
  targetAccessor: WritableAccessor<T> | undefined | null,
  values: T[],
): Promise<void> {
  if (!targetAccessor) {
    logVerbose(`writeAccessorRange skipped: ${label}`, {
      reason: 'missing target accessor',
      valueCount: values.length,
    });
    return;
  }

  if (values.length <= 0) {
    logVerbose(`writeAccessorRange skipped: ${label}`, {
      reason: 'empty values',
    });
    return;
  }

  const ok = await targetAccessor.setRange(0, values.length - 1, values);

  logVerbose(`writeAccessorRange setRange: ${label}`, {
    valueCount: values.length,
    ok,
  });
}
function scaleNumber(value: number, scale: number): number {
  if (scale === 1) {
    return value;
  }

  return value * scale;
}

function scalePositiveInteger(value: number, scale: number): number {
  if (scale === 1) {
    return value;
  }

  return Math.max(1, Math.round(value * scale));
}
function calculateMaxPoint(points: Point[]): Point {
  let maxX = 0;
  let maxY = 0;

  for (const point of points) {
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }

  return {x: maxX, y: maxY};
}

async function createStrokeItem(
  item: CapturedStrokeItem,
  placement: CollectorPlacement,
  targetPage: number,
): Promise<Element | null> {
  logDebug('createStrokeItem start', {
    sourceUuid: item.sourceUuid,
    sourceNumInPage: item.sourceNumInPage,
    targetPage,
    pointCount: item.points.length,
    pixelDelta: placement.pixelDelta,
    contentBounds: placement.contentBounds,
    usesFastStrokeMove: !!placement.emrDelta,
    emrDelta: placement.emrDelta ?? null,
  });

  const createRes = await PluginCommAPI.createElement(TYPE_STROKE);

  logDebug('createElement stroke response', {
    success: createRes.success,
    hasResult: !!createRes.result,
    error: createRes.error?.message ?? null,
  });

  if (!createRes.success || !createRes.result) {
    throw new Error(createRes.error?.message ?? 'Could not create stroke element.');
  }

  const target = createRes.result;

  target.pageNum = targetPage;
  target.layerNum = 0;
  target.thickness = scalePositiveInteger(
    item.thickness,
    placement.visualScale,
  );

  if (!target.stroke) {
    logDebug('createStrokeItem failed', {
      reason: 'target.stroke missing after createElement',
    });
    return null;
  }

  target.stroke.penColor = item.penColor;
  target.stroke.penType = item.penType;

  const moveStrokePoint = createStrokePointMover(placement);
  const movedPoints = item.points.map(moveStrokePoint);

  await writeAccessorRange('stroke.points', target.stroke.points, movedPoints);

  await writeAccessorRange(
    'stroke.pressures',
    target.stroke.pressures,
    item.pressures,
  );

  await writeAccessorRange(
    'stroke.flagDraw',
    target.stroke.flagDraw,
    item.flagDraw,
  );

  // markPenDirection appears to represent direction data, not absolute page placement.
  // Keep the copied values unchanged.
  await writeAccessorRange(
    'stroke.markPenDirection',
    target.stroke.markPenDirection,
    item.markPenDirection,
  );

  const movedMax = calculateMaxPoint(movedPoints);
  target.maxX = movedMax.x;
  target.maxY = movedMax.y;

  logDebug('createStrokeItem complete', {
    sourceUuid: item.sourceUuid,
    targetUuid: target.uuid,
    targetPage,
    targetType: target.type,
    targetNumInPage: target.numInPage,
    targetMaxX: target.maxX,
    targetMaxY: target.maxY,
  });

  return target;
}

async function createTextBoxItem(
  item: CapturedTextBoxItem,
  placement: CollectorPlacement,
  targetPage: number,
): Promise<Element | null> {
  logDebug('createTextBoxItem start', {
    sourceUuid: item.sourceUuid,
    sourceNumInPage: item.sourceNumInPage,
    targetPage,
    pixelDelta: placement.pixelDelta,
  });

  const createRes = await PluginCommAPI.createElement(TYPE_TEXT);

  logDebug('createElement textbox response', {
    success: createRes.success,
    hasResult: !!createRes.result,
    error: createRes.error?.message ?? null,
  });

  if (!createRes.success || !createRes.result) {
    throw new Error(createRes.error?.message ?? 'Could not create textbox element.');
  }

  const target = createRes.result;

  target.pageNum = targetPage;
  target.layerNum = 0;
  target.thickness = item.thickness;

  if (!target.textBox) {
    return null;
  }

  target.textBox.textContentFull = item.textContentFull;
  target.textBox.textRect = moveRect(
    item.textRect,
    placement.pixelDelta.x,
    placement.pixelDelta.y,
  );
  target.textBox.fontSize = item.fontSize;
  target.textBox.fontPath = item.fontPath;
  target.textBox.textAlign = item.textAlign;
  target.textBox.textBold = item.textBold;
  target.textBox.textItalics = item.textItalics;
  target.textBox.textFrameWidthType = item.textFrameWidthType;
  target.textBox.textFrameStyle = item.textFrameStyle;
  target.textBox.textEditable = item.textEditable;

  logDebug('createTextBoxItem complete', {
    sourceUuid: item.sourceUuid,
    targetUuid: target.uuid,
    targetPage,
    textLength: item.textContentFull?.length ?? 0,
    targetRect: target.textBox.textRect,
  });

  return target;
}

async function createGeometryItem(
  item: CapturedGeometryItem,
  placement: CollectorPlacement,
  targetPage: number,
): Promise<Element | null> {
  logDebug('createGeometryItem start', {
    sourceUuid: item.sourceUuid,
    sourceNumInPage: item.sourceNumInPage,
    targetPage,
    pixelDelta: placement.pixelDelta,
    geometryType: item.geometryType,
  });

  const createRes = await PluginCommAPI.createElement(TYPE_GEO);

  logDebug('createElement geometry response', {
    success: createRes.success,
    hasResult: !!createRes.result,
    error: createRes.error?.message ?? null,
  });

  if (!createRes.success || !createRes.result) {
    throw new Error(createRes.error?.message ?? 'Could not create geometry element.');
  }

  const target = createRes.result;

  target.pageNum = targetPage;
  target.layerNum = 0;
  target.thickness = scalePositiveInteger(
    item.thickness,
    placement.visualScale,
  );

  if (!target.geometry) {
    return null;
  }

  target.geometry.showLassoAfterInsert = false;
  target.geometry.type = item.geometryType;
  target.geometry.penColor = item.penColor;
  target.geometry.penType = item.penType;
 target.geometry.penWidth = scalePositiveInteger(
   item.penWidth,
   placement.visualScale,
 );
 target.geometry.ellipseAngle = item.ellipseAngle ?? 0;
 target.geometry.ellipseMajorAxisRadius = scaleNumber(
   item.ellipseMajorAxisRadius ?? 0,
   placement.visualScale,
 );
 target.geometry.ellipseMinorAxisRadius = scaleNumber(
   item.ellipseMinorAxisRadius ?? 0,
   placement.visualScale,
 );

  if (item.ellipseCenterPoint) {
    target.geometry.ellipseCenterPoint = moveVisualPointToCollector(
      item.ellipseCenterPoint,
      placement,
    );
  }

  if (item.points) {
   target.geometry.points = item.points.map(point =>
     moveVisualPointToCollector(point, placement),
   );
  }

  logDebug('createGeometryItem complete', {
    sourceUuid: item.sourceUuid,
    targetUuid: target.uuid,
    targetPage,
    geometryType: item.geometryType,
  });

  return target;
}

export async function createElementsForCollector(params: {
  items: CapturedLassoItem[];
  placement: CollectorPlacement;
  targetPage: number;
}): Promise<CloneResult> {
  const clonedElements: Element[] = [];
  let copiedCount = 0;
  let skippedCount = 0;

  logDebug('createElementsForCollector entered', {
    itemCount: params.items.length,
    itemKinds: params.items.map(item => item.kind),
    targetPage: params.targetPage,
    pixelDelta: params.placement.pixelDelta,
    contentBounds: params.placement.contentBounds,
  });

  for (const item of params.items) {
    try {
      let cloned: Element | null = null;

      if (item.kind === 'stroke') {
        cloned = await createStrokeItem(
          item,
          params.placement,
          params.targetPage,
        );
      } else if (item.kind === 'text') {
        cloned = await createTextBoxItem(
          item,
          params.placement,
          params.targetPage,
        );
      } else if (item.kind === 'geometry') {
        cloned = await createGeometryItem(
          item,
          params.placement,
          params.targetPage,
        );
      }

      if (cloned) {
        clonedElements.push(cloned);
        copiedCount += 1;
      } else {
        skippedCount += 1;
      }
    } catch (error) {
      skippedCount += 1;
      logError('clone captured item failed', error, {
        itemKind: item.kind,
        sourceUuid: item.sourceUuid,
        sourceNumInPage: item.sourceNumInPage,
      });
    }
  }

  logDebug('createElementsForCollector result', {
    copiedCount,
    skippedCount,
    clonedElementCount: clonedElements.length,
    clonedElementTypes: clonedElements.map(element => element.type),
  });

  return {
    clonedElements,
    copiedCount,
    skippedCount,
  };
}