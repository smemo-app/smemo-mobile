import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { Icon } from './icon';
import { IconButton } from './ui';
import { useSettings } from '@/lib/settings';
import { motion, radius, size, space, type, usePalette } from '@/theme';

type Props = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  label: string;
  favorites: boolean;
  onToggleFavorites: () => void;
  searchID: string;
  favoritesID: string;
};

export function LibrarySearch({ value, onChangeText, placeholder, label, favorites, onToggleFavorites, searchID, favoritesID }: Props) {
  const c = usePalette();
  const { t } = useSettings();
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
    <View style={{ flex: 1, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs,
      paddingStart: space.sm, backgroundColor: c.surface, borderRadius: radius.lg, borderCurve: 'continuous',
      borderWidth: 1, borderColor: focused ? c.accent : c.surface }}>
      <Icon name="search" color={focused ? c.accent : c.muted} />
      <TextInput value={value} onChangeText={onChangeText} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        accessibilityLabel={label} testID={searchID} placeholder={placeholder} placeholderTextColor={c.muted}
        autoCapitalize="none" autoCorrect={false} returnKeyType="search" selectionColor={c.accent}
        style={[type.body, { flex: 1, minHeight: size.touch, paddingVertical: space.xs, paddingHorizontal: 0, color: c.text }]} />
      {!!value && <IconButton label={t('search.clear')} icon="close" onPress={() => onChangeText('')} />}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={t('search.favorites')} accessibilityHint={t('search.favoritesHint')}
      accessibilityState={{ selected: favorites }} onPress={onToggleFavorites} testID={favoritesID}
      style={({ pressed }) => ({ width: size.touch, height: size.touch, alignItems: 'center', justifyContent: 'center',
        borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: favorites ? c.accent : c.surface, opacity: pressed ? 0.8 : 1 })}>
      {({ pressed }) => <Animated.View style={{ transform: [{ scale: pressed && !reduced ? 0.97 : 1 }],
        transitionProperty: 'transform', transitionDuration: reduced ? 0 : motion.press, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
        <Icon name={favorites ? 'starFilled' : 'star'} color={favorites ? c.onAccent : c.muted} />
      </Animated.View>}
    </Pressable>
  </View>;
}
