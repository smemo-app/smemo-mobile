import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Icon, type IconName } from './icon';
import { IconButton } from './ui';
import { folderPaths } from '@/lib/folders';
import { useSettings } from '@/lib/settings';
import { errorMessage, type Folder } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';

// Mobile-taugliche Ordner-Auswahl als Modal („Action Sheet“):
// * auswählen (inkl. „Ohne Ordner“ und optional „Alle“)
// * neuen Ordner anlegen
// * vorhandene Ordner umbenennen/löschen (optional über die Callbacks)
export function FolderPicker({ visible, folders, selected, allowAll, title, onClose, onSelect, onSelectAll, onCreate, onRename, onDelete }: {
  visible: boolean;
  folders: Folder[];
  selected?: string | null;
  allowAll?: boolean;
  title?: string;
  onClose: () => void;
  onSelect: (folderId: string | null) => void;
  onSelectAll?: () => void;
  onCreate: (name: string) => Promise<void> | void;
  onRename?: (id: string, name: string) => Promise<void> | void;
  onDelete?: (id: string) => Promise<void> | void;
}) {
  const c = usePalette();
  const { t } = useSettings();
  const paths = useMemo(() => folderPaths(folders), [folders]);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editingName, setEditingName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Beim Schließen die flüchtigen Eingaben zurücksetzen (kein Effekt nötig).
  function close() {
    setNewName(''); setEditingId(''); setEditingName(''); setError('');
    onClose();
  }

  async function run(action: () => Promise<void> | void) {
    setBusy(true); setError('');
    try { await action(); } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  function confirmDelete(folder: Folder) {
    if (!onDelete || busy) return;
    Alert.alert(t('folders.confirmDeleteTitle'), t('folders.confirmDelete', { path: paths.get(folder.id) ?? folder.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => { void run(() => onDelete(folder.id)); } },
    ]);
  }

  // Reine Render-Hilfe (kein eigenes Component): eine Ordner-Zeile.
  function renderRow(active: boolean, icon: IconName, label: string, onPress: () => void, trailing?: ReactNode) {
    return <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, backgroundColor: active ? c.tint : 'transparent' }}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} disabled={busy}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.touch, paddingHorizontal: space.md, opacity: pressed ? 0.6 : 1 })}>
        <Icon name={icon} size={size.smallIcon} color={active ? c.accent : c.muted} />
        <Text numberOfLines={1} style={[type.body, { color: c.text, flex: 1 }]}>{label}</Text>
        {active && <Icon name="check" size={size.smallIcon} color={c.accent} />}
      </Pressable>
      {trailing}
    </View>;
  }

  return <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
      <Pressable onPress={() => { /* Klicks im Sheet nicht schließen. */ }} style={{ backgroundColor: c.surface, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, padding: space.lg, gap: space.sm, maxHeight: '80%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text style={[type.heading, { color: c.text, flex: 1 }]}>{title ?? t('folders.choose')}</Text>
          <IconButton label={t('common.close')} icon="close" onPress={close} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 320 }}>
          {allowAll && renderRow(selected === undefined, 'wave', t('home.folderAll'), () => { onSelectAll?.(); close(); })}
          {renderRow(selected === null, 'folder', t('home.folderUnfiled'), () => { onSelect(null); close(); })}
          {folders.map(folder => editingId === folder.id
            ? <View key={folder.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, minHeight: size.touch }}>
              <Icon name="folder" size={size.smallIcon} color={c.muted} />
              <TextInput maxLength={120} value={editingName} onChangeText={setEditingName} autoFocus accessibilityLabel={t('folders.renameLabel')} placeholderTextColor={c.muted}
                style={[type.body, { color: c.text, flex: 1, minHeight: 40, borderBottomWidth: 1, borderColor: c.line }]} />
              <IconButton label={t('common.save')} icon="check" disabled={busy || !editingName.trim()} onPress={() => { void run(async () => { await onRename?.(folder.id, editingName.trim()); setEditingId(''); }); }} />
              <IconButton label={t('common.cancel')} icon="close" disabled={busy} onPress={() => setEditingId('')} />
            </View>
            : <View key={folder.id}>{renderRow(selected === folder.id, 'folder', paths.get(folder.id) || folder.name, () => { onSelect(folder.id); close(); },
              <>
                {onRename && <IconButton label={t('folders.rename', { name: folder.name })} icon="edit" disabled={busy} testID={'folder-rename-' + folder.id} onPress={() => { setEditingId(folder.id); setEditingName(folder.name); }} />}
                {onDelete && <IconButton label={t('folders.delete', { name: folder.name })} icon="trash" disabled={busy} testID={'folder-delete-' + folder.id} onPress={() => confirmDelete(folder)} />}
              </>)}</View>)}
          {!folders.length && <Text style={[type.caption, { color: c.muted, paddingHorizontal: space.md, paddingVertical: space.sm }]}>{t('folders.none')}</Text>}
        </ScrollView>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: 0.5, borderColor: c.line, paddingTop: space.sm }}>
          <TextInput maxLength={120} value={newName} onChangeText={setNewName} accessibilityLabel={t('folders.new')} testID="folder-new" placeholder={t('folders.newPlaceholder')} placeholderTextColor={c.muted}
            style={[type.body, { color: c.text, flex: 1, minHeight: size.button, paddingHorizontal: space.md, backgroundColor: c.bg, borderRadius: radius.md, borderWidth: 1, borderColor: c.line }]} />
          <IconButton label={t('folders.createShort')} icon="plus" disabled={busy || !newName.trim()} testID="folder-create"
            onPress={() => { void run(async () => { await onCreate(newName.trim()); setNewName(''); }); }} />
        </View>
        {!!error && <Text style={[type.caption, { color: c.danger }]}>{error}</Text>}
      </Pressable>
    </Pressable>
  </Modal>;
}
