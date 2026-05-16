import {PluginCommAPI, PluginFileAPI, PluginManager, PluginNoteAPI} from 'sn-plugin-lib';import type {Element} from 'sn-plugin-lib';
import {
  COLLECTOR_NOTE_PATH,
  COLLECTOR_PAGE_TEMPLATE,
} from './collectorConfig';
import {createElementsForCollector} from './cloneLassoElements';
import {createCollectorPlacement} from './placement';
import type {CapturedLasso} from './capturedLasso';
import {logDebug, logError} from './debugLog';

export type CollectLassoResult = {
  targetPath: string;
  targetPage: number;
  copiedCount: number;
  skippedCount: number;
  message: string;
  mode: CollectMode;
  diagnosticStickerPath?: string;
};
export type CollectMode = 'elements' | 'stickerDiagnostic';

export type CollectLassoOptions = {
  mode?: CollectMode;
  verboseLogging?: boolean;
};
function summarizeApiResponse<T>(
  response: {success: boolean; result?: T; error?: {message: string}},
): {
  success: boolean;
  hasResult: boolean;
  resultPreview: unknown;
  error: string | null;
} {
  return {
    success: response.success,
    hasResult: response.result !== undefined && response.result !== null,
    resultPreview:
      typeof response.result === 'string' ||
      typeof response.result === 'number' ||
      typeof response.result === 'boolean'
        ? response.result
        : response.result === undefined || response.result === null
          ? null
          : '[object]',
    error: response.error?.message ?? null,
  };
}
async function saveCurrentNoteBeforeFileWrites(label: string): Promise<void> {
  logDebug('saveCurrentNoteBeforeFileWrites start', {label});

  const response = await PluginNoteAPI.saveCurrentNote();

  logDebug('saveCurrentNoteBeforeFileWrites response', {
    label,
    success: response.success,
    hasResult: response.result !== undefined && response.result !== null,
    resultPreview:
      typeof response.result === 'boolean' ? response.result : '[object]',
    error: response.error?.message ?? null,
  });

  if (!response.success) {
    throw new Error(
      response.error?.message ??
        'Could not save current note before collector file write.',
    );
  }
}
function getApiResult<T>(
  label: string,
  response: {success: boolean; result?: T; error?: {message: string}},
): T {
  logDebug(`${label} response`, summarizeApiResponse(response));

  if (
    !response.success ||
    response.result === undefined ||
    response.result === null
  ) {
    throw new Error(response.error?.message ?? `${label} failed.`);
  }

  return response.result;
}

