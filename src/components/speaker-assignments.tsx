import { Host, Switch } from '@expo/ui';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { rememberBlockedReason, speakerFeedback } from '@/lib/speaker-profile';
import { useApi } from '@/lib/connection';
import { errorMessage, timestamp, type SessionDetail, type SpeakerCluster, type VoiceProfile } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';
import { Icon } from './icon';
import { Button, Chip, ErrorNotice, Input } from './ui';

type OnSaved = (detail: SessionDetail) => void;

export function SpeakerAssignments({ detail, onSaved }: { detail: SessionDetail; onSaved: OnSaved }) {
  const c = usePalette();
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
    <Pressable testID="speaker-assignments" accessibilityRole="button" accessibilityLabel="Stimmen zuordnen"
      accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs,
        paddingVertical: space.sm, opacity: pressed ? 0.65 : 1 })}>
      <Icon name="person" color={c.accent} size={size.smallIcon} />
      <Text style={[type.subhead, { flex: 1, color: c.text }]}>Stimmen zuordnen</Text>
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
    </View> : expanded && Array.from(voices.values(), (cluster, index) => {
      const status = cluster.profile_id ? 'Profil verknüpft' : cluster.suggested_profile_id ? 'Vorschlag prüfen' : '';
      const feedback = saved?.id === cluster.id ? saved : undefined;
      return <Pressable key={cluster.id} testID={'speaker-edit-' + index} accessibilityRole="button"
        accessibilityLabel={['Stimme ' + (index + 1), cluster.label, cluster.role, feedback?.text || status, 'Bearbeiten'].filter(Boolean).join(', ')}
        onPress={() => { setSaved(undefined); setEditing(cluster.id); }}
        style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', gap: space.xs, alignItems: 'center',
          paddingVertical: space.sm, borderTopWidth: 0.5, borderColor: c.line, opacity: pressed ? 0.65 : 1 })}>
        <View style={{ flex: 1 }}>
          <Text style={[type.headline, { color: c.text }]}>{cluster.label}</Text>
          {!!cluster.role && <Text style={[type.subhead, { color: c.muted }]}>{cluster.role}</Text>}
          {feedback ? <Text accessibilityLiveRegion="polite" style={[type.caption, { color: feedback.warning ? c.danger : c.success }]}>{feedback.text}</Text>
            : !!status && <Text style={[type.caption, { color: cluster.profile_id ? c.muted : c.accent }]}>{status}</Text>}
        </View>
        <Icon name="chevron" size={size.smallIcon} color={c.muted} />
      </Pressable>;
    })}
  </View>;
}

function SpeakerEditor({ sessionId, cluster, onCancel, onSaved }: {
  sessionId: string; cluster: SpeakerCluster; onCancel: () => void;
  onSaved: (updated: SessionDetail, feedback: ReturnType<typeof speakerFeedback>) => void;
}) {
  const c = usePalette();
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
      setError('Für Rollen oder das Lösen eines Profils ist ein Server-Update nötig.');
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
      <Text style={[type.subhead, { color: c.text }]}>Unsicherer Vorschlag · {suggestion.name}</Text>
      <Text style={[type.caption, { color: c.muted }]}>Prüfe die Stimme. Erst beim Speichern wird das ausgewählte Profil verknüpft.</Text>
      <Button title="Vorschlag auswählen" testID="speaker-suggestion" variant="secondary" disabled={saving} onPress={() => selectProfile(suggestion)} />
    </View>}
    <Input label="Name der Person" testID="speaker-name" value={name} editable={!saving} maxLength={80}
      autoCapitalize="words" autoCorrect={false} selectTextOnFocus onChangeText={value => { setName(value); setProfile(null); setRemember(false); }} />
    {!name.trim() && <Text style={[type.subhead, { color: c.danger }]}>Gib einen Namen ein.</Text>}
    <Input label="Rolle (optional)" testID="speaker-role" value={role} editable={!saving} maxLength={80}
      placeholder="z. B. Projektleitung" onChangeText={setRole} />
    {profile && <Chip label={profile === cluster.profile_id ? 'Profil verknüpft' : 'Profil ausgewählt'} removable accessibilityLabel="Profilverknüpfung entfernen"
      disabled={saving} onPress={() => setProfile(null)} />}
    {cluster.profile_id && !profile && !shouldRemember && <Text style={[type.caption, { color: c.muted }]}>Beim Speichern wird die bisherige Profilverknüpfung für dieses Gespräch gelöst.</Text>}
    {!!profileError && <ErrorNotice message={profileError} />}
    {!showProfiles || !profiles ? <Button title={profileError ? 'Profile erneut laden' : 'Eigene Profile anzeigen'} variant="ghost" testID="speaker-profiles"
      onPress={() => { setProfileError(''); setShowProfiles(true); }} busy={loading} disabled={saving} />
      : profiles.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {profiles.map(item => <Chip key={item.id} label={item.name} selected={profile === item.id} disabled={saving}
          onPress={() => selectProfile(item)} />)}
      </View> : <Text style={[type.subhead, { color: c.muted }]}>Keine eigenen Profile vorhanden.</Text>}
    {!profile ? <View style={{ gap: space.xxs }}>
      <Host matchContents={{ vertical: true }} seedColor={c.accent}>
        <Switch label="Stimme für künftige Gespräche merken" value={shouldRemember} testID="speaker-remember"
          disabled={saving || !!blocked} onValueChange={setRemember} />
      </Host>
      <Text style={[type.caption, { color: c.muted }]}>{blocked || 'Beim Merken wird ein Stimmprofil in deinem Konto angelegt oder ein gleichnamiges Profil aktualisiert.'}</Text>
    </View> : <Text style={[type.caption, { color: c.muted }]}>Die Verknüpfung gilt nur für dieses Gespräch. Das Stimmprofil bleibt unverändert.</Text>}
    <ErrorNotice message={error} />
    <Button title={shouldRemember ? 'Speichern und Stimme merken' : 'Speichern'} icon="check" testID="speaker-save" onPress={save} busy={saving} disabled={!valid} />
    <Button title="Abbrechen" variant="ghost" testID="speaker-cancel" onPress={onCancel} disabled={saving} />
  </>;
}
