import { StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily, radius, spacing, typography } from '@/constants/theme';

export function Notice({ children, tone = 'info' }: { children: string; tone?: 'info' | 'error' }) {
  const error = tone === 'error';
  return (
    <View accessibilityRole="alert" style={[styles.container, error && styles.errorContainer]}>
      <Text style={[styles.text, error && styles.errorText]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.md, borderRadius: radius.control, backgroundColor: colors.softBlue },
  errorContainer: { backgroundColor: '#FEF2F2' },
  text: { color: colors.blue, fontFamily: fontFamily.regular, fontSize: typography.body, lineHeight: 21 },
  errorText: { color: colors.emergency },
});
