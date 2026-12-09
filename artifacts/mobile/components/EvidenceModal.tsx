import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput,
  StyleSheet, Image, ActivityIndicator, Animated, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { Linking, Platform } from 'react-native';
import { useAuth } from '@clerk/expo';
import { formatDateBR } from '@/utils/locale';
import { analyzeAiImage } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp, Habit } from '@/context/AppContext';
import { MarechalImage, MARECHAL_STICKERS } from '@/components/MarechalImage';

// A IA está desligada neste APK de teste: sem EXPO_PUBLIC_AI_ENABLED=true,
// nenhuma chamada de IA pode ser disparada a partir desta tela.
const AI_ENABLED = process.env['EXPO_PUBLIC_AI_ENABLED'] === 'true';

interface Props {
  visible: boolean;
  habit: Habit | null;
  onClose: () => void;
}

/** Linha de scanner animada sobre a foto enquanto a IA analisa a imagem. */
function ScannerOverlay({ color }: { color: string }) {
  const scanY = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanY, { toValue: 1, duration: 1200, useNativeDriver: true }),
        Animated.timing(scanY, { toValue: 0, duration: 1200, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [scanY]);
  const translateY = scanY.interpolate({ inputRange: [0, 1], outputRange: [0, 150] });
  return (
    <View style={[s.scannerOverlay, { borderColor: color }]} pointerEvents="none">
      <Animated.View style={[s.scanLine, { backgroundColor: color, transform: [{ translateY }] }]} />
      <View style={[s.scannerLabel, { backgroundColor: color }]}>
        <Text style={s.scannerLabelText}>Analisando imagem…</Text>
      </View>
    </View>
  );
}

