import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { type groupSources, sourceCaption, splitMarkers } from '@/lib/chat-citations';
import { sourceTime } from '@/lib/transcript-position';
import { useSettings } from '@/lib/settings';
import { timestamp, type ChatSource } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';
import { Icon } from './icon';

type Translate = (key: string, params?: Record<string, string | number>) => string;

function openSource(source: ChatSource) {
  const ms = source.kind === 'full' && !source.cited ? undefined : sourceTime(source.start_ms);
  const params = { id: source.session_id, ...(ms === undefined ? {} : { start_ms: String(ms) }) };
  router.push({ pathname: '/session/[id]', params });
}

export function renderCitationText(text: string, links: Map<string, ChatSource>, color: string, t: Translate) {
  return splitMarkers(text).map((part, index) => {
    const source = index % 2 ? links.get(part) : undefined;
    if (!source) return part;
    return <Text key={index} accessibilityRole="link" accessibilityLabel={t('sources.citation', { number: source.citation ?? '', title: source.title || t('sources.recording') })}
      onPress={() => openSource(source)} style={{ color, fontWeight: '700', textDecorationLine: 'underline' }}>{part}</Text>;
  });
}

type Resize = { onResize: () => void };

export function AnswerSources({ groups, onResize }: Resize & { groups: ReturnType<typeof groupSources> }) {
  const { t } = useSettings();
  const { referenced, context } = groups;
  if (!referenced.length && !context.length) return null;
  return <View style={{ gap: space.xs }}>
    {!!referenced.length && <SourceList title={t('sources.referenced')} sources={referenced} initial={2} onResize={onResize} />}
    {!!context.length && <SourceList title={referenced.length ? t('sources.more') : t('sources.context')}
      sources={context} initial={referenced.length ? 0 : 1} onResize={onResize} />}
  </View>;
}

function SourceList({ title, sources, initial, onResize }: Resize & { title: string; sources: ChatSource[]; initial: number }) {
  const c = usePalette();
  const { t } = useSettings();
  const [expanded, setExpanded] = useState(false);
  const canExpand = sources.length > initial;
  const heading = <Text style={[type.caption, { color: c.muted, flexShrink: 1 }]}>{title} · {sources.length}</Text>;
  return <View style={{ gap: space.xxs }}>
    {canExpand ? <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityLabel={title + ', ' + sources.length + (expanded ? t('sources.collapse') : t('sources.expand'))}
      onPress={() => { onResize(); setExpanded(!expanded); }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: size.touch, opacity: pressed ? 0.6 : 1 })}>
      {heading}
      <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={size.smallIcon} color={c.audio} />
    </Pressable> : heading}
    {(expanded ? sources : sources.slice(0, initial)).map((source, i) =>
      <SourceRow key={source.session_id + '-' + i} source={source} onResize={onResize} />)}
  </View>;
}

function SourceRow({ source, onResize }: Resize & { source: ChatSource }) {
  const c = usePalette();
  const { t, language } = useSettings();
  const [expanded, setExpanded] = useState(false);
  const whole = source.kind === 'full' && !source.cited;
  const ms = whole ? undefined : sourceTime(source.start_ms);
  const title = source.title?.trim() || t('sources.recording');
  const time = ms === undefined ? '' : timestamp(ms);
  const excerpt = !whole && source.text?.trim();
  const caption = [time, !whole && source.speaker?.trim(), sourceCaption(source, language)].filter(Boolean).join(' · ');
  return <View style={{ paddingHorizontal: space.sm, borderRadius: radius.md, backgroundColor: c.surface }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs }}>
      <Pressable accessibilityRole="link"
        accessibilityLabel={[t('sources.quote'), source.citation, title, caption].filter(Boolean).join(' ')}
        onPress={() => openSource(source)}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs,
          paddingVertical: space.xs, minHeight: size.touch, opacity: pressed ? 0.6 : 1 })}>
        {source.citation ? <Text style={[type.headline, { color: c.audio }]}>[{source.citation}]</Text>
          : <Icon name="wave" size={size.smallIcon} color={c.audio} />}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={expanded ? undefined : 2} style={[type.subhead, { color: c.text, fontWeight: '600' }]}>{title}</Text>
          {!!caption && <Text style={[type.caption, { color: c.muted }]}>{caption}</Text>}
        </View>
        <Icon name="chevron" color={c.audio} size={size.smallIcon} />
      </Pressable>
      {!!excerpt && <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={expanded ? t('sources.excerptHide', { name: source.citation || title }) : t('sources.excerptShow', { name: source.citation || title })}
        onPress={() => { onResize(); setExpanded(!expanded); }}
        style={({ pressed }) => ({ width: size.touch, minHeight: size.touch, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <Icon name={expanded ? 'chevronUp' : 'text'} color={c.audio} />
      </Pressable>}
    </View>
    {!!excerpt && expanded && <View style={{ marginBottom: space.sm, borderLeftWidth: 2, borderColor: c.audio, paddingLeft: space.sm }}>
      <Text selectable style={[type.subhead, { color: c.text }]}>{excerpt}</Text>
    </View>}
  </View>;
}
