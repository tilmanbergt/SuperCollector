import {StyleSheet} from 'react-native';

export const collectorStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#ffffff',
    padding: 24,
    justifyContent: 'center',
  },
  scrollRoot: {
    flex: 1,
    backgroundColor: '#ffffff',
    padding: 24,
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
  subtitle: {
    fontSize: 18,
    color: '#000000',
    marginBottom: 12,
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
    marginBottom: 16,
    lineHeight: 22,
  },
  metaBox: {
    borderWidth: 1,
    borderColor: '#000000',
    padding: 10,
    marginBottom: 18,
  },
  metaText: {
    fontSize: 14,
    color: '#000000',
    lineHeight: 20,
  },
  collectorRow: {
    borderWidth: 1,
    borderColor: '#000000',
    padding: 12,
    marginBottom: 10,
  },
  collectorName: {
    fontSize: 18,
    color: '#000000',
    fontWeight: '700',
    marginBottom: 8,
  },
  rowButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  button: {
    borderWidth: 1,
    borderColor: '#000000',
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginRight: 10,
    marginBottom: 10,
  },
  disabledButton: {
    opacity: 0.4,
  },
  buttonText: {
    fontSize: 16,
    color: '#000000',
  },
  targetButton: {
    borderWidth: 1,
    borderColor: '#000000',
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  targetText: {
    fontSize: 17,
    color: '#000000',
  },
  bottomRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  fieldBlock: {
    marginBottom: 14,
  },
  label: {
    fontSize: 15,
    color: '#000000',
    marginBottom: 6,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderColor: '#000000',
    paddingVertical: 8,
    paddingHorizontal: 10,
    fontSize: 16,
    color: '#000000',
    backgroundColor: '#ffffff',
  },
  smallInputRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  smallInputBlock: {
    width: 130,
    marginBottom: 10,
  },
  toggleRow: {
    borderWidth: 1,
    borderColor: '#000000',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  errorText: {
    fontSize: 15,
    color: '#000000',
    lineHeight: 21,
    marginBottom: 12,
    fontWeight: '700',
  },
});