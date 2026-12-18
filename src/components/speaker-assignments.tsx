import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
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
  const [saved, setSaved] = useState('');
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
        onCancel={() => setEditing(null)} onSaved={updated => {
          setEditing(null);
          setSaved(current.id);
          onSaved(updated);
        }} />
    </View> : expanded && Array.from(voices.values(), (cluster, index) =>
      <Pressable key={cluster.id} testID={'speaker-edit-' + index} accessibilityRole="button"
        accessibilityLabel={['Stimme ' + (index + 1), cluster.label, cluster.role, 'Bearbeiten'].filter(Boolean).join(', ')}
        onPress={() => { setSaved(''); setEditing(cluster.id); }}
        style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', gap: space.xs, alignItems: 'center',
          paddingVertical: space.sm, borderTopWidth: 0.5, borderColor: c.line, opacity: pressed ? 0.65 : 1 })}>
        <View style={{ flex: 1 }}>
          <Text style={[type.headline, { color: c.text }]}>{cluster.label}</Text>
          {!!cluster.role && <Text style={[type.subhead, { color: c.muted }]}>{cluster.role}</Text>}
          {saved === cluster.id && <Text accessibilityLiveRegion="polite" style={[type.caption, { color: c.success }]}>Gespeichert</Text>}
        </View>
        <Icon name="chevron" size={size.smallIcon} color={c.muted} />
      </Pressable>)}
  </View>;
}

function SpeakerEditor({ sessionId, cluster, onCancel, onSaved }: {
  sessionId: string; cluster: SpeakerCluster; onCancel: () => void; onSaved: OnSaved;
}) {
  const c = usePalette();
  const api = useApi();
  const [name, setName] = useState(cluster.label);
  const [role, setRole] = useState(cluster.role ?? '');
  const [profile, setProfile] = useState(cluster.profile_id ?? null);
  const [profiles, setProfiles] = useState<VoiceProfile[]>();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const valid = !!name.trim() && name.length <= 80 && role.length <= 80;

  async function loadProfiles() {
    setLoading(true);
    setError('');
    try { setProfiles((await api.profiles()).profiles); }
    catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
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
        label: name.trim(), role: role.trim(),
        ...(profile !== (cluster.profile_id ?? null) && { profile_id: profile }),
      });
      onSaved(updated);
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  return <>
    <Input label="Name der Person" testID="speaker-name" value={name} editable={!saving} maxLength={80}
      autoCapitalize="words" autoCorrect={false} selectTextOnFocus onChangeText={value => { setName(value); setProfile(null); }} />
    {!name.trim() && <Text style={[type.subhead, { color: c.danger }]}>Gib einen Namen ein.</Text>}
    <Input label="Rolle (optional)" testID="speaker-role" value={role} editable={!saving} maxLength={80}
      placeholder="z. B. Projektleitung" onChangeText={setRole} />
    {profile && <Chip label="Profil verknüpft" removable accessibilityLabel="Profilverknüpfung entfernen"
      disabled={saving} onPress={() => setProfile(null)} />}
    {cluster.profile_id && !profile && <Text style={[type.caption, { color: c.muted }]}>Beim Speichern wird die bisherige Profilverknüpfung für dieses Gespräch gelöst.</Text>}
    {!profiles ? <Button title="Eigene Profile anzeigen" variant="ghost" testID="speaker-profiles"
      onPress={loadProfiles} busy={loading} disabled={saving} />
      : profiles.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {profiles.map(item => <Chip key={item.id} label={item.name} selected={profile === item.id} disabled={saving}
          onPress={() => { setProfile(item.id); setName(item.name); }} />)}
      </View> : <Text style={[type.subhead, { color: c.muted }]}>Keine eigenen Profile vorhanden.</Text>}
    <Text style={[type.caption, { color: c.muted }]}>Die Zuordnung gilt für dieses Gespräch. Es wird kein neues Stimmprofil gespeichert.</Text>
    <ErrorNotice message={error} />
    <Button title="Speichern" icon="check" testID="speaker-save" onPress={save} busy={saving} disabled={!valid || loading} />
    <Button title="Abbrechen" variant="ghost" testID="speaker-cancel" onPress={onCancel} disabled={saving} />
  </>;
}
