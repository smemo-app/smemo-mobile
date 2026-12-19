import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { RecordingCheckSettings } from '@/components/recording-check-settings';
import { SmemoLogo } from '@/components/smemo-logo';
import { useRecordingCheck } from '@/lib/recording-check-preferences';
import { useSettings } from '@/lib/settings';
import { Icon, type IconName } from '@/components/icon';
import { Button, ErrorNotice, Screen } from '@/components/ui';
import { useConnection } from '@/lib/connection';
import { markTutorialSeen, skipTutorialThisLaunch } from '@/lib/tutorial';
import { motion, radius, size, space, type, usePalette } from '@/theme';

type Step = { icon: IconName | 'logo'; title: string; body?: string; hintIcon?: IconName; hint?: string };

const steps: Step[] = [
  { icon: 'logo', title: 'tutorial.step1Title', body: 'tutorial.step1Body', hintIcon: 'shield', hint: 'tutorial.step1Hint' },
  { icon: 'mic', title: 'tutorial.step2Title', body: 'tutorial.step2Body', hintIcon: 'info', hint: 'tutorial.step2Hint' },
  { icon: 'clock', title: 'tutorial.step3Title' },
  { icon: 'person', title: 'tutorial.step4Title', body: 'tutorial.step4Body', hintIcon: 'shield', hint: 'tutorial.step4Hint' },
  { icon: 'sparkle', title: 'tutorial.step5Title', body: 'tutorial.step5Body', hintIcon: 'text', hint: 'tutorial.step5Hint' },
  { icon: 'chat', title: 'tutorial.step6Title', body: 'tutorial.step6Body', hintIcon: 'clock', hint: 'tutorial.step6Hint' },
  { icon: 'folder', title: 'tutorial.step7Title', body: 'tutorial.step7Body', hintIcon: 'tag', hint: 'tutorial.step7Hint' },
];

export default function TutorialScreen() {
  const navigation = useNavigation();
  const { saving: savingInterval } = useRecordingCheck();
  const { configured } = useConnection();
  const { t } = useSettings();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const c = usePalette();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const step = steps[index];
  const blocked = busy || savingInterval;
  const last = index === steps.length - 1;
  const replay = from === 'settings';
  const finishTitle = replay ? t('tutorial.toSettings') : configured ? t('tutorial.toConversations') : t('tutorial.toSignIn');
  const violet = step.icon === 'sparkle' || step.icon === 'chat';
  const accent = violet ? c.violet : c.accent;

  async function finishFor(scope: 'persistent' | 'launch') {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      if (scope === 'launch') skipTutorialThisLaunch();
      else await markTutorialSeen();
    } catch {
      setError(t('tutorial.saveError'));
      setBusy(false);
      saving.current = false;
      return;
    }
    // A deep link or a system back gesture may have changed focus during the write.
    if (!navigation.isFocused()) {
      setBusy(false);
      saving.current = false;
      return;
    }
    if (replay && router.canGoBack()) router.back();
    else router.replace(configured ? '/(tabs)/(home)' : '/settings/server');
  }

  const finish = () => finishFor('persistent');

  return <Screen key={index} contentContainerStyle={{ flexGrow: 1, gap: space.md, paddingTop: space.xs }}>
    <View style={{ gap: space.xs }}>
      <View style={{ minHeight: size.button, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[type.subhead, { color: c.muted }]}>{t('tutorial.step', { index: index + 1, total: steps.length })}</Text>
        {!last && <Button title={t('common.skip')} variant="ghost" testID="tutorial-skip" onPress={finish} disabled={blocked} />}
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={t('tutorial.progressLabel')} accessibilityValue={{ min: 0, now: index + 1, max: steps.length }}
        style={{ flexDirection: 'row', gap: space.xs }}>
        {steps.map((item, i) => <View key={item.icon} style={{ flex: 1, height: space.xxs, borderRadius: radius.pill, backgroundColor: i <= index ? c.accent : c.line }} />)}
      </View>
    </View>
    <Animated.View entering={reduced ? undefined : FadeIn.duration(motion.feedback)} style={{ flexGrow: 1, gap: space.lg, justifyContent: 'center' }}>
      {step.icon === 'logo' ? <SmemoLogo variant="tutorial" /> : step.icon !== 'clock' && <View style={{ width: size.record, height: size.record, borderRadius: radius.hero, alignItems: 'center', justifyContent: 'center',
        backgroundColor: step.icon === 'mic' ? c.hero : violet ? c.violetTint : c.tint }}>
        <Icon name={step.icon} color={step.icon === 'mic' ? c.heroAccent : accent} size={space.huge} />
      </View>}
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[type.title, { color: c.text }]}>{t(step.title)}</Text>
      {step.icon === 'clock' ? <RecordingCheckSettings embedded /> : <>
        <Text style={[type.body, { color: c.text }]}>{t(step.body ?? '')}</Text>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <Icon name={step.hintIcon ?? 'info'} color={accent} />
          <Text style={[type.subhead, { flex: 1, color: c.muted }]}>{t(step.hint ?? '')}</Text>
        </View>
      </>}
    </Animated.View>
    {!!error && <View style={{ gap: space.xs }}>
      <ErrorNotice message={error} onRetry={blocked ? undefined : finish} />
      <Button title={t('tutorial.skipOnce')} variant="secondary" testID="tutorial-skip-once"
        disabled={blocked} onPress={() => finishFor('launch')} />
    </View>}
    <View style={{ gap: space.xxs }}>
      <Button title={last ? finishTitle : t('common.next')} icon={last && replay ? 'check' : 'arrow'} testID={last ? 'tutorial-finish' : 'tutorial-next'}
        busy={busy} disabled={savingInterval} onPress={last ? finish : () => setIndex(index + 1)} />
      {index > 0 ? <Button title={t('common.back')} variant="ghost" testID="tutorial-back" disabled={blocked} onPress={() => setIndex(index - 1)} />
        : null}
    </View>
  </Screen>;
}
