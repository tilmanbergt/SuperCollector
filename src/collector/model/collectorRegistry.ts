import RNFS from 'react-native-fs';
import {PluginManager} from 'sn-plugin-lib';
import {logDebug, logError} from '../debugLog';
import {DEFAULT_COLLECTOR_REGISTRY} from './defaultCollectors';
import type {
  CollectorConfig,
  CollectorInsertStyle,
  CollectorRegistry,
  CollectorTarget,
} from './collectorTypes';

const COLLECTORS_FILE_NAME = 'collectors.json';
const COLLECTORS_TMP_FILE_NAME = 'collectors.tmp.json';

const COLLECTOR_EXPORT_DIR = '/storage/emulated/0/Export';
const COLLECTOR_EXPORT_FILE_NAME = 'supercollector-collectors.json';
export const COLLECTOR_EXPORT_FILE_PATH =
  `${COLLECTOR_EXPORT_DIR}/${COLLECTOR_EXPORT_FILE_NAME}`;

let cachedRegistry: CollectorRegistry | null = null;

function cloneDefaultRegistry(): CollectorRegistry {
  return JSON.parse(JSON.stringify(DEFAULT_COLLECTOR_REGISTRY));
}

async function getCollectorsFilePath(): Promise<string> {
  const pluginDir = await PluginManager.getPluginDirPath();
  return `${pluginDir}/${COLLECTORS_FILE_NAME}`;
}

