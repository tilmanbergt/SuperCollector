import React, {useMemo, useState} from 'react';
import {
  Keyboard,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type {
  CollectorConfig,
  CollectorInsertStyle,
  CollectorTarget,
} from '../model/collectorTypes';
import {resolveDefaultTarget} from '../model/collectorRegistry';
import type {CapturedTargetBounds} from '../targetBounds';
import {collectorStyles as styles} from './collectorStyles';

type CollectorEditViewProps = {
  collector: CollectorConfig;
  isSaving: boolean;
  onSave: (collector: CollectorConfig) => void;
  onCancel: () => void;
  onResolveCurrentNotePath: () => Promise<string>;
  onResolveCurrentPage: () => Promise<number>;
  onCaptureCurrentLassoTargetBounds: () => Promise<CapturedTargetBounds>;
};

type FormState = {
  collectorName: string;
  targetNotePath: string;
  targetName: string;
  pageOneBased: string;
  rectLeft: string;
  rectTop: string;
  rectRight: string;
  rectBottom: string;
  addBacklink: boolean;
  addSourceLink: boolean;
  useMaxHeight: boolean;
  maxHeight: string;
  verticalGap: string;
  insertStyle: CollectorInsertStyle;
};

function toText(value: number): string {
  return String(value);
}

function parseInteger(label: string, value: string): number {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    throw new Error(`${label} is required.`);
  }

  const parsed = Number(trimmed);

  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    throw new Error(`${label} must be a whole number.`);
  }

  return parsed;
}

function createInitialForm(collector: CollectorConfig): FormState {
  const target = resolveDefaultTarget(collector);

  return {
    collectorName: collector.name,
    targetNotePath: collector.targetNotePath,
    targetName: target.name,
    pageOneBased: toText(target.page + 1),
    rectLeft: toText(target.rect.left),
    rectTop: toText(target.rect.top),
    rectRight: toText(target.rect.right),
    rectBottom: toText(target.rect.bottom),
    insertStyle: target.insertStyle ?? 'alwaysBottom',
    addBacklink: collector.behavior.addBacklink,
    addSourceLink: collector.behavior.addSourceLink,
    useMaxHeight: collector.behavior.scaleMode.kind === 'maxHeight',
    maxHeight:
      collector.behavior.scaleMode.kind === 'maxHeight'
        ? toText(collector.behavior.scaleMode.maxHeight)
        : '40',
    verticalGap: toText(collector.behavior.verticalGap),

  };
}

function buildUpdatedCollector(
  collector: CollectorConfig,
  form: FormState,
): CollectorConfig {
  const collectorName = form.collectorName.trim();
  const targetNotePath = form.targetNotePath.trim();
  const targetName = form.targetName.trim();

  if (collectorName.length === 0) {
    throw new Error('Collector name is required.');
  }

  if (targetNotePath.length === 0) {
    throw new Error('Target note path is required.');
  }

  if (targetName.length === 0) {
    throw new Error('Target name is required.');
  }

  const pageOneBased = parseInteger('Target page', form.pageOneBased);

  if (pageOneBased < 1) {
    throw new Error('Target page must be 1 or greater.');
  }

  const rect = {
    left: parseInteger('Rect left', form.rectLeft),
    top: parseInteger('Rect top', form.rectTop),
    right: parseInteger('Rect right', form.rectRight),
    bottom: parseInteger('Rect bottom', form.rectBottom),
  };

  if (rect.right <= rect.left) {
    throw new Error('Rect right must be greater than rect left.');
  }

  if (rect.bottom <= rect.top) {
    throw new Error('Rect bottom must be greater than rect top.');
  }

  const verticalGap = parseInteger('Vertical gap', form.verticalGap);
const maxHeight = parseInteger('Max height', form.maxHeight);

if (form.useMaxHeight && maxHeight <= 0) {
  throw new Error('Max height must be greater than 0.');
}
  if (verticalGap < 0) {
    throw new Error('Vertical gap must be 0 or greater.');
  }

  const currentDefaultTarget = resolveDefaultTarget(collector);

  const updatedTarget: CollectorTarget = {
    ...currentDefaultTarget,
    name: targetName,
    page: pageOneBased - 1,
    rect,
    insertStyle: form.insertStyle,
  };

  const targets = collector.targets.map(target =>
    target.id === currentDefaultTarget.id ? updatedTarget : target,
  );

  return {
    ...collector,
    name: collectorName,
    targetNotePath,
    defaultTargetId: updatedTarget.id,
    targets,
    behavior: {
      ...collector.behavior,
      addBacklink: form.addBacklink,
      addSourceLink: form.addSourceLink,
      sourceAction: 'keep',
      scaleMode: form.useMaxHeight
        ? {kind: 'maxHeight', maxHeight}
        : {kind: 'preserve'},
      verticalGap,
    },
  };
}

