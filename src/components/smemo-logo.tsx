import { Image } from 'react-native';
import { radius, size, space } from '@/theme';

export function SmemoLogo({ variant }: { variant: 'header' | 'login' | 'tutorial' }) {
  const compact = variant !== 'tutorial';
  const edge = variant === 'login' ? space.section : space.huge;
  return <Image
    source={compact ? require('../../assets/smemo-mark.png') : require('../../assets/splash-icon.png')}
    accessible={false}
    resizeMode="cover"
    style={compact
      ? { width: edge, height: edge, borderRadius: radius.md, marginEnd: variant === 'header' && process.env.EXPO_OS === 'android' ? space.sm : 0 }
      : { width: size.record + space.xxl, height: size.record, borderRadius: radius.lg }}
  />;
}
