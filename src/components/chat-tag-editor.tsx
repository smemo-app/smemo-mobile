import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { Chip, IconButton } from '@/components/ui';
import { useApi } from '@/lib/connection';
import { useSettings } from '@/lib/settings';
import type { Tag } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';

export function ChatTagEditor({ tags, value, onChangeText, disabled, onSave }: {
  tags: Tag[];
  value: string;
  onChangeText: (value: string) => void;
  disabled: boolean;
  onSave: (tags: { label: string }[], added?: boolean) => void;
}) {
  const c = usePalette();
  const { t } = useSettings();
  const api = useApi();
  const [available, setAvailable] = useState<Tag[]>([]);
  useEffect(() => {
    let active = true;
    // Suggestions are optional. Manual editing also works on older servers.
    api.tags().then(data => { if (active) setAvailable(data.tags); })
      .catch(() => { if (active) setAvailable([]); });
    return () => { active = false; };
  }, [api]);

  const labels = tags.map(({ label }) => ({ label }));
  const selected = new Set(tags.map(tag => tag.label.toLowerCase()));
  const draft = value.trim();
  const needle = draft.toLowerCase();
  const suggestions = available.filter(tag => !selected.has(tag.label.toLowerCase()) && tag.label.toLowerCase().includes(needle));
  const canAdd = !disabled && !!draft && !selected.has(needle);
  function submit() {
    if (canAdd) onSave([...labels, { label: draft }], true);
  }

  return <>
    {!!tags.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
      {tags.map(tag => <Chip key={tag.id} label={tag.label} selected removable disabled={disabled}
        accessibilityLabel={t('tags.remove', { label: tag.label })}
        onPress={() => onSave(tags.filter(item => item.id !== tag.id).map(({ label }) => ({ label })))} />)}
    </View>}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <TextInput maxLength={50} value={value} editable={!disabled} onChangeText={onChangeText} onSubmitEditing={submit}
        placeholder={t('tags.new')} placeholderTextColor={c.muted} accessibilityLabel={t('tags.new')} testID="tag-input"
        style={[type.body, { color: c.text, minHeight: size.touch, paddingHorizontal: space.sm, flex: 1, backgroundColor: c.bg, borderRadius: radius.md }]} />
      <IconButton icon="plus" label={t('tags.add')} testID="tag-add" disabled={!canAdd} onPress={submit} />
    </View>
    {!!suggestions.length && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
      {suggestions.map(({ id, label }) => <Chip key={id} label={label} icon="plus" disabled={disabled}
        accessibilityLabel={t('tags.addLabel', { label })} onPress={() => onSave([...labels, { label }], true)} />)}
    </ScrollView>}
  </>;
}
