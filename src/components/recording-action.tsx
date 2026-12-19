import { Pressable, Text, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { Icon } from './icon';
import { useSettings } from '@/lib/settings';
import { motion, radius, size, space, type, usePalette } from '@/theme';

// A static motif, distinct from the live input meter on the recording screen.
const bars = [10, 20, 12, 28, 48, 24, 38, 60, 36, 18, 40, 54, 26, 14, 30, 38, 18, 8];

export function RecordingAction({ connected, onPress }: { connected: boolean; onPress: () => void }) {
  const c = usePalette();
  const { t } = useSettings();
  const reduced = useReducedMotion();
  const title = connected ? t('action.newRecording') : t('action.connectServer');
  return <Pressable onPress={onPress} testID="new-recording" accessibilityLabel={title} accessibilityRole="button"
    accessibilityHint={connected ? t('action.newRecordingHint') : t('action.connectServerHint')}>
    {({ pressed }) => <Animated.View style={{
      transform: [{ scale: pressed && !reduced ? 0.97 : 1 }], opacity: pressed ? 0.9 : 1,
      transitionProperty: ['transform', 'opacity'], transitionDuration: reduced ? 0 : motion.press,
      transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
    }}>
      <View style={{ backgroundColor: c.hero, borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden',
        paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, gap: space.xxs }}>
          <Text style={[type.heading, { color: c.onHero }]}>{title}</Text>
          <Text style={[type.subhead, { color: c.heroMuted }]}>{connected ? t('action.recordOrImport') : t('action.signInSmemo')}</Text>
        </View>
        <View accessible={false} style={{ width: size.record, alignItems: 'flex-end', justifyContent: 'center' }}>
          <View style={{ position: 'absolute', right: -space.sm, flexDirection: 'row', alignItems: 'center', gap: space.xxs }}>
            {bars.map((height, index) => <View key={index} style={{ width: 3, height, borderRadius: radius.pill,
              backgroundColor: c.heroAccent, opacity: 0.12 + 0.28 * (1 - Math.abs(index - 9) / 9) }} />)}
          </View>
          <View style={{ width: size.touch, height: size.touch, borderRadius: radius.pill, backgroundColor: c.heroAccent,
            alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={connected ? 'mic' : 'server'} size={size.largeIcon} color={c.hero} />
          </View>
        </View>
      </View>
    </Animated.View>}
  </Pressable>;
}
