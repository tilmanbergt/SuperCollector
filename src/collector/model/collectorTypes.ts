import type {Rect} from '../geometry';

export type CollectScaleMode =
  | {kind: 'preserve'}
  | {kind: 'maxHeight'; maxHeight: number};

export type CollectorSourceAction = 'keep' | 'delete' | 'mark';

export type CollectorBehavior = {
  addSourceLink: boolean;
  addBacklink: boolean;
  sourceAction: CollectorSourceAction;
  scaleMode: CollectScaleMode;
  verticalGap: number;
};

export type CollectorTarget = {
  id: string;
  name: string;
  page: number;
  rect: Rect;
};

export type CollectorConfig = {
  id: string;
  name: string;
  targetNotePath: string;
  defaultTargetId: string;
  targets: CollectorTarget[];
  behavior: CollectorBehavior;
};

export type CollectorRegistry = {
  version: 1;
  collectors: CollectorConfig[];
};