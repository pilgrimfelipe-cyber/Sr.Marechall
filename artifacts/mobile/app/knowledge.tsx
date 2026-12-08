import React, { useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Modal,
  TextInput, StyleSheet, Alert, Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useColors } from '@/hooks/useColors';
import { useApp, KnowledgeItem, generateId } from '@/context/AppContext';
import { formatDateBR } from '@/utils/locale';

const TYPE_OPTS = [
  { key: 'nota' as const, label: 'Nota', icon: 'document-text' },
  { key: 'link' as const, label: 'Link', icon: 'link' },
  { key: 'arquivo' as const, label: 'Arquivo', icon: 'attach' },
];

export default function KnowledgeScreen() {
  const colors = useColors();
  const { knowledgeBase, addKnowledgeItem, deleteKnowledgeItem } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [viewItem, setViewItem] = useState<KnowledgeItem | null>(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');
  const [type, setType] = useState<'nota' | 'link' | 'arquivo'>('nota');
  const [tags, setTags] = useState('');
  const [fileUri, setFileUri] = useState('');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [isPicking, setIsPicking] = useState(false);

  const pickFile = async () => {
    setIsPicking(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (!result.canceled && result.assets[0]) {
        setFileUri(result.assets[0].uri);
        setFileName(result.assets[0].name);
        setMimeType(result.assets[0].mimeType ?? '');
        setTitle(current => current || result.assets[0].name.replace(/\.[^.]+$/, ''));
        setType('arquivo');
      }
    } catch {
      Alert.alert('Não foi possível abrir o arquivo', 'Tente selecionar o anexo novamente.');
    } finally {
      setIsPicking(false);
    }
  };

  const handleAdd = async () => {
    if (!title.trim()) return;
    if (type === 'arquivo' && !fileUri) {
      Alert.alert('Selecione um arquivo', 'Escolha um arquivo para adicionar à base de conhecimento.');
      return;
    }
    let storedUri = fileUri || undefined;
    if (fileUri && FileSystem.documentDirectory) {
      const directory = `${FileSystem.documentDirectory}srmarechal-conhecimento/`;
      await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
      const safeName = `${generateId()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      storedUri = `${directory}${safeName}`;
      await FileSystem.copyAsync({ from: fileUri, to: storedUri });
    }
    addKnowledgeItem({
      title: title.trim(),
      content: content.trim(),
      type,
      url: url.trim() || undefined,
      fileUri: storedUri,
      fileName: fileName || undefined,
      mimeType: mimeType || undefined,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTitle(''); setContent(''); setUrl(''); setType('nota'); setTags(''); setFileUri(''); setFileName(''); setMimeType('');
    setShowAdd(false);
  };

  const handleDelete = (item: KnowledgeItem) => {
    Alert.alert('Excluir', `Remover "${item.title}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => { deleteKnowledgeItem(item.id); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Base de Conhecimento', headerBackTitle: 'Voltar', headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.foreground }, headerTintColor: colors.primary }} />
      <View style={[s.root, { backgroundColor: colors.background }]}>
        <FlatList
          data={knowledgeBase.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))}
          keyExtractor={k => k.id}
          contentContainerStyle={[s.list, knowledgeBase.length === 0 && s.listCenter]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={s.empty}>
              <Ionicons name="library-outline" size={52} color={colors.mutedForeground} />
              <Text style={[s.emptyTitle, { color: colors.foreground }]}>Base de Conhecimento</Text>
              <Text style={[s.emptyText, { color: colors.mutedForeground }]}>Salve notas, artigos, links e conteúdos importantes aqui. A IA usará este conteúdo nas respostas.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => setViewItem(item)}
              activeOpacity={0.8}
            >
              <View style={s.cardHeader}>
                <View style={[s.iconBox, { backgroundColor: item.type === 'link' ? colors.accent + '20' : colors.primary + '20' }]}>
                  <Ionicons name={item.type === 'link' ? 'link' : item.type === 'arquivo' ? 'attach' : 'document-text'} size={18} color={item.type === 'link' ? colors.accent : colors.primary} />
                </View>
                <View style={s.cardInfo}>
                  <Text style={[s.cardTitle, { color: colors.foreground }]} numberOfLines={1}>{item.title}</Text>
                  <Text style={[s.cardDate, { color: colors.mutedForeground }]}>
                    {formatDateBR(item.createdAt)}
                  </Text>
                </View>
                <TouchableOpacity hitSlop={8} onPress={() => handleDelete(item)}>
                  <Ionicons name="trash-outline" size={17} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>
              {item.content ? <Text style={[s.cardContent, { color: colors.mutedForeground }]} numberOfLines={2}>{item.content}</Text> : null}
              {item.tags.length > 0 && (
                <View style={s.tagsRow}>
                  {item.tags.slice(0, 4).map(tag => (
                    <View key={tag} style={[s.tag, { backgroundColor: colors.muted }]}>
                      <Text style={[s.tagText, { color: colors.mutedForeground }]}>{tag}</Text>
                    </View>
                  ))}
                </View>
              )}
            </TouchableOpacity>
          )}
        />

        {/* FAB */}
        <TouchableOpacity style={[s.fab, { backgroundColor: colors.primary }]} onPress={() => setShowAdd(true)} activeOpacity={0.85}>
          <Ionicons name="add" size={28} color={colors.primaryForeground} />
        </TouchableOpacity>

        {/* Modal adicionar */}
        <Modal visible={showAdd} transparent animationType="slide" onRequestClose={() => setShowAdd(false)}>
          <View style={mod.overlay}>
            <View style={[mod.sheet, { backgroundColor: colors.card }]}>
              <View style={mod.handle} />
              <Text style={[mod.title, { color: colors.foreground }]}>Novo Item</Text>

              {/* Tipo */}
              <View style={[mod.tabs, { backgroundColor: colors.muted }]}>
                {TYPE_OPTS.map(opt => (
                  <TouchableOpacity key={opt.key} style={[mod.tabBtn, type === opt.key && { backgroundColor: colors.primary }]} onPress={() => setType(opt.key)}>
                    <Ionicons name={opt.icon as any} size={15} color={type === opt.key ? colors.primaryForeground : colors.mutedForeground} />
                    <Text style={[mod.tabText, { color: type === opt.key ? colors.primaryForeground : colors.mutedForeground }]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {type === 'arquivo' && (
                <TouchableOpacity style={[mod.filePick, { backgroundColor: colors.muted }]} onPress={pickFile} disabled={isPicking}>
                  <Ionicons name="document-attach-outline" size={18} color={colors.primary} />
                  <Text style={[mod.filePickText, { color: colors.foreground }]} numberOfLines={1}>{isPicking ? 'Abrindo arquivos…' : fileName || 'Selecionar arquivo'}</Text>
                  {isPicking ? null : <Ionicons name="folder-open-outline" size={17} color={colors.mutedForeground} />}
                </TouchableOpacity>
              )}

              <TextInput style={[mod.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]} placeholder="Título" placeholderTextColor={colors.mutedForeground} value={title} onChangeText={setTitle} maxLength={100} />
              <TextInput style={[mod.textarea, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]} placeholder="Conteúdo ou resumo" placeholderTextColor={colors.mutedForeground} multiline value={content} onChangeText={setContent} textAlignVertical="top" maxLength={2000} />
              {type === 'link' && <TextInput style={[mod.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]} placeholder="URL (https://...)" placeholderTextColor={colors.mutedForeground} value={url} onChangeText={setUrl} keyboardType="url" autoCapitalize="none" />}
              {type === 'arquivo' && <Text style={[mod.fileHint, { color: colors.mutedForeground }]}>O arquivo fica guardado no aparelho. A IA usa o resumo que você escrever acima; o conteúdo bruto ainda não é indexado automaticamente.</Text>}
              <TextInput style={[mod.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]} placeholder="Tags (separadas por vírgula)" placeholderTextColor={colors.mutedForeground} value={tags} onChangeText={setTags} />

              <View style={mod.btnRow}>
                <TouchableOpacity style={[mod.btn, { backgroundColor: colors.muted }]} onPress={() => setShowAdd(false)}>
                  <Text style={[mod.btnText, { color: colors.mutedForeground }]}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[mod.btn, { backgroundColor: title.trim() && (type !== 'arquivo' || fileUri) ? colors.primary : colors.muted }]} onPress={() => { void handleAdd(); }}>
                  <Text style={[mod.btnText, { color: title.trim() ? colors.primaryForeground : colors.mutedForeground }]}>Salvar</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Modal visualizar */}
        {viewItem && (
          <Modal visible={!!viewItem} transparent animationType="fade" onRequestClose={() => setViewItem(null)}>
            <View style={mod.overlay}>
              <View style={[mod.sheet, { backgroundColor: colors.card }]}>
                <View style={mod.handle} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <Text style={[mod.title, { color: colors.foreground, flex: 1 }]} numberOfLines={2}>{viewItem.title}</Text>
                  <TouchableOpacity hitSlop={8} onPress={() => setViewItem(null)}>
                    <Ionicons name="close" size={22} color={colors.mutedForeground} />
                  </TouchableOpacity>
                </View>
                {viewItem.content ? <Text style={[{ color: colors.foreground, fontSize: 15, fontFamily: 'Inter_400Regular', lineHeight: 24, marginBottom: 12 }]}>{viewItem.content}</Text> : null}
                {viewItem.url ? (
                  <TouchableOpacity onPress={() => Linking.openURL(viewItem.url!)}>
                    <Text style={[{ color: colors.accent, fontSize: 14, fontFamily: 'Inter_500Medium', textDecorationLine: 'underline' }]} numberOfLines={1}>{viewItem.url}</Text>
                  </TouchableOpacity>
                ) : null}
                {viewItem.fileName && viewItem.fileUri ? (
                  <TouchableOpacity onPress={() => Linking.openURL(viewItem.fileUri!).catch(() => Alert.alert('Não foi possível abrir o arquivo'))} style={[mod.filePick, { backgroundColor: colors.muted }]}>
                    <Ionicons name="document-attach-outline" size={18} color={colors.primary} />
                    <Text style={[mod.filePickText, { color: colors.foreground }]} numberOfLines={1}>{viewItem.fileName}</Text>
                    <Ionicons name="open-outline" size={16} color={colors.mutedForeground} />
                  </TouchableOpacity>
                ) : null}
                {viewItem.tags.length > 0 && (
                  <View style={[s.tagsRow, { marginTop: 12 }]}>
                    {viewItem.tags.map(t => <View key={t} style={[s.tag, { backgroundColor: colors.muted }]}><Text style={[s.tagText, { color: colors.mutedForeground }]}>{t}</Text></View>)}
                  </View>
                )}
              </View>
            </View>
          </Modal>
        )}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  root:       { flex: 1 },
  list:       { padding: 16, paddingBottom: 100 },
  listCenter: { flexGrow: 1 },
  empty:      { alignItems: 'center', gap: 12, paddingTop: 80, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  emptyText:  { fontSize: 14, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 22 },
  card:       { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 12, gap: 8 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox:    { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cardInfo:   { flex: 1, gap: 2 },
  cardTitle:  { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  cardDate:   { fontSize: 11, fontFamily: 'Inter_400Regular' },
  cardContent:{ fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
  tagsRow:    { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag:        { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  tagText:    { fontSize: 11, fontFamily: 'Inter_500Medium' },
  fab:        { position: 'absolute', right: 20, bottom: 30, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', elevation: 4 },
});

const mod = StyleSheet.create({
  overlay:  { flex: 1, backgroundColor: '#00000088', justifyContent: 'flex-end' },
  sheet:    { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 40, gap: 12 },
  handle:   { width: 36, height: 4, borderRadius: 2, backgroundColor: '#ccc', alignSelf: 'center', marginBottom: 4 },
  title:    { fontSize: 20, fontFamily: 'Inter_700Bold' },
  tabs:     { flexDirection: 'row', borderRadius: 12, padding: 3, marginBottom: 4 },
  tabBtn:   { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 10 },
  tabText:  { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  input:    { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontFamily: 'Inter_400Regular' },
  textarea: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontFamily: 'Inter_400Regular', minHeight: 100, lineHeight: 22 },
  filePick: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 12, paddingHorizontal: 12 },
  filePickText: { flex: 1, fontSize: 13, fontFamily: 'Inter_500Medium' },
  fileHint: { fontSize: 11, lineHeight: 17, fontFamily: 'Inter_400Regular' },
  btnRow:   { flexDirection: 'row', gap: 12, marginTop: 4 },
  btn:      { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  btnText:  { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
});
