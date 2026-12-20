import { Host, Switch } from '@expo/ui';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { rememberBlockedReason, speakerFeedback } from '@/lib/speaker-profile';
import { useApi } from '@/lib/connection';
import { useSettings } from '@/lib/settings';
import { errorMessage, timestamp, type SessionDetail, type SpeakerCluster, type VoiceProfile } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';
import { Icon } from './icon';
import { Button, Chip, ErrorNotice, Input } from './ui';

type OnSaved = (detail: SessionDetail) => void;

export function SpeakerAssignments({ detail, onSaved, onOpenWizard }: { detail: SessionDetail; onSaved: OnSaved; onOpenWizard: () => void }) {
  const c = usePalette();
  const { t } = useSettings();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState<ReturnType<typeof speakerFeedback> & { id: string }>();
  // The server updates all tracks sharing a cluster key in a single PATCH.
  const voices = new Map<string, SpeakerCluster>();
  for (const cluster of detail.clusters ?? []) {
    if (!voices.has(cluster.cluster_key)) voices.set(cluster.cluster_key, cluster);
  }
  const current = Array.from(voices.values()).find(item => item.id === editing);
  const example = current && detail.segments.find(segment => segment.speaker_key === current.cluster_key);
  return <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, paddingHorizontal: space.md }}>
    <Pressable testID="speaker-assignments" accessibilityRole="button" accessibilityLabel={t('speakers.title')}
      accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs,
        paddingVertical: space.sm, opacity: pressed ? 0.65 : 1 })}>
      <Icon name="person" color={c.accent} size={size.smallIcon} />
      <Text style={[type.subhead, { flex: 1, color: c.text }]}>{t('speakers.title')}</Text>
      <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={size.smallIcon} color={c.muted} />
    </Pressable>
    {current ? <View style={{ display: expanded ? 'flex' : 'none', paddingBottom: space.md, gap: space.sm }}>
      <Text accessibilityRole="header" style={[type.headline, { color: c.text }]}>{current.label}</Text>
      {example && <Text numberOfLines={3} style={[type.subhead, { color: c.muted }]}>{timestamp(example.start_ms)} · {example.text}</Text>}
      <SpeakerEditor key={current.id} sessionId={detail.session.id} cluster={current}
        onCancel={() => setEditing(null)} onSaved={(updated, feedback) => {
          setEditing(null);
          setSaved({ id: current.id, ...feedback });
          onSaved(updated);
        }} />
    </View> : expanded && <>
      {Array.from(voices.values(), (cluster, index) => {
        const status = cluster.profile_id ? t('speakers.profileLinked') : cluster.suggested_profile_id ? t('speakers.checkSuggestion') : '';
        const feedback = saved?.id === cluster.id ? saved : undefined;
        return <Pressable key={cluster.id} testID={'speaker-edit-' + index} accessibilityRole="button"
          accessibilityLabel={[t('speakers.voice', { index: index + 1 }), cluster.label, cluster.role, feedback ? t(feedback.text) : status, t('speakers.edit')].filter(Boolean).join(', ')}
          onPress={() => { setSaved(undefined); setEditing(cluster.id); }}
          style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', gap: space.xs, alignItems: 'center',
            paddingVertical: space.sm, borderTopWidth: 0.5, borderColor: c.line, opacity: pressed ? 0.65 : 1 })}>
          <View style={{ flex: 1 }}>
            <Text style={[type.headline, { color: c.text }]}>{cluster.label}</Text>
            {!!cluster.role && <Text style={[type.subhead, { color: c.muted }]}>{cluster.role}</Text>}
            {feedback ? <Text accessibilityLiveRegion="polite" style={[type.caption, { color: feedback.warning ? c.danger : c.success }]}>{t(feedback.text)}</Text>
              : !!status && <Text style={[type.caption, { color: cluster.profile_id ? c.muted : c.accent }]}>{status}</Text>}
          </View>
          <Icon name="chevron" size={size.smallIcon} color={c.muted} />
        </Pressable>;
      })}
      <View style={{ paddingTop: space.md }}>
        <Button title={t('wizard.title')} icon="person" variant="secondary" onPress={onOpenWizard} testID="speaker-voice-wizard" />
      </View>
    </>}
  </View>;
}

