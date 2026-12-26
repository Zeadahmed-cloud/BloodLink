import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { colors } from '@/constants/theme';

export type AppIconName = ComponentProps<typeof Ionicons>['name'];
export function Icon({ name, size = 20, color = colors.primary }: { name: AppIconName; size?: number; color?: ColorValue | null }) {
  return <Ionicons name={name} size={size} color={color as string | undefined} />;
}
