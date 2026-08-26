import {PluginCommAPI, PluginFileAPI, PluginNoteAPI} from 'sn-plugin-lib';
import type {Element} from 'sn-plugin-lib';
import {COLLECTOR_LINK_LAYOUT} from './collectorConfig';
import {logDebug} from './debugLog';
import type {Rect} from './geometry';
import {recycleElementIfPossible} from './recycle';
const TYPE_LINK = 600;

type ApiResponse<T> = {
  success: boolean;
  result?: T;
  error?: {message: string};
};

function requireApiResult<T>(label: string, response: ApiResponse<T>): T {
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

function requireApiSuccess(label: string, response: ApiResponse<unknown>): void {
  logDebug(`${label} response`, {
    success: response.success,
    hasResult: response.result !== undefined && response.result !== null,
    error: response.error?.message ?? null,
  });

  if (!response.success) {
    throw new Error(response.error?.message ?? `${label} failed.`);
  }
}

export function getFileNameFromPath(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const parts = normalized.split('/');
  return parts[parts.length - 1] || path;
}

function clampLinkRectToPage(params: {
  preferredLeft: number;
  preferredTop: number;
  pageWidth: number;
  pageHeight: number;
}): Rect {
  const width = Math.min(
    COLLECTOR_LINK_LAYOUT.width,
    Math.max(80, params.pageWidth - 24),
  );

  const height = COLLECTOR_LINK_LAYOUT.height;

  const left = Math.max(
    12,
    Math.min(params.preferredLeft, params.pageWidth - width - 12),
  );

  const top = Math.max(
    12,
    Math.min(params.preferredTop, params.pageHeight - height - 12),
  );

  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
  };
}

function buildSourceForwardLinkRect(params: {
  lassoRect: Rect;
  sourcePageWidth: number;
  sourcePageHeight: number;
}): Rect {
  const preferredLeft = params.lassoRect.left;
  const preferredTop =
    params.lassoRect.bottom + COLLECTOR_LINK_LAYOUT.sourceLinkGapFromLasso;

  return clampLinkRectToPage({
    preferredLeft,
    preferredTop,
    pageWidth: params.sourcePageWidth,
    pageHeight: params.sourcePageHeight,
  });
}

function buildTextLinkPayload(params: {
  rect: Rect;
  text: string;
  destPath: string;
  destPage: number;
}) {
  return {
    rect: params.rect,
    category: 0,
    destPath: params.destPath,
    destPage: params.destPage,
    style: 0,
    linkType: 0,
    fontSize: COLLECTOR_LINK_LAYOUT.fontSize,
    fullText: params.text,
    showText: params.text,
    isItalic: 0,
    italic: 0,
  };
}

/**
 * Adds a small text link on the current source page pointing to Collector.note.
 *
 * This uses PluginNoteAPI instead of PluginFileAPI because the source page is
 * the currently open page. That should avoid unnecessary current-page cache
 * risk.
 */
export async function insertForwardLinkOnCurrentSourcePage(params: {
  sourcePath: string;
  sourcePage: number;
  sourceLassoRect: Rect;
  collectorPath: string;
  collectorPage: number;
}): Promise<void> {
  const sourcePageSize = requireApiResult(
    'getPageSize source for forward link',
    await PluginFileAPI.getPageSize(params.sourcePath, params.sourcePage),
  );

  const rect = buildSourceForwardLinkRect({
    lassoRect: params.sourceLassoRect,
    sourcePageWidth: sourcePageSize.width,
    sourcePageHeight: sourcePageSize.height,
  });

  const text = getFileNameFromPath(params.collectorPath);

  logDebug('insertForwardLinkOnCurrentSourcePage start', {
    sourcePath: params.sourcePath,
    sourcePage: params.sourcePage,
    collectorPath: params.collectorPath,
    collectorPage: params.collectorPage,
    text,
    rect,
  });

  const response = await PluginNoteAPI.insertTextLink(
    buildTextLinkPayload({
      rect,
      text,
      destPath: params.collectorPath,
      destPage: params.collectorPage,
    }),
  );

  requireApiSuccess('insertTextLink source forward link', response);
}

async function createTextLinkElement(params: {
  page: number;
  rect: Rect;
  text: string;
  destPath: string;
  destPage: number;
}): Promise<Element> {
  const createRes = await PluginCommAPI.createElement(TYPE_LINK);
  const element = requireApiResult('createElement link', createRes);

  element.type = TYPE_LINK;
  element.pageNum = params.page;
  element.layerNum = 0;
  element.thickness = 0;
  element.maxX = params.rect.right;
  element.maxY = params.rect.bottom;

  if (!element.link) {
    throw new Error('createElement(TYPE_LINK) returned an element without link data.');
  }

  element.link.category = 0;
  element.link.X = params.rect.left;
  element.link.Y = params.rect.top;
  element.link.width = params.rect.right - params.rect.left;
  element.link.height = params.rect.bottom - params.rect.top;
  element.link.page = params.page;
  element.link.destPath = params.destPath;
  element.link.destPage = params.destPage;
  element.link.style = 0;
  element.link.linkType = 0;
  element.link.fontSize = COLLECTOR_LINK_LAYOUT.fontSize;
  element.link.fullText = params.text;
  element.link.showText = params.text;
  element.link.italic = 0;
  element.link.controlTrailNums = [];

  return element;
}
export async function createBacklinkElementForCollectorPage(params: {
  collectorPage: number;
  backlinkRect: Rect;
  sourcePath: string;
  sourcePage: number;
}): Promise<Element> {
  const text = getFileNameFromPath(params.sourcePath);

  logDebug('createBacklinkElementForCollectorPage start', {
    collectorPage: params.collectorPage,
    sourcePath: params.sourcePath,
    sourcePage: params.sourcePage,
    text,
    backlinkRect: params.backlinkRect,
  });

  return createTextLinkElement({
    page: params.collectorPage,
    rect: params.backlinkRect,
    text,
    destPath: params.sourcePath,
    destPage: params.sourcePage,
  });
}
/**
 * Adds a small text backlink on the fixed collector page pointing back to the
 * source note/page.
 *
 * This uses PluginFileAPI because Collector.note is not necessarily open.
 */
export async function insertBacklinkOnCollectorPage(params: {
  collectorPath: string;
  collectorPage: number;
  backlinkRect: Rect;
  sourcePath: string;
  sourcePage: number;
}): Promise<void> {
  const text = getFileNameFromPath(params.sourcePath);

  logDebug('insertBacklinkOnCollectorPage start', {
    collectorPath: params.collectorPath,
    collectorPage: params.collectorPage,
    sourcePath: params.sourcePath,
    sourcePage: params.sourcePage,
    text,
    backlinkRect: params.backlinkRect,
  });

  const linkElement = await createTextLinkElement({
    page: params.collectorPage,
    rect: params.backlinkRect,
    text,
    destPath: params.sourcePath,
    destPage: params.sourcePage,
  });

  try {
    const insertRes = await PluginFileAPI.insertElements(
      params.collectorPath,
      params.collectorPage,
      [linkElement],
    );

    requireApiSuccess('insertElements collector backlink', insertRes);
    } finally {
      await recycleElementIfPossible(
        linkElement,
        'standalone collector backlink insert',
      );
    }
}