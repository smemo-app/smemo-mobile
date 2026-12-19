import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { Icon } from '@/components/icon';
import { Button, Chip, ErrorNotice, Loading, Screen } from '@/components/ui';
import { useApi } from '@/lib/connection';
import { useSettings } from '@/lib/settings';
import { errorMessage, type LlmModel, type LlmProviders, type Prompt } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function AnalysisScreen() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const { t } = useSettings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [prompts, setPrompts] = useState<Prompt[] | null>(null);
  const [catalog, setCatalog] = useState<LlmProviders | null>(null);
  const [modelError, setModelError] = useState('');
  const [selected, setSelected] = useState('');
  const [picked, setPicked] = useState<{ provider: string; model: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const submitting = useRef(false);
  usePreventRemove(busy, () => { /* The submit action disables dismissal until accepted. */ });

  useEffect(() => {
    let active = true;
    api.prompts().then(data => {
      if (!active) return;
      setPrompts(data.prompts); setError('');
      setSelected(current => current || data.prompts.find(p => p.key === 'summary')?.key || data.prompts[0]?.key || '');
    }).catch(e => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [api, refresh]);

  // Installierte Modelle (Provider-Katalog). Ein Fehler ist nicht fatal:
  // dann wertet der Server mit seinem Standardmodell aus.
  useEffect(() => {
    let active = true;
    api.analysisProviders().then(data => {
      if (!active) return;
      setCatalog(data);
      setModelError('');
    }).catch(e => { if (active) setModelError(errorMessage(e)); });
    return () => { active = false; };
  }, [api, refresh]);

  const template = useMemo(() => prompts?.find(item => item.key === selected) || null, [prompts, selected]);

  const installed = useMemo(() => {
    if (!catalog) return [] as { provider: string; model: LlmModel }[];
    return catalog.providers.flatMap(item =>
      item.models.filter(entry => entry.installed !== false).map(entry => ({ provider: item.name, model: entry })));
  }, [catalog]);

  // Standardmodell: Vorlage hat Vorrang, sonst das Server-Standardmodell.
  const fallback = useMemo(() => {
    if (template?.provider && template?.model) return { provider: template.provider, model: template.model };
    if (!catalog) return null;
    const providerName = catalog.default_provider || catalog.providers[0]?.name || '';
    const info = catalog.providers.find(item => item.name === providerName) || catalog.providers[0];
    const models = info?.models.filter(entry => entry.installed !== false) || [];
    const model = models.find(entry => entry.id === info?.default_model) || models[0];
    return info && model ? { provider: info.name, model: model.id } : null;
  }, [template, catalog]);

  const choice = picked ?? fallback;
  const chosen = installed.find(entry => entry.provider === choice?.provider && entry.model.id === choice?.model)?.model;

  async function generate() {
    if (!selected || submitting.current) return;
    submitting.current = true; setBusy(true); setError('');
    try {
      await api.analyze(id, selected, choice ? choice : {});
      setBusy(false);
      setTimeout(() => router.back(), 0);
    } catch (e) { setError(errorMessage(e)); }
    finally { submitting.current = false; setBusy(false); }
  }

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <Screen contentContainerStyle={{ gap: space.md, paddingBottom: Math.max(insets.bottom, space.md) + space.lg }}>
      <View style={{ gap: space.xs }}><Text style={[type.heading, { color: c.text }]}>{t('analysis.question')}</Text><Text style={[type.subhead, { color: c.muted }]}>{t('analysis.intro')}</Text></View>
      {!prompts && !error && <Loading label={t('analysis.templatesLoading')} />}
      {prompts?.length === 0 && <Text style={[type.subhead, { color: c.muted }]}>{t('analysis.noTemplates')}</Text>}
      {!!prompts?.length && <View style={{ gap: space.sm }}>
        {prompts.map(prompt => {
          const active = selected === prompt.key;
          return <Pressable key={prompt.key} testID={'template-' + prompt.key} accessibilityRole="radio" accessibilityState={{ selected: active }}
            disabled={busy} onPress={() => setSelected(prompt.key)}
            style={({ pressed }) => ({ gap: space.xxs, padding: space.md, borderRadius: radius.lg, borderCurve: 'continuous',
              borderWidth: 1, borderColor: active ? c.accent : c.line, backgroundColor: active ? c.tint : pressed ? c.inset : c.surface })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
              <Text style={[type.headline, { color: c.text, flex: 1 }]}>{prompt.title}</Text>
              {active && <Icon name="check" color={c.accent} size={size.smallIcon} />}
            </View>
            {!!prompt.description && <Text style={[type.subhead, { color: c.muted }]}>{prompt.description}</Text>}
          </Pressable>;
        })}
      </View>}

      <View style={{ gap: space.xs }}>
        <Text style={[type.subhead, { color: c.muted }]}>{t('analysis.modelSection')}</Text>
        {!catalog && !modelError && <Loading label={t('analysis.modelLoading')} />}
        {!!modelError && <Text style={[type.caption, { color: c.muted }]}>{t('analysis.modelError')}</Text>}
        {catalog && !installed.length && !modelError && <Text style={[type.caption, { color: c.muted }]}>{t('analysis.modelError')}</Text>}
        {catalog && !!installed.length && catalog.providers.filter(item => item.models.some(entry => entry.installed !== false)).map(item =>
          <View key={item.name} style={{ gap: space.xs }}>
            <Text style={[type.caption, { color: c.muted }]}>{item.name}{item.available ? '' : ' · ' + t('analysis.offline')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {item.models.filter(entry => entry.installed !== false).map(entry => <Chip key={item.name + '/' + entry.id} label={entry.id}
                testID={'analysis-model-' + entry.id} selected={choice?.provider === item.name && choice?.model === entry.id} disabled={busy}
                onPress={() => { setPicked({ provider: item.name, model: entry.id }); }} />)}
            </View>
          </View>)}
        {!!chosen && <View style={{ gap: space.xxs, padding: space.sm, borderRadius: radius.md, backgroundColor: c.inset }}>
          <Text style={[type.subhead, { color: c.text }]}>{chosen.id}{chosen.strength && chosen.strength !== 'unbekannt' ? ' · ' + chosen.strength : ''}</Text>
          {!!chosen.note && <Text style={[type.caption, { color: c.muted }]}>{chosen.note}</Text>}
        </View>}
      </View>

      <ErrorNotice message={error} onRetry={!prompts ? () => setRefresh(n => n + 1) : undefined} />
      {!!selected && <Text style={[type.caption, { color: c.muted }]}>{t('analysis.chosen', { title: template?.title ?? '' })}</Text>}
      <Button title={t('analysis.create')} icon="sparkle" busy={busy} disabled={!selected} onPress={generate} testID="generate-analysis" />
      <Button title={t('common.cancel')} variant="ghost" disabled={busy} onPress={() => router.back()} />
    </Screen>
  </View>;
}
