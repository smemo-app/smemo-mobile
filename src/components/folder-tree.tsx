import { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Icon } from './icon';
import { Button, ErrorNotice, IconButton, Input } from './ui';
import { descendantIds, folderPaths, folderTree, sessionCounts, subtreeCount, type FolderNode } from '@/lib/folders';
import { useSettings } from '@/lib/settings';
import { errorMessage, type Folder } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';

type Props = {
  folders: Folder[];
  sessions: { folder_id?: string | null }[];
  selected: string;
  onSelect: (folderId: string) => void;
  onCreate: (name: string, parentId: string | null) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onMove: (id: string, parentId: string | null) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  testIDPrefix?: string;
};

// Zeigt die Ordner als Baum. Aufnahmen lassen sich über die Gesprächsliste
// verschieben; Ordner selbst lassen sich hier anlegen, umbenennen, verschieben
// und – nur wenn sie leer sind – löschen.
export function FolderTree({ folders, sessions, selected, onSelect, onCreate, onRename, onMove, onDelete, testIDPrefix = 'tree' }: Props) {
  const c = usePalette();
  const { t } = useSettings();
  const tree = useMemo(() => folderTree(folders), [folders]);
  const paths = useMemo(() => folderPaths(folders), [folders]);
  const counts = useMemo(() => sessionCounts(sessions), [sessions]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'create' | 'rename' | 'move' | null>(null);
  const [target, setTarget] = useState<Folder | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unfiledCount = counts.get('root') || 0;

  function open(mode: 'create' | 'rename' | 'move', folder: Folder | null) {
    setTarget(folder); setDraft(folder?.name ?? ''); setError(''); setMode(mode);
  }
  function close() { setMode(null); setTarget(null); setDraft(''); setError(''); }

  async function run(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); close(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  function confirmDelete(folder: Folder) {
    const ids = descendantIds(folders, folder.id);
    const count = [...ids].reduce((sum, id) => sum + (counts.get(id) || 0), 0);
    const path = paths.get(folder.id) || folder.name;
    if (count > 0) {
      Alert.alert(t('folders.notEmptyTitle'), t('folders.notEmpty', { path }));
      return;
    }
    Alert.alert(t('folders.confirmDeleteTitle'), t('folders.confirmDelete', { path }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => { void run(() => onDelete(folder.id)); } },
    ]);
  }

  // Render-Hilfe (kein eigenes Component) für eine Ordnerzeile inkl. Unterordner.
  function renderRow(node: FolderNode, depth: number) {
    const folder = node.folder;
    const hasChildren = node.children.length > 0;
    const isCollapsed = collapsed.has(folder.id);
    const active = selected === folder.id;
    const total = subtreeCount(node, counts);
    return <View key={folder.id}>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: active ? c.tint : 'transparent' }}>
        <Pressable testID={`${testIDPrefix}-${folder.id}`} accessibilityRole="button" accessibilityState={{ selected: active }}
          accessibilityLabel={paths.get(folder.id) || folder.name} onPress={() => onSelect(folder.id)}
          style={({ pressed }) => ({ flex: 1, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs,
            paddingStart: space.xs + depth * space.lg, paddingEnd: space.xxs, opacity: pressed ? 0.6 : 1 })}>
          {hasChildren
            ? <Pressable accessibilityRole="button" testID={`${testIDPrefix}-toggle-${folder.id}`}
              accessibilityLabel={isCollapsed ? t('folders.expand', { name: folder.name }) : t('folders.collapse', { name: folder.name })}
              onPress={() => setCollapsed(current => { const next = new Set(current); if (next.has(folder.id)) next.delete(folder.id); else next.add(folder.id); return next; })}
              style={{ width: size.smallIcon + space.xs, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={isCollapsed ? 'chevron' : 'chevronDown'} size={size.smallIcon} color={c.muted} />
            </Pressable>
            : <View style={{ width: size.smallIcon + space.xs }} />}
          <Icon name="folder" size={size.smallIcon} color={active ? c.accent : c.muted} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[type.body, { color: c.text, fontWeight: active ? '700' : '400' }]}>{folder.name}</Text>
            {total > 0 && <Text style={[type.caption, { color: c.muted }]}>{t('folders.recordings', { count: total })}</Text>}
          </View>
          {active && <Icon name="check" size={size.smallIcon} color={c.accent} />}
        </Pressable>
        <IconButton label={t('folders.addSubfolder', { name: folder.name })} icon="addFolder" disabled={busy} testID={`${testIDPrefix}-add-${folder.id}`} onPress={() => open('create', folder)} />
        <IconButton label={t('folders.rename', { name: folder.name })} icon="edit" disabled={busy} testID={`${testIDPrefix}-rename-${folder.id}`} onPress={() => open('rename', folder)} />
        <IconButton label={t('folders.moveFolder', { name: folder.name })} icon="folder" disabled={busy} testID={`${testIDPrefix}-move-${folder.id}`} onPress={() => open('move', folder)} />
        <IconButton label={t('folders.delete', { name: folder.name })} icon="trash" disabled={busy} testID={`${testIDPrefix}-delete-${folder.id}`} onPress={() => confirmDelete(folder)} />
      </View>
      {hasChildren && !isCollapsed && node.children.map(child => renderRow(child, depth + 1))}
    </View>;
  }

  // Ziele beim Verschieben: oberste Ebene und alle Ordner außer dem eigenen Teilbaum.
  const excluded = target && mode === 'move' ? descendantIds(folders, target.id) : new Set<string>();
  const moveTargets = folders.filter(folder => !excluded.has(folder.id));

  return <View style={{ gap: space.xxs }}>
    <Pressable testID={`${testIDPrefix}-unfiled`} accessibilityRole="button" accessibilityState={{ selected: selected === 'root' }} onPress={() => onSelect('root')}
      style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.xs,
        borderRadius: radius.md, backgroundColor: selected === 'root' ? c.tint : pressed ? c.inset : 'transparent' })}>
      <View style={{ width: size.smallIcon + space.xs }} />
      <Icon name="library" size={size.smallIcon} color={selected === 'root' ? c.accent : c.muted} />
      <Text style={[type.body, { color: c.text, flex: 1, fontWeight: selected === 'root' ? '700' : '400' }]}>{t('home.folderUnfiled')}</Text>
      {unfiledCount > 0 && <Text style={[type.caption, { color: c.muted }]}>{t('folders.recordings', { count: unfiledCount })}</Text>}
      {selected === 'root' && <Icon name="check" size={size.smallIcon} color={c.accent} />}
    </Pressable>
    {tree.map(node => renderRow(node, 0))}
    {!folders.length && <Text style={[type.caption, { color: c.muted, paddingHorizontal: space.md, paddingVertical: space.xs }]}>{t('folders.none')}</Text>}
    <Pressable testID={`${testIDPrefix}-new`} accessibilityRole="button" disabled={busy} onPress={() => open('create', null)}
      style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.xs, opacity: busy ? 0.5 : pressed ? 0.6 : 1 })}>
      <Icon name="addFolder" size={size.smallIcon} color={c.accent} />
      <Text style={[type.headline, { color: c.accent }]}>{t('folders.new')}</Text>
    </Pressable>

    <Modal visible={mode === 'create' || mode === 'rename'} transparent animationType="slide" onRequestClose={close}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => { /* Taps im Sheet bleiben im Sheet. */ }} style={{ backgroundColor: c.surface, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, padding: space.lg, gap: space.sm }}>
          <Text style={[type.heading, { color: c.text }]}>{mode === 'rename' ? t('common.rename') : t('folders.new')}</Text>
          {mode === 'create' && target && <Text style={[type.caption, { color: c.muted }]}>{t('folders.location')}: {paths.get(target.id)}</Text>}
          <Input label={t('folders.name')} value={draft} onChangeText={setDraft} maxLength={120} autoFocus returnKeyType="done"
            placeholder={t('folders.namePlaceholder')} editable={!busy} testID={`${testIDPrefix}-name`}
            onSubmitEditing={() => { if (draft.trim() && !busy) void run(() => mode === 'rename' && target ? onRename(target.id, draft.trim()) : onCreate(draft.trim(), target?.id ?? null)); }} />
          <ErrorNotice message={error} />
          <Button title={mode === 'rename' ? t('common.save') : t('folders.create')} icon="check" busy={busy} disabled={!draft.trim()}
            testID={`${testIDPrefix}-submit`} onPress={() => { void run(() => mode === 'rename' && target ? onRename(target.id, draft.trim()) : onCreate(draft.trim(), target?.id ?? null)); }} />
          <Button title={t('common.cancel')} variant="ghost" disabled={busy} onPress={close} />
        </Pressable>
      </Pressable>
    </Modal>

    <Modal visible={mode === 'move'} transparent animationType="slide" onRequestClose={close}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => { /* Taps im Sheet bleiben im Sheet. */ }} style={{ backgroundColor: c.surface, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, padding: space.lg, gap: space.sm, maxHeight: '80%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text style={[type.heading, { color: c.text, flex: 1 }]}>{t('folders.moveFolderTitle')}</Text>
            <IconButton label={t('common.close')} icon="close" onPress={close} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 360 }}>
            <Pressable accessibilityRole="radio" accessibilityState={{ selected: !target?.parent_id }} disabled={busy}
              onPress={() => { if (target) void run(() => onMove(target.id, null)); }}
              style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, borderRadius: radius.md, backgroundColor: pressed ? c.inset : 'transparent' })}>
              <Icon name="folder" size={size.smallIcon} color={c.muted} />
              <Text style={[type.body, { color: c.text, flex: 1 }]}>{t('folders.topLevel')}</Text>
              {!target?.parent_id && <Icon name="check" size={size.smallIcon} color={c.accent} />}
            </Pressable>
            {moveTargets.map(folder => <Pressable key={folder.id} accessibilityRole="radio" accessibilityState={{ selected: target?.parent_id === folder.id }}
              disabled={busy} onPress={() => { if (target) void run(() => onMove(target.id, folder.id)); }}
              style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, borderRadius: radius.md, backgroundColor: pressed ? c.inset : 'transparent' })}>
              <Icon name="folder" size={size.smallIcon} color={c.muted} />
              <Text numberOfLines={1} style={[type.body, { color: c.text, flex: 1 }]}>{paths.get(folder.id)}</Text>
              {target?.parent_id === folder.id && <Icon name="check" size={size.smallIcon} color={c.accent} />}
            </Pressable>)}
          </ScrollView>
          <ErrorNotice message={error} />
        </Pressable>
      </Pressable>
    </Modal>
  </View>;
}
