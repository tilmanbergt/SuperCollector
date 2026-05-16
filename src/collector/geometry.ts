import {PluginFileAPI, PointUtils} from 'sn-plugin-lib';

export type Point = {x: number; y: number};
export type Rect = {left: number; top: number; right: number; bottom: number};

export function rectWidth(rect: Rect): number {
  return rect.right - rect.left;
}

export function rectHeight(rect: Rect): number {
  return rect.bottom - rect.top;
}

export function moveRect(rect: Rect, dx: number, dy: number): Rect {
  return {
    left: rect.left + dx,
    top: rect.top + dy,
    right: rect.right + dx,
    bottom: rect.bottom + dy,
  };
}

export function movePoint(point: Point, dx: number, dy: number): Point {
  return {
    x: point.x + dx,
    y: point.y + dy,
  };
}

export async function pixelDeltaToEmrDelta(
  filePath: string,
  pageNum: number,
  sourcePixel: Point,
  targetPixel: Point,
): Promise<Point> {
  const pageSizeRes = await PluginFileAPI.getPageSize(filePath, pageNum);

  if (!pageSizeRes.success || !pageSizeRes.result) {
    throw new Error(pageSizeRes.error?.message ?? 'Could not read page size.');
  }

  const sourceEmr = PointUtils.androidPoint2Emr(sourcePixel, pageSizeRes.result);
  const targetEmr = PointUtils.androidPoint2Emr(targetPixel, pageSizeRes.result);

  return {
    x: targetEmr.x - sourceEmr.x,
    y: targetEmr.y - sourceEmr.y,
  };
}