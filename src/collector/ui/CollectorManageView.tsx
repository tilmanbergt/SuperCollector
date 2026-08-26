import React from 'react';
import {
  SafeAreaView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type {CollectorConfig} from '../model/collectorTypes';
import {collectorStyles as styles} from './collectorStyles';

type CollectorManageViewProps = {
  collectors: CollectorConfig[];
  isBusy?: boolean;
  status?: string;
  backLabel?: string;
  onEditCollector: (collectorId: string) => void;
  onImportConfig: () => void;
  onExportConfig: () => void;
  onBack: () => void;
};

export function CollectorManageView({
  collectors,
  isBusy = false,
  status,
  backLabel = 'Back',
  onEditCollector,
  onImportConfig,
  onExportConfig,
  onBack,
}: CollectorManageViewProps): React.JSX.Element {
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.title}>Manage collectors</Text>

        <Text style={styles.body}>
          Edit collectors, or import/export the collector JSON config.
        </Text>

        {status ? <Text style={styles.status}>{status}</Text> : null}

        <View style={styles.bottomRow}>
          <TouchableOpacity
            style={[styles.button, isBusy ? styles.disabledButton : null]}
            disabled={isBusy}
            onPress={onExportConfig}>
            <Text style={styles.buttonText}>Export config</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, isBusy ? styles.disabledButton : null]}
            disabled={isBusy}
            onPress={onImportConfig}>
            <Text style={styles.buttonText}>Import config</Text>
          </TouchableOpacity>
        </View>

        {collectors.map(collector => (
          <View key={collector.id} style={styles.collectorRow}>
            <Text style={styles.collectorName}>{collector.name}</Text>

            <Text style={styles.metaText}>
              Target note: {collector.targetNotePath}
            </Text>

            <View style={styles.bottomRow}>
              <TouchableOpacity
                style={[styles.button, isBusy ? styles.disabledButton : null]}
                disabled={isBusy}
                onPress={() => onEditCollector(collector.id)}>
                <Text style={styles.buttonText}>Edit</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        <View style={styles.bottomRow}>
          <TouchableOpacity
            style={styles.button}
            disabled={isBusy}
            onPress={onBack}>
            <Text style={styles.buttonText}>{backLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}