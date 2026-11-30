import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { tokens } from './src/generated/tokens';

export default function App() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>TERRAZZO / REACT NATIVE</Text>
        <Text role="heading" style={styles.title}>
          From tokens to native.
        </Text>
        <Text style={styles.description}>
          Colors, spacing, and type from one token file, used directly in
          StyleSheet.create.
        </Text>
      </View>
      <View style={styles.card}>
        <Text role="heading" style={styles.cardTitle}>
          Made of small decisions
        </Text>
        <Text style={styles.body}>
          This card uses generated tokens for its surface, padding, corners, and
          text. Edit tokens.json and run pnpm tokens to see them change.
        </Text>
        <View style={styles.sample}>
          <View
            style={styles.swatch}
            accessible
            accessibilityLabel="Accent color swatch"
          />
          <View style={styles.sampleLabel}>
            <Text style={styles.body}>color.accent</Text>
            <Text selectable style={styles.tokenValue}>
              {tokens['color.accent']}
            </Text>
          </View>
        </View>
      </View>
      <Text style={styles.footer}>
        Plain values. Native styles. Ready for Expo Go.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens['color.canvas'] },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: tokens['space.page'],
    paddingVertical: 64,
    gap: tokens['space.large'],
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  intro: { gap: tokens['space.medium'] },
  eyebrow: {
    color: tokens['color.accent'],
    fontSize: tokens['font.label'],
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  title: {
    color: tokens['color.ink'],
    fontSize: tokens['font.title'],
    fontWeight: '700',
  },
  description: {
    color: tokens['color.muted'],
    fontSize: tokens['font.body'],
    lineHeight: 26,
  },
  card: {
    backgroundColor: tokens['color.surface'],
    padding: tokens['space.large'],
    borderRadius: tokens['radius.card'],
    gap: tokens['space.medium'],
  },
  cardTitle: { color: tokens['color.ink'], fontSize: 22, fontWeight: '600' },
  body: {
    color: tokens['color.ink'],
    fontSize: tokens['font.body'],
    lineHeight: 26,
  },
  sample: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens['space.medium'],
    flexWrap: 'wrap',
  },
  swatch: {
    width: 48,
    height: 48,
    backgroundColor: tokens['color.accent'],
    borderRadius: tokens['space.small'],
  },
  sampleLabel: { flexShrink: 1 },
  tokenValue: { color: tokens['color.muted'], fontSize: tokens['font.label'] },
  footer: {
    color: tokens['color.ink'],
    fontSize: tokens['font.label'],
    opacity: tokens['opacity.subtle'],
  },
});