async function getCollectorsTmpFilePath(): Promise<string> {
  const pluginDir = await PluginManager.getPluginDirPath();
  return `${pluginDir}/${COLLECTORS_TMP_FILE_NAME}`;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isUsableRect(value: unknown): boolean {
  const rect = value as {
    left?: unknown;
    top?: unknown;
    right?: unknown;
    bottom?: unknown;
  };

  return (
    typeof rect?.left === 'number' &&
    typeof rect?.top === 'number' &&
    typeof rect?.right === 'number' &&
    typeof rect?.bottom === 'number' &&
    rect.right > rect.left &&
    rect.bottom > rect.top
  );
}
function normalizeScaleMode(value: unknown):
  | {kind: 'preserve'}
  | {kind: 'maxHeight'; maxHeight: number} {
  const mode = value as {
    kind?: unknown;
    maxHeight?: unknown;
  };

  if (
    mode?.kind === 'maxHeight' &&
    typeof mode.maxHeight === 'number' &&
    Number.isFinite(mode.maxHeight) &&
    mode.maxHeight > 0
  ) {
    return {
      kind: 'maxHeight',
      maxHeight: Math.max(1, Math.floor(mode.maxHeight)),
    };
  }

  return {kind: 'preserve'};
}
function normalizeTarget(target: CollectorTarget): CollectorTarget {
  return {
    id: target.id.trim(),
    name: target.name.trim(),
    page: Math.max(0, Math.floor(target.page)),
    rect: {
      left: Math.floor(target.rect.left),
      top: Math.floor(target.rect.top),
      right: Math.floor(target.rect.right),
      bottom: Math.floor(target.rect.bottom),
    },
    insertStyle: normalizeInsertStyle(target.insertStyle),
  };
}
function normalizeInsertStyle(value: unknown): CollectorInsertStyle {
  return value === 'firstFreeSpace' ? 'firstFreeSpace' : 'alwaysBottom';
}
function validateRegistry(value: unknown): CollectorRegistry {
  const registry = value as CollectorRegistry;

  if (!registry || registry.version !== 1 || !Array.isArray(registry.collectors)) {
    throw new Error('Collector registry has an unsupported format.');
  }

  const collectors = registry.collectors.filter(collector => {
    if (!collector) {
      return false;
    }

    if (
      !isNonEmptyString(collector.id) ||
      !isNonEmptyString(collector.name) ||
      !isNonEmptyString(collector.targetNotePath) ||
      !isNonEmptyString(collector.defaultTargetId) ||
      !Array.isArray(collector.targets) ||
      collector.targets.length === 0
    ) {
      return false;
    }

    const validTargets = collector.targets
      .filter(target => {
        return (
          target &&
          isNonEmptyString(target.id) &&
          isNonEmptyString(target.name) &&
          typeof target.page === 'number' &&
          isUsableRect(target.rect)
        );
      })
      .map(normalizeTarget);

    if (validTargets.length === 0) {
      return false;
    }

    const defaultTargetExists = validTargets.some(
      target => target.id === collector.defaultTargetId,
    );

    collector.id = collector.id.trim();
    collector.name = collector.name.trim();
    collector.targetNotePath = collector.targetNotePath.trim();
    collector.targets = validTargets;

    if (!defaultTargetExists) {
      collector.defaultTargetId = validTargets[0].id;
    }

    collector.behavior = {
      addSourceLink: collector.behavior?.addSourceLink ?? true,
      addBacklink: collector.behavior?.addBacklink ?? true,
      sourceAction: collector.behavior?.sourceAction ?? 'keep',
      scaleMode: normalizeScaleMode(collector.behavior?.scaleMode),
      verticalGap:
        typeof collector.behavior?.verticalGap === 'number'
          ? Math.max(0, Math.floor(collector.behavior.verticalGap))
          : 32,
    };

    return true;
  });

  if (collectors.length === 0) {
    throw new Error('Collector registry contains no usable collectors.');
  }

  return {
    version: 1,
    collectors,
  };
}

export async function loadCollectorRegistry(): Promise<CollectorRegistry> {
  if (cachedRegistry) {
    return cachedRegistry;
  }

  const filePath = await getCollectorsFilePath();

  try {
    const exists = await RNFS.exists(filePath);

    if (!exists) {
      const defaults = cloneDefaultRegistry();
      await saveCollectorRegistry(defaults);
      cachedRegistry = defaults;

      logDebug('collector registry created from defaults', {
        filePath,
        collectorCount: defaults.collectors.length,
      });

      return defaults;
    }

    const raw = await RNFS.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    const registry = validateRegistry(parsed);

    cachedRegistry = registry;

    logDebug('collector registry loaded', {
      filePath,
      collectorCount: registry.collectors.length,
    });

    return registry;
  } catch (error) {
    logError('collector registry load failed; using defaults', error, {
      filePath,
    });

    const fallback = cloneDefaultRegistry();
    cachedRegistry = fallback;
    return fallback;
  }
}

export async function saveCollectorRegistry(
  registry: CollectorRegistry,
): Promise<void> {
  const filePath = await getCollectorsFilePath();
  const tmpPath = await getCollectorsTmpFilePath();
  const validated = validateRegistry(registry);
  const json = JSON.stringify(validated, null, 2);

  await RNFS.writeFile(tmpPath, json, 'utf8');
  await RNFS.copyFile(tmpPath, filePath);

  try {
    await RNFS.unlink(tmpPath);
  } catch (error) {
    logDebug('collector registry tmp cleanup failed', {
      tmpPath,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  cachedRegistry = validated;

  logDebug('collector registry saved', {
    filePath,
    collectorCount: validated.collectors.length,
  });
}

export async function exportCollectorRegistry(): Promise<string> {
  const registry = await loadCollectorRegistry();
  const validated = validateRegistry(registry);
  const json = JSON.stringify(validated, null, 2);

  const dirExists = await RNFS.exists(COLLECTOR_EXPORT_DIR);

  if (!dirExists) {
    await RNFS.mkdir(COLLECTOR_EXPORT_DIR);
  }

  await RNFS.writeFile(COLLECTOR_EXPORT_FILE_PATH, json, 'utf8');

  logDebug('collector registry exported', {
    exportPath: COLLECTOR_EXPORT_FILE_PATH,
    collectorCount: validated.collectors.length,
  });

  return COLLECTOR_EXPORT_FILE_PATH;
}

export async function importCollectorRegistry(): Promise<CollectorRegistry> {
  const exists = await RNFS.exists(COLLECTOR_EXPORT_FILE_PATH);

  if (!exists) {
    throw new Error(
      `No collector config found at ${COLLECTOR_EXPORT_FILE_PATH}.`,
    );
  }

  const raw = await RNFS.readFile(COLLECTOR_EXPORT_FILE_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  const validated = validateRegistry(parsed);

  await saveCollectorRegistry(validated);

  logDebug('collector registry imported', {
    importPath: COLLECTOR_EXPORT_FILE_PATH,
    collectorCount: validated.collectors.length,
  });

  return validated;
}

export async function updateCollectorInRegistry(
  updatedCollector: CollectorConfig,
): Promise<CollectorRegistry> {
  const registry = await loadCollectorRegistry();

  const nextRegistry: CollectorRegistry = {
    version: 1,
    collectors: registry.collectors.map(collector =>
      collector.id === updatedCollector.id ? updatedCollector : collector,
    ),
  };

  await saveCollectorRegistry(nextRegistry);

  return nextRegistry;
}

export function resolveDefaultTarget(
  collector: CollectorConfig,
): CollectorTarget {
  return (
    collector.targets.find(target => target.id === collector.defaultTargetId) ??
    collector.targets[0]
  );
}

export function resolveTarget(
  collector: CollectorConfig,
  targetId: string,
): CollectorTarget {
  const target = collector.targets.find(item => item.id === targetId);

  if (!target) {
    throw new Error(
      `Collector target "${targetId}" was not found for collector "${collector.name}".`,
    );
  }

  return target;
}

export function resetCollectorRegistryCacheForTests(): void {
  cachedRegistry = null;
}