export function EvidenceModal({ visible, habit, onClose }: Props) {
  // Gamer Discipline UI: a paleta nova ainda não está em constants/colors.ts
  // (outro agente está colocando os tokens lá), então os valores hex são
  // aplicados por cima do tema aqui.
  const baseColors = useColors();
  const colors = {
    ...baseColors,
    background: '#0D1021',
    card: '#171B34',
    border: '#262C52',
    primary: '#6C5CE7',
    primaryForeground: '#FFFFFF',
    foreground: '#EDEEFF',
    mutedForeground: '#9AA3C7',
    muted: '#232849',
    accent: '#00D2FF',
    success: '#10B981',
    warning: '#F5B841',
    destructive: '#FF4757',
  };
  const { getToken } = useAuth();
  const { addEvidence, getEvidenceForHabit, deleteEvidence, getTodayString } = useApp();

  const [note, setNote] = useState('');
  const [photoUri, setPhotoUri] = useState<string | undefined>();
  const [fileUri, setFileUri] = useState<string | undefined>();
  const [fileName, setFileName] = useState<string | undefined>();
  const [mimeType, setMimeType] = useState<string | undefined>();
  const [analysis, setAnalysis] = useState('');
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [tab, setTab] = useState<'add' | 'history'>('add');
  const [galleryFilter, setGalleryFilter] = useState<'all' | 'real' | 'mascot'>('all');

  const evidences = habit ? getEvidenceForHabit(habit.id) : [];
  const successColor = colors.success;

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão necessária', 'Precisamos de acesso à galeria para selecionar fotos.');
      return;
    }
    setLoading(true);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.7,
      allowsEditing: true,
    });
    setLoading(false);
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setFileUri(asset.uri);
      setFileName(asset.fileName ?? (asset.type === 'video' ? 'Vídeo' : 'Foto'));
      setMimeType(asset.mimeType ?? (asset.type === 'video' ? 'video/mp4' : 'image/jpeg'));
      setPhotoUri(asset.type === 'video' ? undefined : asset.uri);
      setAnalysis('');
    }
  };

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão necessária', 'Precisamos de acesso à câmera para tirar fotos.');
      return;
    }
    setLoading(true);
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.7,
      allowsEditing: true,
    });
    setLoading(false);
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setFileUri(asset.uri);
      setFileName(asset.fileName ?? 'Foto');
      setMimeType(asset.mimeType ?? 'image/jpeg');
      setPhotoUri(asset.uri);
      setAnalysis('');
    }
  };

  const pickFile = async () => {
    setLoading(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setFileUri(asset.uri);
        setFileName(asset.name);
        setMimeType(asset.mimeType ?? undefined);
        setPhotoUri(asset.mimeType?.startsWith('image/') ? asset.uri : undefined);
        setAnalysis('');
      }
    } catch {
      Alert.alert('Não foi possível abrir o arquivo', 'Tente selecionar o anexo novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!habit) return;
    if (!fileUri && !note.trim()) {
      onClose();
      return;
    }
    setLoading(true);
    try {
      let storedUri = fileUri;
      if (fileUri && FileSystem.documentDirectory) {
        const directory = `${FileSystem.documentDirectory}puremind-evidencias/`;
        // Criação idempotente: makeDirectoryAsync em todo salvamento falhava
        // quando a pasta já existia; verifica antes de criar.
        const dirInfo = await FileSystem.getInfoAsync(directory);
        if (!dirInfo.exists) {
          await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
        }
        const safeName = `${Date.now()}-${(fileName ?? 'anexo').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        storedUri = `${directory}${safeName}`;
        await FileSystem.copyAsync({ from: fileUri, to: storedUri });
      }
      addEvidence({
        habitId: habit.id,
        date: getTodayString(),
        photoUri: photoUri && storedUri ? storedUri : undefined,
        fileUri: storedUri,
        fileName,
        mimeType,
        note: note.trim() || undefined,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      resetDraft();
      onClose();
    } catch {
      Alert.alert('Não foi possível salvar', 'O anexo não foi copiado para o armazenamento do aplicativo.');
    } finally {
      setLoading(false);
    }
  };

  const resetDraft = () => {
    setNote('');
    setPhotoUri(undefined);
    setFileUri(undefined);
    setFileName(undefined);
    setMimeType(undefined);
    setAnalysis('');
    setTab('add');
  };

  const removePhoto = () => {
    // A foto é o próprio anexo do rascunho: remover só a prévia (photoUri)
    // deixava fileUri/fileName/mimeType para trás e o arquivo era salvo
    // mesmo assim. Limpa o anexo inteiro, incluindo análise gerada dele.
    setPhotoUri(undefined);
    setFileUri(undefined);
    setFileName(undefined);
    setMimeType(undefined);
    setAnalysis('');
  };

  const openAttachment = async (uri: string) => {
    try {
      // No Android, um file:// direto é bloqueado para outros apps: é preciso
      // expor o arquivo como content:// via FileProvider antes de abrir.
      const openUri = Platform.OS === 'android' ? await FileSystem.getContentUriAsync(uri) : uri;
      await Linking.openURL(openUri);
    } catch {
      try {
        await Linking.openURL(uri);
      } catch {
        Alert.alert('Não foi possível abrir o anexo');
      }
    }
  };

  const analyzePhoto = async () => {
    if (!AI_ENABLED) {
      Alert.alert('IA desligada', 'A análise de imagem está desligada neste APK de teste.');
      return;
    }
    if (!photoUri || !mimeType?.startsWith('image/')) {
      Alert.alert('Escolha uma foto', 'A análise automática está disponível para imagens.');
      return;
    }
    setAnalyzing(true);
    try {
      const base64 = await FileSystem.readAsStringAsync(photoUri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const token = await getToken();
      const result = await analyzeAiImage(
        {
          imageDataUri: `data:${mimeType};base64,${base64}`,
          habitName: habit?.name ?? '',
        },
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
      );
      if (!result.observation) throw new Error('Falha na análise');
      setAnalysis(result.observation);
      setNote(current => current ? `${current}\n\nAnálise da IA: ${result.observation}` : `Análise da IA: ${result.observation}`);
    } catch {
      Alert.alert('Análise indisponível', 'Não foi possível analisar a imagem agora. Você pode salvar a evidência mesmo assim.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleClose = () => {
    resetDraft();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <View style={s.overlay}>
        <View style={[s.sheet, { backgroundColor: colors.card }]}>
          <View style={s.handle} />

          {/* Título */}
          <View style={s.titleRow}>
            <Text style={[s.title, { color: colors.foreground }]}>
              {habit?.name ?? 'Evidência'}
            </Text>
            <TouchableOpacity onPress={handleClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          {/* Tabs */}
          <View style={[s.tabs, { backgroundColor: colors.muted }]}>
            {(['add', 'history'] as const).map(t => (
              <TouchableOpacity
                key={t}
                style={[s.tabBtn, tab === t && { backgroundColor: colors.primary }]}
                onPress={() => setTab(t)}
              >
                <Text style={[s.tabText, { color: tab === t ? colors.primaryForeground : colors.mutedForeground }]}>
                  {t === 'add' ? 'Adicionar' : `Histórico (${evidences.length})`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {tab === 'add' ? (
            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Foto — caixa de upload com borda tracejada */}
              <Text style={[s.label, { color: colors.mutedForeground }]}>Foto</Text>
              <View style={[s.uploadBox, { borderColor: colors.primary, backgroundColor: colors.card }]}>
                <Ionicons name="image-outline" size={26} color={colors.primary} />
                <Text style={[s.uploadBoxTitle, { color: colors.foreground }]}>Enviar evidência por foto</Text>
                <Text style={[s.uploadBoxHint, { color: colors.mutedForeground }]}>Tire uma foto na hora ou escolha uma da galeria</Text>
                <View style={s.photoRow}>
                  <TouchableOpacity style={[s.photoBtn, { backgroundColor: colors.muted }]} onPress={takePhoto}>
                    <Ionicons name="camera" size={20} color={colors.primary} />
                    <Text style={[s.photoBtnText, { color: colors.foreground }]}>Câmera</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.photoBtn, { backgroundColor: colors.muted }]} onPress={pickImage}>
                    <Ionicons name="images" size={20} color={colors.primary} />
                    <Text style={[s.photoBtnText, { color: colors.foreground }]}>Galeria</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <TouchableOpacity style={[s.fileBtn, { backgroundColor: colors.muted }]} onPress={pickFile}>
                <Ionicons name="document-attach-outline" size={19} color={colors.primary} />
                <Text style={[s.photoBtnText, { color: colors.foreground }]}>Vídeo, áudio, PDF ou arquivo</Text>
              </TouchableOpacity>

              {loading && <ActivityIndicator color={colors.primary} style={{ marginVertical: 8 }} />}

              {photoUri && (
                <View style={s.previewWrap}>
                  <Image source={{ uri: photoUri }} style={s.preview} resizeMode="cover" />
                  {analyzing && <ScannerOverlay color={colors.accent} />}
                  <TouchableOpacity style={[s.removePhoto, { backgroundColor: colors.destructive }]} onPress={removePhoto}>
                    <Ionicons name="trash" size={14} color="#fff" />
                  </TouchableOpacity>
                </View>
              )}
              {fileUri && !photoUri && (
                <View style={[s.filePreview, { backgroundColor: colors.muted }]}>
                  <Ionicons name="document-text-outline" size={20} color={colors.primary} />
                  <Text style={[s.filePreviewText, { color: colors.foreground }]} numberOfLines={1}>{fileName ?? 'Anexo selecionado'}</Text>
                  <TouchableOpacity onPress={() => { setFileUri(undefined); setFileName(undefined); setMimeType(undefined); }} hitSlop={8}>
                    <Ionicons name="close-circle" size={20} color={colors.mutedForeground} />
                  </TouchableOpacity>
                </View>
              )}
              {photoUri && AI_ENABLED && (
                <TouchableOpacity style={[s.analyzeBtn, { borderColor: colors.primary + '50' }]} onPress={analyzePhoto} disabled={analyzing}>
                  {analyzing ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="sparkles-outline" size={17} color={colors.primary} />}
                  <Text style={[s.analyzeText, { color: colors.primary }]}>{analyzing ? 'Analisando imagem…' : 'Analisar imagem com a IA'}</Text>
                </TouchableOpacity>
              )}
              {!!analysis && <Text style={[s.analysisText, { color: colors.mutedForeground }]}>{analysis}</Text>}

              {/* Nota */}
              <Text style={[s.label, { color: colors.mutedForeground }]}>Observação</Text>
              <TextInput
                style={[s.textarea, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="Como foi? O que você observou?"
                placeholderTextColor={colors.mutedForeground}
                multiline
                value={note}
                onChangeText={setNote}
                maxLength={500}
                textAlignVertical="top"
              />

              {/* Botões */}
              <View style={s.btnRow}>
                <TouchableOpacity style={[s.btn, { backgroundColor: colors.muted }]} onPress={handleClose}>
                  <Text style={[s.btnText, { color: colors.mutedForeground }]}>Pular</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.btn, { backgroundColor: (fileUri || note.trim()) ? successColor : colors.primary }]}
                  onPress={handleSave}
                  disabled={loading}
                >
                  <Ionicons name="checkmark" size={18} color="#fff" />
                  <Text style={[s.btnText, { color: '#fff' }]}>Salvar</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Filtros da galeria */}
              <View style={s.filterRow}>
                {(
                  [
                    ['all', 'Todas'],
                    ['real', 'Evidências Reais'],
                    ['mascot', 'Mascotes Marechal'],
                  ] as const
                ).map(([key, label]) => (
                  <TouchableOpacity
                    key={key}
                    onPress={() => setGalleryFilter(key)}
                    style={[s.filterChip, galleryFilter === key && { backgroundColor: colors.primary }]}
                  >
                    <Text style={[s.filterChipText, { color: galleryFilter === key ? colors.primaryForeground : colors.mutedForeground }]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Evidências reais — grade de 2 colunas */}
              {galleryFilter !== 'mascot' && (
                evidences.length === 0 ? (
                  <View style={s.empty}>
                    <Ionicons name="images-outline" size={40} color={colors.mutedForeground} />
                    <Text style={[s.emptyText, { color: colors.mutedForeground }]}>Nenhuma evidência ainda.</Text>
                  </View>
                ) : (
                  <View style={s.galleryGrid}>
                    {evidences.slice().sort((a, b) => b.date.localeCompare(a.date)).map(ev => (
                      <View key={ev.id} style={[s.galleryItem, { backgroundColor: colors.background, borderColor: colors.border }]}>
                        {ev.photoUri ? (
                          <Image source={{ uri: ev.photoUri }} style={s.galleryPhoto} resizeMode="cover" />
                        ) : (
                          <TouchableOpacity
                            style={[s.galleryFileTile, { backgroundColor: colors.muted }]}
                            onPress={() => ev.fileUri && void openAttachment(ev.fileUri)}
                          >
                            <Ionicons name={ev.mimeType?.startsWith('audio/') ? 'musical-notes-outline' : ev.mimeType?.startsWith('video/') ? 'videocam-outline' : 'document-text-outline'} size={26} color={colors.primary} />
                            <Text style={[s.galleryFileName, { color: colors.foreground }]} numberOfLines={2}>{ev.fileName ?? 'Anexo'}</Text>
                          </TouchableOpacity>
                        )}
                        <View style={s.galleryBadges}>
                          <View style={[s.badge, { backgroundColor: colors.success + '20' }]}>
                            <Text style={[s.badgeText, { color: colors.success }]}>Evidência</Text>
                          </View>
                          {/* Cada evidência vale +5 XP no total do usuário (getTotalXP). */}
                          <View style={[s.badge, { backgroundColor: colors.warning + '20' }]}>
                            <Text style={[s.badgeText, { color: colors.warning }]}>+5 XP</Text>
                          </View>
                        </View>
                        <View style={s.galleryFooter}>
                          <Text style={[s.galleryDate, { color: colors.mutedForeground }]}>{formatDateBR(ev.date)}</Text>
                          <TouchableOpacity hitSlop={8} onPress={() => { deleteEvidence(ev.id); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}>
                            <Ionicons name="trash-outline" size={16} color={colors.mutedForeground} />
                          </TouchableOpacity>
                        </View>
                        {ev.note ? <Text style={[s.galleryNote, { color: colors.foreground }]} numberOfLines={2}>{ev.note}</Text> : null}
                      </View>
                    ))}
                  </View>
                )
              )}

              {/* Mascotes Marechal — grade de 2 colunas (assets existentes) */}
              {galleryFilter !== 'real' && (
                <View style={s.galleryGrid}>
                  {MARECHAL_STICKERS.map(sticker => (
                    <View key={sticker.id} style={[s.galleryItem, s.galleryMascot, { backgroundColor: colors.background, borderColor: colors.border }]}>
                      <MarechalImage pose={sticker.pose} size={76} />
                      <Text style={[s.galleryMascotLabel, { color: colors.foreground }]} numberOfLines={1}>{sticker.label}</Text>
                      <View style={[s.badge, { backgroundColor: colors.primary + '20' }]}>
                        <Text style={[s.badgeText, { color: colors.primary }]}>Mascote</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay:    { flex: 1, backgroundColor: '#00000088', justifyContent: 'flex-end' },
  sheet:      { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 40, maxHeight: '90%' },
  handle:     { width: 36, height: 4, borderRadius: 2, backgroundColor: '#3A4170', alignSelf: 'center', marginBottom: 12 },
  titleRow:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title:      { fontSize: 18, fontFamily: 'Inter_700Bold' },
  tabs:       { flexDirection: 'row', borderRadius: 12, padding: 3, marginBottom: 16 },
  tabBtn:     { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  tabText:    { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  label:      { fontSize: 13, fontFamily: 'Inter_500Medium', marginBottom: 8, marginTop: 4 },
  uploadBox: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 16, padding: 16, alignItems: 'center', gap: 6, marginBottom: 12 },
  uploadBoxTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold', textAlign: 'center' },
  uploadBoxHint: { fontSize: 12, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 17, marginBottom: 6 },
  photoRow:   { flexDirection: 'row', gap: 12, width: '100%' },
  scannerOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1.5, borderRadius: 14, overflow: 'hidden' },
  scanLine:   { position: 'absolute', left: 0, right: 0, height: 2 },
  scannerLabel: { position: 'absolute', top: 10, alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  scannerLabelText: { fontSize: 11, fontFamily: 'Inter_600SemiBold', color: '#FFFFFF' },
  filterRow:  { flexDirection: 'row', gap: 8, marginBottom: 14 },
  filterChip: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
  filterChipText: { fontSize: 11, fontFamily: 'Inter_600SemiBold', textAlign: 'center' },
  galleryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  galleryItem: { width: '48%', borderRadius: 14, borderWidth: 1, padding: 10, gap: 8 },
  galleryMascot: { alignItems: 'center', paddingVertical: 14 },
  galleryPhoto: { width: '100%', height: 110, borderRadius: 10 },
  galleryFileTile: { height: 110, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8 },
  galleryFileName: { fontSize: 11, fontFamily: 'Inter_500Medium', textAlign: 'center' },
  galleryBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge:      { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText:  { fontSize: 10, fontFamily: 'Inter_600SemiBold' },
  galleryFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  galleryDate: { fontSize: 11, fontFamily: 'Inter_500Medium' },
  galleryNote: { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  galleryMascotLabel: { fontSize: 12, fontFamily: 'Inter_600SemiBold', textAlign: 'center' },
  fileBtn:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, borderRadius: 14, marginBottom: 12 },
  photoBtn:   { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 14 },
  photoBtnText: { fontSize: 14, fontFamily: 'Inter_500Medium' },
  previewWrap:{ position: 'relative', marginBottom: 12 },
  preview:    { width: '100%', height: 180, borderRadius: 14 },
  removePhoto:{ position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  filePreview:{ flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 12, padding: 12, marginBottom: 12 },
  filePreviewText:{ flex: 1, fontSize: 13, fontFamily: 'Inter_500Medium' },
  analyzeBtn:{ minHeight: 40, borderWidth: 1, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 },
  analyzeText:{ fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  analysisText:{ fontSize: 12, lineHeight: 18, marginBottom: 10, fontFamily: 'Inter_400Regular' },
  textarea:   { borderWidth: 1, borderRadius: 14, padding: 14, fontSize: 15, fontFamily: 'Inter_400Regular', minHeight: 90, lineHeight: 22, marginBottom: 16 },
  btnRow:     { flexDirection: 'row', gap: 12 },
  btn:        { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14, borderRadius: 14 },
  btnText:    { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  empty:      { alignItems: 'center', gap: 10, paddingVertical: 32 },
  emptyText:  { fontSize: 14, fontFamily: 'Inter_400Regular' },
  evCard:     { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 10, gap: 8 },
  evHeader:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  evDate:     { fontSize: 12, fontFamily: 'Inter_500Medium' },
  evPhoto:    { width: '100%', height: 140, borderRadius: 10 },
  evNote:     { fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 20 },
});