async function recycleElements(
  elements: Element[],
  label: string,
): Promise<void> {
  logDebug(`recycleElements start: ${label}`, {count: elements.length});

  for (const element of elements) {
    try {
      const maybeRecycle = (element as unknown as {recycle?: unknown}).recycle;

      if (typeof maybeRecycle !== 'function') {
        logDebug(`recycleElements skipped element without recycle(): ${label}`, {
          elementType: element.type,
          numInPage: element.numInPage,
        });
        continue;
      }

      await maybeRecycle.call(element);
    } catch (error) {
      logError(`Could not recycle element during ${label}`, error, {
        elementType: element.type,
        numInPage: element.numInPage,
      });
    }
  }

  logDebug(`recycleElements complete: ${label}`);
}
async function saveStickerDiagnostic(
  captured: CapturedLasso,
): Promise<CollectLassoResult> {
  logDebug('saveStickerDiagnostic start', {
    sourcePath: captured.sourcePath,
    sourcePage: captured.sourcePage,
    itemCount: captured.items.length,
    itemKinds: captured.items.map(item => item.kind),
  });

  const pluginDir = await PluginManager.getPluginDirPath();
  const stickerPath = `${pluginDir}/supercollector-diagnostic-${Date.now()}.sticker`;

  const response = await PluginCommAPI.saveStickerByLasso(stickerPath);

  logDebug('saveStickerByLasso response', summarizeApiResponse(response));

  if (!response.success) {
    throw new Error(
      response.error?.message ?? 'Could not save diagnostic sticker.',
    );
  }

  return {
    targetPath: stickerPath,
    targetPage: -1,
    copiedCount: 0,
    skippedCount: captured.skippedCount,
    mode: 'stickerDiagnostic',
    diagnosticStickerPath: stickerPath,
    message:
      'Sticker diagnostic saved the current lasso as a sticker file. It did not insert into Collector.note.',
  };
}
export async function collectCapturedLassoToCollectorNote(
  captured: CapturedLasso,
  options: CollectLassoOptions = {},
): Promise<CollectLassoResult> {
  let clonedElements: Element[] = [];
  const mode = options.mode ?? 'elements';
  logDebug('collectCapturedLassoToCollectorNote start', {
    collectorPath: COLLECTOR_NOTE_PATH,
    collectorTemplate: COLLECTOR_PAGE_TEMPLATE,
    sourcePath: captured.sourcePath,
    sourcePage: captured.sourcePage,
    lassoRect: captured.lassoRect,
    itemCount: captured.items.length,
    itemKinds: captured.items.map(item => item.kind),
    skippedDuringCapture: captured.skippedCount,
  });

  try {
    if (captured.items.length === 0) {
      throw new Error('The captured lasso selection contains no supported elements.');
    }
    if (captured.sourcePath === COLLECTOR_NOTE_PATH) {
      throw new Error(
        'Source note and Collector.note are the same file. Refusing to collect.',
      );
    }
    if (mode === 'stickerDiagnostic') {
      return await saveStickerDiagnostic(captured);
    }
    await saveCurrentNoteBeforeFileWrites('before collector page insert');

    if (!COLLECTOR_PAGE_TEMPLATE) {
      throw new Error(
        'Collector page template is missing. Set COLLECTOR_PAGE_TEMPLATE in collectorConfig.ts.',
      );
    }

    logDebug('getNoteTotalPageNum start', {
      collectorPath: COLLECTOR_NOTE_PATH,
    });

    const totalPages = getApiResult(
      'getNoteTotalPageNum',
      await PluginFileAPI.getNoteTotalPageNum(COLLECTOR_NOTE_PATH),
    );

    const targetPage = totalPages;

    logDebug('target page calculated', {
      totalPages,
      targetPage,
      note:
        'getNoteTotalPageNum returns count; appended page is addressed by zero-based index totalPages.',
    });

    const insertPageParams = {
      notePath: COLLECTOR_NOTE_PATH,
      page: totalPages,
      template: COLLECTOR_PAGE_TEMPLATE,
    };

    logDebug('insertNotePage start', {
      ...insertPageParams,
      templateType: typeof COLLECTOR_PAGE_TEMPLATE,
    });

    const insertPageRes = await PluginFileAPI.insertNotePage(insertPageParams);

    logDebug('insertNotePage response', summarizeApiResponse(insertPageRes));

    if (!insertPageRes.success) {
      throw new Error(
        insertPageRes.error?.message ?? 'Could not add collector page.',
      );
    }

    logDebug('createCollectorPlacement start', {
      sourcePath: captured.sourcePath,
      sourcePage: captured.sourcePage,
      targetPath: COLLECTOR_NOTE_PATH,
      targetPage,
      fallbackLassoRect: captured.lassoRect,
      itemCount: captured.items.length,
    });

    const placement = await createCollectorPlacement({
      sourcePath: captured.sourcePath,
      sourcePage: captured.sourcePage,
      targetPath: COLLECTOR_NOTE_PATH,
      targetPage,
      items: captured.items,
      fallbackLassoRect: captured.lassoRect,
    });

    logDebug('createCollectorPlacement complete', {
      contentBounds: placement.contentBounds,
      pixelDelta: placement.pixelDelta,
      sourcePageSize: placement.sourcePageSize,
      targetPageSize: placement.targetPageSize,
    });

    logDebug('createElementsForCollector start', {
      itemCount: captured.items.length,
      itemKinds: captured.items.map(item => item.kind),
      targetPage,
      pixelDelta: placement.pixelDelta,
      contentBounds: placement.contentBounds,
    });

    const cloneResult = await createElementsForCollector({
      items: captured.items,
      placement,
      targetPage,
    });

    clonedElements = cloneResult.clonedElements;

    logDebug('createElementsForCollector complete', {
      copiedCount: cloneResult.copiedCount,
      skippedCount: cloneResult.skippedCount,
      clonedElementCount: clonedElements.length,
      clonedElementTypes: clonedElements.map(element => element.type),
    });

    if (clonedElements.length === 0) {
      throw new Error(
        'No supported elements were copied. Try handwriting, a normal textbox, or simple geometry.',
      );
    }

    logDebug('insertElements start', {
      collectorPath: COLLECTOR_NOTE_PATH,
      targetPage,
      elementCount: clonedElements.length,
      elementTypes: clonedElements.map(element => element.type),
    });

    const insertElementsRes = await PluginFileAPI.insertElements(
      COLLECTOR_NOTE_PATH,
      targetPage,
      clonedElements,
    );

    logDebug('insertElements response', summarizeApiResponse(insertElementsRes));

    if (!insertElementsRes.success) {
      throw new Error(
        insertElementsRes.error?.message ?? 'Could not insert copied elements.',
      );
    }

    const displayPage = targetPage + 1;
    const totalSkipped = captured.skippedCount + cloneResult.skippedCount;

    const message =
      `Copied ${cloneResult.copiedCount} element(s) to Collector.note page ${displayPage}.` +
      (totalSkipped > 0
        ? ` Skipped ${totalSkipped} unsupported element(s).`
        : '');

    logDebug(`USER_STATUS: ${message}`, {
      targetPath: COLLECTOR_NOTE_PATH,
      targetPage,
      displayPage,
      copiedCount: cloneResult.copiedCount,
      skippedDuringCapture: captured.skippedCount,
      skippedDuringClone: cloneResult.skippedCount,
      totalSkipped,
    });

    return {
      targetPath: COLLECTOR_NOTE_PATH,
      targetPage,
      copiedCount: cloneResult.copiedCount,
      skippedCount: totalSkipped,
      message,
      mode,
    };
  } catch (error) {
    logError('collectCapturedLassoToCollectorNote failed', error, {
      collectorPath: COLLECTOR_NOTE_PATH,
      sourcePath: captured.sourcePath,
      sourcePage: captured.sourcePage,
      itemCount: captured.items.length,
      itemKinds: captured.items.map(item => item.kind),
      skippedDuringCapture: captured.skippedCount,
    });

    throw error;
  } finally {
    logDebug('collectCapturedLassoToCollectorNote finished', {
      clonedElementCount: clonedElements.length,
      note: 'cloned element recycling temporarily disabled during copy-integrity diagnosis',
    });
  }
}