function SpeakerEditor({ sessionId, cluster, onCancel, onSaved }: {
  sessionId: string; cluster: SpeakerCluster; onCancel: () => void;
  onSaved: (updated: SessionDetail, feedback: ReturnType<typeof speakerFeedback>) => void;
}) {
  const c = usePalette();
  const { t } = useSettings();
  const api = useApi();
  const [name, setName] = useState(cluster.label);
  const [role, setRole] = useState(cluster.role ?? '');
  const [profile, setProfile] = useState(cluster.profile_id ?? null);
  const [profiles, setProfiles] = useState<VoiceProfile[]>();
  const [remember, setRemember] = useState(false);
  const [showProfiles, setShowProfiles] = useState(false);
  const [profileError, setProfileError] = useState('');
  const suggestionId = !cluster.profile_id && cluster.suggested_profile_id;
  const suggestion = profiles?.find(item => item.id === suggestionId);
  const loading = !!(suggestionId || showProfiles) && !profiles && !profileError;
  const blocked = rememberBlockedReason(cluster, name);
  const shouldRemember = remember && !blocked && !profile;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const valid = !!name.trim() && name.length <= 80 && role.length <= 80;

  useEffect(() => {
    if (!loading) return;
    let active = true;
    api.profiles().then(result => {
      if (active) setProfiles(result.profiles);
    }).catch(e => {
      if (active) setProfileError(errorMessage(e));
    });
    return () => { active = false; };
  }, [api, loading]);

  function selectProfile(item: VoiceProfile) {
    setRemember(false);
    setProfile(item.id);
    setName(item.name);
  }

  async function save() {
    if (!valid || saving) return;
    // Older servers silently ignore role changes and cannot unlink a profile.
    if (cluster.role === undefined && (role.trim() || (cluster.profile_id && !profile))) {
      setError(t('speakers.roleNeedsServer'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const updated = await api.updateSpeaker(sessionId, cluster.id, {
        label: name.trim(), role: role.trim(), remember: shouldRemember,
        ...(profile !== (cluster.profile_id ?? null) && { profile_id: profile }),
      });
      const returned = updated.clusters?.find(item => item.id === cluster.id);
      onSaved(updated, speakerFeedback(shouldRemember, profile, returned));
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  return <>
    {suggestion && !profile && <View style={{ backgroundColor: c.tint, padding: space.sm, borderRadius: radius.md, gap: space.xxs }}>
      <Text style={[type.subhead, { color: c.text }]}>{t('speakers.suggestion', { name: suggestion.name })}</Text>
      <Text style={[type.caption, { color: c.muted }]}>{t('speakers.suggestionHint')}</Text>
      <Button title={t('speakers.suggestionSelect')} testID="speaker-suggestion" variant="secondary" disabled={saving} onPress={() => selectProfile(suggestion)} />
    </View>}
    <Input label={t('speakers.name')} testID="speaker-name" value={name} editable={!saving} maxLength={80}
      autoCapitalize="words" autoCorrect={false} selectTextOnFocus onChangeText={value => { setName(value); setProfile(null); setRemember(false); }} />
    {!name.trim() && <Text style={[type.subhead, { color: c.danger }]}>{t('speakers.nameRequired')}</Text>}
    <Input label={t('speakers.role')} testID="speaker-role" value={role} editable={!saving} maxLength={80}
      placeholder={t('speakers.rolePlaceholder')} onChangeText={setRole} />
    {profile && <Chip label={profile === cluster.profile_id ? t('speakers.profileLinkedChip') : t('speakers.profileSelected')} removable accessibilityLabel={t('speakers.unlink')}
      disabled={saving} onPress={() => setProfile(null)} />}
    {cluster.profile_id && !profile && !shouldRemember && <Text style={[type.caption, { color: c.muted }]}>{t('speakers.unlinkNote')}</Text>}
    {!!profileError && <ErrorNotice message={profileError} />}
    {!showProfiles || !profiles ? <Button title={profileError ? t('speakers.reloadProfiles') : t('speakers.loadProfiles')} variant="ghost" testID="speaker-profiles"
      onPress={() => { setProfileError(''); setShowProfiles(true); }} busy={loading} disabled={saving} />
      : profiles.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {profiles.map(item => <Chip key={item.id} label={item.name} selected={profile === item.id} disabled={saving}
          onPress={() => selectProfile(item)} />)}
      </View> : <Text style={[type.subhead, { color: c.muted }]}>{t('speakers.noProfiles')}</Text>}
    {!profile ? <View style={{ gap: space.xxs }}>
      <Host matchContents={{ vertical: true }} seedColor={c.accent}>
        <Switch label={t('speakers.remember')} value={shouldRemember} testID="speaker-remember"
          disabled={saving || !!blocked} onValueChange={setRemember} />
      </Host>
      <Text style={[type.caption, { color: c.muted }]}>{blocked ? t(blocked) : t('speakers.rememberHint')}</Text>
    </View> : <Text style={[type.caption, { color: c.muted }]}>{t('speakers.linkNote')}</Text>}
    <ErrorNotice message={error} />
    <Button title={shouldRemember ? t('speakers.saveAndRemember') : t('speakers.save')} icon="check" testID="speaker-save" onPress={save} busy={saving} disabled={!valid} />
    <Button title={t('common.cancel')} variant="ghost" testID="speaker-cancel" onPress={onCancel} disabled={saving} />
  </>;
}
