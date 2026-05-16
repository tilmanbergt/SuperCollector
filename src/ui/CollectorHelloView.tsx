import React from 'react';
import {
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

type CollectorHelloViewProps = {
  status: string;
  onClose: () => void;
};

export function CollectorHelloView({
  status,
  onClose,
}: CollectorHelloViewProps): React.JSX.Element {
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.title}>Hello Collector World</Text>

        <Text style={styles.body}>
          The lasso Collect action opened SuperCollector successfully.
        </Text>

        <Text style={styles.status}>{status}</Text>

        <TouchableOpacity style={styles.button} onPress={onClose}>
          <Text style={styles.buttonText}>Close</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#ffffff',
    padding: 24,
    justifyContent: 'center',
  },
  card: {
    borderWidth: 1,
    borderColor: '#000000',
    padding: 24,
    backgroundColor: '#ffffff',
  },
  title: {
    fontSize: 26,
    color: '#000000',
    marginBottom: 16,
    fontWeight: '700',
  },
  body: {
    fontSize: 18,
    color: '#000000',
    marginBottom: 16,
    lineHeight: 26,
  },
  status: {
    fontSize: 15,
    color: '#000000',
    marginBottom: 24,
    lineHeight: 22,
  },
  button: {
    borderWidth: 1,
    borderColor: '#000000',
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignSelf: 'flex-start',
  },
  buttonText: {
    fontSize: 18,
    color: '#000000',
  },
});