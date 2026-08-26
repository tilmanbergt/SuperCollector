import {
  COLLECTOR_FIXED_TARGET_PAGE,
  COLLECTOR_INSERT_RECT,
  COLLECTOR_LAYOUT,
  COLLECTOR_NOTE_PATH,
} from '../collectorConfig';
import type {
  CollectorConfig,
  CollectorRegistry,
  CollectorTarget,
} from './collectorTypes';

export const DEFAULT_COLLECTOR_TARGET: CollectorTarget = {
  id: 'inbox',
  name: 'Inbox',
  page: COLLECTOR_FIXED_TARGET_PAGE,
  rect: COLLECTOR_INSERT_RECT,
  insertStyle: 'alwaysBottom',
};

export const DEFAULT_COLLECTOR: CollectorConfig = {
  id: 'main-collector',
  name: 'Collector.note',
  targetNotePath: COLLECTOR_NOTE_PATH,
  defaultTargetId: DEFAULT_COLLECTOR_TARGET.id,
  targets: [DEFAULT_COLLECTOR_TARGET],
  behavior: {
    addSourceLink: true,
    addBacklink: true,
    sourceAction: 'keep',
    scaleMode: {kind: 'preserve'},
    verticalGap: COLLECTOR_LAYOUT.verticalGap,
  },
};

export const DEFAULT_COLLECTOR_REGISTRY: CollectorRegistry = {
  version: 1,
  collectors: [DEFAULT_COLLECTOR],
};