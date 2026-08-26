import React from 'react';
import {
  SafeAreaView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type {
  CollectorConfig,
  CollectorTarget,
} from '../model/collectorTypes';
import {resolveDefaultTarget} from '../model/collectorRegistry';
import {collectorStyles as styles} from './collectorStyles';

type CollectorChooserViewProps = {
  collectors: CollectorConfig[];
  status: string;
  isBusy: boolean;
  isCaptureReady: boolean;
  itemCount: number;
  skippedDuringCapture: number;
  selectedCollectorForTargets: CollectorConfig | null;
  onCollect: (collector: CollectorConfig, target: CollectorTarget) => void;
  onCollectInBackground: (
    collector: CollectorConfig,
    target: CollectorTarget,
  ) => void;
  onShowTargets: (collector: CollectorConfig) => void;
  onBackToCollectors: () => void;
  onManageCollectors: () => void;
  onCancel: () => void;
};

export function CollectorChooserView({
  collectors,
  status,
  isBusy,
  isCaptureReady,
  itemCount,
  skippedDuringCapture,
  selectedCollectorForTargets,
  onCollect,
  onCollectInBackground,
  onShowTargets,
  onBackToCollectors,
  onManageCollectors,
  onCancel,
}: CollectorChooserViewProps): React.JSX.Element {
  const canCollect = isCaptureReady && !isBusy && itemCount > 0;

  if (selectedCollectorForTargets) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.card}>
          <Text style={styles.title}>{selectedCollectorForTargets.name}</Text>

          <Text style={styles.body}>
            Choose the target area for this collector.
          </Text>

          <Text style={styles.status}>{status}</Text>

{selectedCollectorForTargets.targets.map(target => (
  <View key={target.id} style={styles.collectorRow}>
    <Text style={styles.collectorName}>{target.name}</Text>

    <View style={styles.rowButtons}>
      <TouchableOpacity
        style={[
          styles.button,
          !canCollect ? styles.disabledButton : null,
        ]}
        disabled={!canCollect}
        onPress={() => onCollect(selectedCollectorForTargets, target)}>
        <Text style={styles.buttonText}>Collect</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.button,
          !canCollect ? styles.disabledButton : null,
        ]}
        disabled={!canCollect}
        onPress={() =>
          onCollectInBackground(selectedCollectorForTargets, target)
        }>
        <Text style={styles.buttonText}>BG test</Text>
      </TouchableOpacity>
    </View>
  </View>
))}

          <View style={styles.bottomRow}>
            <TouchableOpacity
              style={styles.button}
              disabled={isBusy}
              onPress={onBackToCollectors}>
              <Text style={styles.buttonText}>Back</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.button}
              disabled={isBusy}
              onPress={onCancel}>
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.title}>Collect entry</Text>

        <Text style={styles.body}>Choose where to collect this lasso selection.</Text>

        <Text style={styles.status}>{status}</Text>

        <View style={styles.metaBox}>
          <Text style={styles.metaText}>
            Capture:{' '}
            {isCaptureReady
              ? `${itemCount} item(s) ready`
              : isBusy
                ? 'reading...'
                : 'not ready'}
          </Text>

          {skippedDuringCapture > 0 ? (
            <Text style={styles.metaText}>
              Skipped during capture: {skippedDuringCapture}
            </Text>
          ) : null}
        </View>

     {collectors.map(collector => {
       const defaultTarget = resolveDefaultTarget(collector);
       const hasOtherTargets = collector.targets.length > 1;

       return (
         <View key={collector.id} style={styles.collectorRow}>
           <Text style={styles.collectorName}>{collector.name}</Text>

           <View style={styles.rowButtons}>
             <TouchableOpacity
               style={[
                 styles.button,
                 !canCollect ? styles.disabledButton : null,
               ]}
               disabled={!canCollect}
               onPress={() => onCollect(collector, defaultTarget)}>
               <Text style={styles.buttonText}>{defaultTarget.name}</Text>
             </TouchableOpacity>

             <TouchableOpacity
               style={[
                 styles.button,
                 !canCollect ? styles.disabledButton : null,
               ]}
               disabled={!canCollect}
               onPress={() => onCollectInBackground(collector, defaultTarget)}>
               <Text style={styles.buttonText}>BG test</Text>
             </TouchableOpacity>

             {hasOtherTargets ? (
               <TouchableOpacity
                 style={styles.button}
                 disabled={isBusy}
                 onPress={() => onShowTargets(collector)}>
                 <Text style={styles.buttonText}>Other...</Text>
               </TouchableOpacity>
             ) : null}
           </View>
         </View>
       );
     })}

        <View style={styles.bottomRow}>
          <TouchableOpacity
            style={styles.button}
            disabled={isBusy}
            onPress={onManageCollectors}>
            <Text style={styles.buttonText}>Manage collectors</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.button}
            disabled={isBusy}
            onPress={onCancel}>
            <Text style={styles.buttonText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}