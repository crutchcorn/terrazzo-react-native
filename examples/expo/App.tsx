import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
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
          Typography, borders, shadows, and OKLCH colors from one token file,
          used directly in StyleSheet.create.
        </Text>
      </View>
      <View style={styles.card}>
        <Text role="heading" style={styles.cardTitle}>
          Native by design
        </Text>
        <Text style={styles.body}>
          A complete typography token, a one-pixel border, and two shadow
          layers. All composed from generated style objects.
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
      <View style={styles.gradientCard}>
        <Text role="heading" style={styles.cardTitle}>
          A softer landing
        </Text>
        <Text style={styles.body}>
          Gradient stops become a native backgroundImage. This inset panel uses
          the same shadow token format, with spread and color alpha preserved.
        </Text>
        <View style={styles.insetPanel}>
          <Text style={styles.tokenValue}>shadow.inset + border.sample</Text>
        </View>
      </View>
      <Text style={styles.footer}>
        Edit tokens.json, then run pnpm tokens to regenerate.
      </Text>
    </ScrollView>
  );
}

// Font loading and platform font availability belong to the consuming app.
const fontFamily = Platform.select({
  ios: tokens['font.family'],
  android: 'sans-serif',
  default: 'system-ui',
});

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
    ...tokens['typography.label'],
    fontFamily,
    color: tokens['color.accent'],
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  title: {
    ...tokens['typography.title'],
    fontFamily,
    color: tokens['color.ink'],
  },
  description: {
    ...tokens['typography.body'],
    fontFamily,
    color: tokens['color.muted'],
  },
  card: {
    ...tokens['border.card'],
    ...tokens['shadow.card'],
    backgroundColor: tokens['color.surface'],
    padding: tokens['space.large'],
    borderRadius: tokens['radius.card'],
    gap: tokens['space.medium'],
  },
  cardTitle: {
    ...tokens['typography.heading'],
    fontFamily,
    color: tokens['color.ink'],
  },
  body: {
    ...tokens['typography.body'],
    fontFamily,
    color: tokens['color.ink'],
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
  tokenValue: {
    ...tokens['typography.label'],
    fontFamily,
    color: tokens['color.muted'],
  },
  gradientCard: {
    ...tokens['gradient.surface'],
    ...tokens['border.card'],
    padding: tokens['space.large'],
    borderRadius: tokens['radius.card'],
    gap: tokens['space.medium'],
  },
  insetPanel: {
    ...tokens['shadow.inset'],
    ...tokens['border.sample'],
    padding: tokens['space.medium'],
    borderRadius: tokens['space.small'],
    backgroundColor: tokens['color.surface'],
  },
  footer: {
    ...tokens['typography.label'],
    fontFamily,
    color: tokens['color.ink'],
    opacity: tokens['opacity.subtle'],
  },
});
