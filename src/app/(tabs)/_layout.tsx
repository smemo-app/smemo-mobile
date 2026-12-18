import { NativeTabs } from 'expo-router/native-tabs';
import { usePalette } from '@/theme';

export const unstable_settings = { anchor: '(home)' };

export default function TabsLayout() {
  const c = usePalette();
  return <NativeTabs tintColor={c.accent} backgroundColor={c.surface} indicatorColor={c.tint} labelVisibilityMode="labeled" backBehavior="initialRoute">
    <NativeTabs.Trigger name="(home)"><NativeTabs.Trigger.Icon sf={{ default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }} md="forum" /><NativeTabs.Trigger.Label>Gespräche</NativeTabs.Trigger.Label></NativeTabs.Trigger>
    <NativeTabs.Trigger name="(chat)"><NativeTabs.Trigger.Icon sf={{ default: 'text.bubble', selected: 'text.bubble.fill' }} md="chat" /><NativeTabs.Trigger.Label>Chat</NativeTabs.Trigger.Label></NativeTabs.Trigger>
    <NativeTabs.Trigger name="(server)"><NativeTabs.Trigger.Icon sf="server.rack" md="dns" /><NativeTabs.Trigger.Label>Verbindung</NativeTabs.Trigger.Label></NativeTabs.Trigger>
  </NativeTabs>;
}
