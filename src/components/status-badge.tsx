import { Text, View, type ColorValue } from 'react-native';
import { activeStatuses } from '@/lib/types';
import { statusLabel } from '@/lib/i18n';
import { useSettings } from '@/lib/settings';
import { radius, size, space, type, usePalette } from '@/theme';
import { Icon, type IconName } from './icon';

export function StatusBadge({ status }: { status: string }) {
  const c = usePalette();
  const { language } = useSettings();
  const active = activeStatuses.has(status) || status === 'capturing';
  const { icon, color, backgroundColor }: { icon: IconName; color: ColorValue; backgroundColor: ColorValue } =
    status === 'failed' ? { icon: 'alert', color: c.danger, backgroundColor: c.dangerTint }
    : status === 'done' || status === 'completed' ? { icon: 'check', color: c.success, backgroundColor: c.successTint }
    : active ? { icon: status === 'capturing' ? 'mic' : 'clock', color: c.accent, backgroundColor: c.tint }
    : { icon: 'info', color: c.muted, backgroundColor: c.inset };
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs, alignSelf: 'flex-start',
    maxWidth: '100%', borderRadius: radius.pill, paddingHorizontal: space.xs, paddingVertical: space.xxs, backgroundColor }}>
    <Icon name={icon} size={size.smallIcon} color={color} />
    <Text style={[type.caption, { color, flexShrink: 1 }]}>{statusLabel(language, status)}</Text>
  </View>;
}
