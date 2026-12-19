import { useEffect, useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, Text, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { Host, Picker } from '@expo/ui';
import { FolderPicker } from '@/components/folder-picker';
import { Icon, type IconName } from '@/components/icon';
import { Button, contentStyle, ErrorNotice, Input, Loading, Screen, Segmented } from '@/components/ui';
import { useApi, useConnection } from '@/lib/connection';
import { periodOptions, useLibrary, type Period } from '@/lib/library';
import { useSettings } from '@/lib/settings';
import { folderPaths } from '@/lib/folders';
import { errorMessage, type Folder } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';

type Destination = { id: string; path: string; icon: IconName };

export default function FoldersScreen() {
  const c = usePalette();
  const api = useApi();
  const navigation = useNavigation();
  const { t } = useSettings();
  const { configured } = useConnection();
  const { scope, setScope, selection, setSelection, setNotice } = useLibrary();
  const moving = !!selection?.length;
  const [folder, setFolder] = useState(moving ? '' : scope.folder);
  const [period, setPeriod] = useState<Period>(scope.period);
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [managing, setManaging] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const paths = useMemo(() => folderPaths(folders ?? []), [folders]);
  const destinations = useMemo(() => {
    const result: Destination[] = [{ id: 'root', path: t('home.folderUnfiled'), icon: 'library' }];
    if (!moving) result.unshift({ id: '', path: t('home.folderAll'), icon: 'wave' });
    for (const [id, path] of paths) result.push({ id, path, icon: 'folder' });
    return result;
  }, [paths, moving, t]);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    api.folders().then(data => {
      if (active) setFolders(data.folders);
    }).catch(e => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [api, configured, refresh]);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(home)');
  }

  async function create() {
    if (!name.trim() || busy) return;
    Keyboard.dismiss();
    setBusy(true); setError('');
    try {
      const data = await api.createFolder({ name: name.trim(), parent_id: parentId || null });
      setFolders(current => [...(current || []), data.folder]);
      setFolder(data.folder.id);
      setCreating(false); setName('');
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  async function apply() {
    if (busy) return;
    if (!moving) {
      setScope({ folder, period });
      close();
      return;
    }
    if (!folder || !selection) return;
    setBusy(true); setError('');
    try {
      const { moved } = await api.moveSessions(selection, folder === 'root' ? null : folder);
      const count = moved === 1 ? t('home.moveOne') : t('home.moveMany', { count: moved });
      setNotice(folder === 'root' ? t('folders.removedFromFolder', { count }) : t('folders.movedTo', { count, path: paths.get(folder) ?? '' }));
      setSelection(null);
      if (navigation.isFocused()) close();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  if (!configured) return <Screen><Button title={t('folders.toSignIn')} onPress={() => router.replace('/settings/server')} /></Screen>;

  if (creating) return <Screen>
    <Input label={t('folders.name')} value={name} onChangeText={setName} testID="folder-name" editable={!busy}
      maxLength={120} placeholder={t('folders.namePlaceholder')} returnKeyType="done" autoFocus onSubmitEditing={create} />
    {!!paths.size && <View style={{ gap: space.xxs }}>
      <Text style={[type.subhead, { color: c.muted }]}>{t('folders.location')}</Text>
      <Host matchContents seedColor={c.accent}>
        <Picker selectedValue={parentId} onValueChange={setParentId} enabled={!busy} accessibilityLabel={t('folders.parent')}>
          <Picker.Item label={t('folders.topLevel')} value="" />
          {Array.from(paths, ([id, path]) => <Picker.Item key={id} value={id} label={path} />)}
        </Picker>
      </Host>
    </View>}
    <ErrorNotice message={error} />
    <Button title={t('folders.create')} icon="addFolder" testID="submit-folder" onPress={create} disabled={!name.trim()} busy={busy} />
    <Button title={t('common.cancel')} variant="ghost" disabled={busy} onPress={() => { setCreating(false); setError(''); setName(''); }} />
  </Screen>;

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <FlatList contentInsetAdjustmentBehavior="automatic" data={folders ? destinations : []}
      keyExtractor={item => 'folder-' + item.id} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[contentStyle, { gap: 0, paddingTop: space.xs }]}
      ListHeaderComponent={<View style={{ gap: space.sm }}>
        {moving
          ? <Text style={[type.body, { color: c.muted }]}>{selection.length === 1 ? t('folders.moveQuestionOne') : t('folders.moveQuestionMany', { count: selection.length })}</Text>
          : <Segmented options={periodOptions(t)} value={period} onChange={setPeriod} testID="period" />}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Text accessibilityRole="header" style={[type.heading, { color: c.text }]}>{t('folders.title')}</Text>
          {folders && <Pressable testID="new-folder" accessibilityRole="button" disabled={busy}
            onPress={() => { setParentId(paths.has(folder) ? folder : ''); setCreating(true); setError(''); }}
            style={({ pressed }) => ({ minHeight: size.touch, gap: space.xs, flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Icon name="addFolder" color={c.accent} /><Text style={[type.headline, { color: c.accent }]}>{t('folders.new')}</Text>
          </Pressable>}
        </View>
      </View>}
      ListEmptyComponent={!error ? <Loading label={t('common.loading')} /> : undefined}
      renderItem={({ item }) => <Pressable testID={'folder-' + (item.id || 'all')} disabled={busy}
        accessibilityRole="radio" accessibilityLabel={item.path} accessibilityState={{ checked: folder === item.id }}
        onPress={() => { setFolder(item.id); setError(''); }}
        style={({ pressed }) => ({ minHeight: size.button, padding: space.sm, gap: space.sm, flexDirection: 'row',
          alignItems: 'center', borderRadius: radius.lg, borderCurve: 'continuous',
          backgroundColor: pressed ? c.inset : folder === item.id ? c.tint : 'transparent' })}>
        <Icon name={item.icon} color={folder === item.id ? c.accent : c.muted} />
        <Text style={[type.body, { flex: 1, color: c.text }]}>{item.path}</Text>
        {folder === item.id && <Icon name="check" color={c.accent} />}
      </Pressable>} />
    <View style={[contentStyle, { paddingVertical: space.sm, gap: space.xs }]}>
      {!moving && !!folders?.length && <Button title={t('folders.manage')} icon="edit" variant="ghost"
        testID="manage-folders" onPress={() => setManaging(true)} disabled={busy} />}
      <ErrorNotice message={error} onRetry={!folders ? () => { setError(''); setRefresh(n => n + 1); } : undefined} />
      <Button testID="apply-folder" title={moving ? t('folders.moveHere') : t('folders.applyFilter')}
        onPress={apply} busy={busy} disabled={moving && !folder || !!folder && folder !== 'root' && !paths.has(folder)} />
    </View>
    {managing && folders && <FolderPicker visible title={t('folders.manage')} folders={folders}
      allowAll selected={folder === 'root' ? null : folder || undefined}
      onSelectAll={() => setFolder('')} onSelect={id => setFolder(id ?? 'root')}
      onClose={() => setManaging(false)}
      onCreate={async name => { await api.createFolder({ name }); setRefresh(n => n + 1); }}
      onRename={async (id, name) => { await api.updateFolder(id, { name }); setRefresh(n => n + 1); }}
      onDelete={async id => {
        await api.deleteFolder(id);
        if (folder === id) setFolder('');
        setRefresh(n => n + 1);
      }} />}
  </View>;
}
