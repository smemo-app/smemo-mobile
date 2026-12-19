import { NativeTabs } from 'expo-router/native-tabs';
import { useSettings } from '@/lib/settings';
import { usePalette } from '@/theme';

export const unstable_settings = { anchor: '(home)' };

export default function TabsLayout() {
  const c = usePalette();
  const { t } = useSettings();
  return <NativeTabs tintColor={c.accent} backgroundColor={c.surface} indicatorColor={c.tint} labelVisibilityMode="labeled" backBehavior="initialRoute">
    <NativeTabs.Trigger name="(home)"><NativeTabs.Trigger.Icon sf={{ default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }} md="forum" /><NativeTabs.Trigger.Label>{t('tabs.meetings')}</NativeTabs.Trigger.Label></NativeTabs.Trigger>
    <NativeTabs.Trigger name="(chat)"><NativeTabs.Trigger.Icon sf={{ default: 'text.bubble', selected: 'text.bubble.fill' }} md="chat" /><NativeTabs.Trigger.Label>{t('tabs.chat')}</NativeTabs.Trigger.Label></NativeTabs.Trigger>
    <NativeTabs.Trigger name="(settings)"><NativeTabs.Trigger.Icon sf="gearshape" md="settings" /><NativeTabs.Trigger.Label>{t('tabs.settings')}</NativeTabs.Trigger.Label></NativeTabs.Trigger>
  </NativeTabs>;
}