export function CollectorEditView({
  collector,
  isSaving,
  onSave,
  onCancel,
  onResolveCurrentNotePath,
  onResolveCurrentPage,
  onCaptureCurrentLassoTargetBounds,
}: CollectorEditViewProps): React.JSX.Element {
  const initialForm = useMemo(() => createInitialForm(collector), [collector]);
  const [form, setForm] = useState<FormState>(initialForm);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const updateField = <K extends keyof FormState>(
    key: K,
    value: FormState[K],
  ) => {
    setForm(current => ({
      ...current,
      [key]: value,
    }));
  };

  const applyCapturedTargetBounds = (captured: CapturedTargetBounds) => {
    setForm(current => ({
      ...current,
      targetNotePath: captured.notePath,
      pageOneBased: String(captured.page + 1),
      rectLeft: String(captured.rect.left),
      rectTop: String(captured.rect.top),
      rectRight: String(captured.rect.right),
      rectBottom: String(captured.rect.bottom),
    }));
  };

  const handleSetToCurrentNote = async () => {
    Keyboard.dismiss();

    try {
      setErrorMessage(null);
      const path = await onResolveCurrentNotePath();
      updateField('targetNotePath', path);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSetToCurrentPage = async () => {
    Keyboard.dismiss();

    try {
      setErrorMessage(null);
      const zeroBasedPage = await onResolveCurrentPage();
      updateField('pageOneBased', String(zeroBasedPage + 1));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSetTargetFromCurrentLasso = async () => {
    Keyboard.dismiss();

    try {
      setErrorMessage(null);
      const captured = await onCaptureCurrentLassoTargetBounds();
      applyCapturedTargetBounds(captured);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not read current lasso target bounds.',
      );
    }
  };

  const handleSave = () => {
    Keyboard.dismiss();

    try {
      setErrorMessage(null);
      const updatedCollector = buildUpdatedCollector(collector, form);
      onSave(updatedCollector);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCancel = () => {
    Keyboard.dismiss();
    onCancel();
  };

  const renderTextInput = (params: {
    value: string;
    onChangeText: (text: string) => void;
    numeric?: boolean;
    placeholder?: string;
  }) => (
    <TextInput
      style={styles.input}
      value={params.value}
      editable={!isSaving}
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType={params.numeric ? 'numeric' : 'default'}
      placeholder={params.placeholder}
      onChangeText={params.onChangeText}
    />
  );

  return (
    <SafeAreaView style={styles.scrollRoot}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag">
        <View style={styles.card}>
          <Text style={styles.title}>Edit collector</Text>

          <Text style={styles.body}>
            This edits the active collector configuration saved in collectors.json.
          </Text>

          {errorMessage ? (
            <Text style={styles.errorText}>{errorMessage}</Text>
          ) : null}

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Collector name</Text>
            {renderTextInput({
              value: form.collectorName,
              onChangeText: text => updateField('collectorName', text),
            })}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Target note path</Text>
            {renderTextInput({
              value: form.targetNotePath,
              onChangeText: text => updateField('targetNotePath', text),
            })}
          </View>

          <View style={styles.bottomRow}>
            <TouchableOpacity
              activeOpacity={0.75}
              style={[styles.button, isSaving ? styles.disabledButton : null]}
              disabled={isSaving}
              onPress={() => {
                void handleSetToCurrentNote();
              }}>
              <Text style={styles.buttonText}>Set to current note</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>Default target</Text>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Target name</Text>
            {renderTextInput({
              value: form.targetName,
              onChangeText: text => updateField('targetName', text),
            })}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Target page</Text>
            {renderTextInput({
              value: form.pageOneBased,
              numeric: true,
              placeholder: '1',
              onChangeText: text => updateField('pageOneBased', text),
            })}
          </View>

          <View style={styles.bottomRow}>
            <TouchableOpacity
              activeOpacity={0.75}
              style={[styles.button, isSaving ? styles.disabledButton : null]}
              disabled={isSaving}
              onPress={() => {
                void handleSetToCurrentPage();
              }}>
              <Text style={styles.buttonText}>Set to current page</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={[styles.button, isSaving ? styles.disabledButton : null]}
              disabled={isSaving}
              onPress={() => {
                void handleSetTargetFromCurrentLasso();
              }}>
              <Text style={styles.buttonText}>Set target from current lasso</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>Target rectangle</Text>

          <View style={styles.smallInputRow}>
            <View style={styles.smallInputBlock}>
              <Text style={styles.label}>Left</Text>
              {renderTextInput({
                value: form.rectLeft,
                numeric: true,
                placeholder: '96',
                onChangeText: text => updateField('rectLeft', text),
              })}
            </View>

            <View style={styles.smallInputBlock}>
              <Text style={styles.label}>Top</Text>
              {renderTextInput({
                value: form.rectTop,
                numeric: true,
                placeholder: '96',
                onChangeText: text => updateField('rectTop', text),
              })}
            </View>

            <View style={styles.smallInputBlock}>
              <Text style={styles.label}>Right</Text>
              {renderTextInput({
                value: form.rectRight,
                numeric: true,
                placeholder: '1308',
                onChangeText: text => updateField('rectRight', text),
              })}
            </View>

            <View style={styles.smallInputBlock}>
              <Text style={styles.label}>Bottom</Text>
              {renderTextInput({
                value: form.rectBottom,
                numeric: true,
                placeholder: '1776',
                onChangeText: text => updateField('rectBottom', text),
              })}
            </View>
          </View>
<Text style={styles.subtitle}>Insertion style</Text>

<TouchableOpacity
  activeOpacity={0.75}
  style={styles.toggleRow}
  disabled={isSaving}
  onPress={() => {
    Keyboard.dismiss();
    updateField('insertStyle', 'alwaysBottom');
  }}>
  <Text style={styles.buttonText}>
    Always on bottom: {form.insertStyle === 'alwaysBottom' ? 'selected' : 'off'}
  </Text>
</TouchableOpacity>

<TouchableOpacity
  activeOpacity={0.75}
  style={styles.toggleRow}
  disabled={true}
  onPress={() => {
    Keyboard.dismiss();
    updateField('insertStyle', 'firstFreeSpace');
  }}>
  <Text style={styles.buttonText}>
    First free space: later
  </Text>
</TouchableOpacity>
          <Text style={styles.subtitle}>Behavior</Text>

          <TouchableOpacity
            activeOpacity={0.75}
            style={styles.toggleRow}
            disabled={isSaving}
            onPress={() => {
              Keyboard.dismiss();
              updateField('addBacklink', !form.addBacklink);
            }}>
            <Text style={styles.buttonText}>
              Add backlink: {form.addBacklink ? 'on' : 'off'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            style={styles.toggleRow}
            disabled={isSaving}
            onPress={() => {
              Keyboard.dismiss();
              updateField('addSourceLink', !form.addSourceLink);
            }}>
            <Text style={styles.buttonText}>
              Add source link: {form.addSourceLink ? 'on' : 'off'}
            </Text>
          </TouchableOpacity>
<TouchableOpacity
  activeOpacity={0.75}
  style={styles.toggleRow}
  disabled={isSaving}
  onPress={() => {
    Keyboard.dismiss();
    updateField('useMaxHeight', !form.useMaxHeight);
  }}>
  <Text style={styles.buttonText}>
    Max height scaling: {form.useMaxHeight ? 'on' : 'off'}
  </Text>
</TouchableOpacity>

<View style={styles.fieldBlock}>
  <Text style={styles.label}>Max height</Text>
  {renderTextInput({
    value: form.maxHeight,
    numeric: true,
    placeholder: '40',
    onChangeText: text => updateField('maxHeight', text),
  })}
</View>

<Text style={styles.metaText}>
  Max height shrinks handwriting and geometry only. Textboxes keep their
  original size.
</Text>
          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Vertical gap</Text>
            {renderTextInput({
              value: form.verticalGap,
              numeric: true,
              placeholder: '32',
              onChangeText: text => updateField('verticalGap', text),
            })}
          </View>

          <View style={styles.bottomRow}>
            <TouchableOpacity
              activeOpacity={0.75}
              style={[styles.button, isSaving ? styles.disabledButton : null]}
              disabled={isSaving}
              onPress={handleSave}>
              <Text style={styles.buttonText}>
                {isSaving ? 'Saving...' : 'Save'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.button}
              disabled={isSaving}
              onPress={handleCancel}>
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}