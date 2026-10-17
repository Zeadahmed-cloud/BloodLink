import { StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily, spacing, typography } from '@/constants/theme';

export function PageHeader({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  return (
    <View style={styles.wrapper}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs },
  eyebrow: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: typography.caption, letterSpacing: 1.1, textTransform: 'uppercase' },
  title: { color: colors.text, fontFamily: fontFamily.bold, fontSize: typography.title },
  subtitle: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: typography.body, lineHeight: 22 },
});
