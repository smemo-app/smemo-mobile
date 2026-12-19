import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from './icon';
import { folderTree, type FolderNode } from '@/lib/folders';
import { useSettings } from '@/lib/settings';
import type { Folder, RagSource } from '@/lib/types';
import { size, space, type, usePalette } from '@/theme';

// Kontext-Auswahl im Chat als Baum: Ordner als Überschriften, Aufnahmen als
// auswählbare Blätter. Ordner ohne Aufnahmen im Teilbaum werden ausgelassen.
export function ContextTree({ folders, sources, selected, disabled, onToggle }: {
  folders: Folder[];
  sources: RagSource[];
  selected: string[];
  disabled: boolean;
  onToggle: (sessionId: string) => void;
}) {
  const c = usePalette();
  const { t } = useSettings();
  const tree = useMemo(() => folderTree(folders), [folders]);
  const byFolder = useMemo(() => {
    const map = new Map<string, RagSource[]>();
    for (const source of sources) {
      const key = source.folder_id ?? 'root';
      map.set(key, [...(map.get(key) || []), source]);
    }
    return map;
  }, [sources]);

  function count(node: FolderNode): number {
    return (byFolder.get(node.folder.id)?.length || 0) + node.children.reduce((sum, child) => sum + count(child), 0);
  }

  function renderSource(source: RagSource, depth: number) {
    const active = selected.includes(source.id);
    return <Pressable key={source.id} accessibilityRole="button" accessibilityState={{ selected: active }} testID={'context-' + source.id}
      disabled={disabled} onPress={() => onToggle(source.id)}
      style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.sm,
        paddingStart: space.xs + depth * space.lg, opacity: disabled ? 0.5 : pressed ? 0.6 : 1 })}>
      <Icon name={active ? 'check' : 'plus'} size={size.smallIcon} color={active ? c.accent : c.muted} />
      <Text style={[type.subhead, { color: c.text, flex: 1 }]}>{source.title || source.id}{source.indexed ? '' : t('chat.notIndexed')}</Text>
    </Pressable>;
  }

  function renderNode(node: FolderNode, depth: number) {
    const total = count(node);
    if (!total) return null;
    const own = byFolder.get(node.folder.id) || [];
    return <View key={node.folder.id}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingStart: space.xs + depth * space.lg, minHeight: space.section }}>
        <Icon name="folder" size={size.smallIcon} color={c.muted} />
        <Text style={[type.caption, { color: c.muted, flex: 1 }]}>{node.folder.name}</Text>
        <Text style={[type.caption, { color: c.muted }]}>{total}</Text>
      </View>
      {own.map(source => renderSource(source, depth + 1))}
      {node.children.map(child => renderNode(child, depth + 1))}
    </View>;
  }

  const unfiled = byFolder.get('root') || [];
  if (!sources.length) return <Text style={[type.subhead, { color: c.muted, paddingVertical: space.sm }]}>{t('chat.noRecordings')}</Text>;

  return <View style={{ paddingBottom: space.sm }}>
    {tree.map(node => renderNode(node, 0))}
    {!!unfiled.length && <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingStart: space.xs, minHeight: space.section }}>
        <Icon name="library" size={size.smallIcon} color={c.muted} />
        <Text style={[type.caption, { color: c.muted, flex: 1 }]}>{t('home.folderUnfiled')}</Text>
        <Text style={[type.caption, { color: c.muted }]}>{unfiled.length}</Text>
      </View>
      {unfiled.map(source => renderSource(source, 1))}
    </View>}
  </View>;
}
