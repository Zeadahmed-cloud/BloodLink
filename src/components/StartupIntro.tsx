import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily } from '@/constants/theme';

type StartupIntroProps = { reduceMotion: boolean; onComplete: () => void };

export function StartupIntro({ reduceMotion, onComplete }: StartupIntroProps) {
  const welcomeOpacity = useRef(new Animated.Value(0)).current;
  const brandOpacity = useRef(new Animated.Value(0)).current;
  const brandOffset = useRef(new Animated.Value(12)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      welcomeOpacity.setValue(1);
      brandOpacity.setValue(1);
      brandOffset.setValue(0);
      taglineOpacity.setValue(1);
      const timer = setTimeout(onComplete, 350);
      return () => clearTimeout(timer);
    }

    const sequence = Animated.sequence([
      Animated.timing(welcomeOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(brandOpacity, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.timing(brandOffset, { toValue: 0, duration: 520, useNativeDriver: true }),
      ]),
      Animated.timing(taglineOpacity, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.delay(300),
    ]);
    sequence.start(({ finished }) => { if (finished) onComplete(); });
    return () => sequence.stop();
  }, [brandOffset, brandOpacity, onComplete, reduceMotion, taglineOpacity, welcomeOpacity]);

  return (
    <View accessibilityLabel="BloodLink startup introduction" accessibilityRole="progressbar" style={styles.overlay}>
      <View style={styles.content}>
        <Animated.Text style={[styles.welcome, { opacity: welcomeOpacity }]}>Welcome to</Animated.Text>
        <Animated.Text style={[styles.brand, { opacity: brandOpacity, transform: [{ translateY: brandOffset }] }]}>BloodLink</Animated.Text>
        <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>Connect. Donate. Save lives.</Animated.Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  content: { width: '100%', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  welcome: { color: colors.muted, fontFamily: fontFamily.medium, fontSize: 15, letterSpacing: 0.4 },
  brand: { marginTop: 8, color: colors.primary, fontFamily: fontFamily.bold, fontSize: 40, letterSpacing: 0.1 },
  tagline: { marginTop: 12, color: colors.muted, fontFamily: fontFamily.regular, fontSize: 13, letterSpacing: 0.15 },
});
