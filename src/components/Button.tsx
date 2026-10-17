import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { colors, fontFamily, radius, spacing, typography } from '@/constants/theme';

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'quiet';
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
};

export function Button({ label, onPress, variant = 'primary', disabled, loading, icon }: ButtonProps) {
  const secondary = variant === 'secondary';
  const quiet = variant === 'quiet';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading) }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        secondary && styles.secondary,
        quiet && styles.quiet,
        (disabled || loading) && styles.disabled,
        pressed && !disabled && !loading && styles.pressed,
      ]}
    >
      {loading ? <ActivityIndicator color={secondary || quiet ? colors.primary : colors.surface} /> : icon}
      <Text style={[styles.label, (secondary || quiet) && styles.secondaryLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.control,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primary,
  },
  secondary: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  quiet: { backgroundColor: 'transparent' },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.84 },
  label: { color: colors.surface, fontFamily: fontFamily.bold, fontSize: typography.body },
  secondaryLabel: { color: colors.primary },
});
