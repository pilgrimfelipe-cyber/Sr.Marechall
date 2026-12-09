import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useColors } from '@/hooks/useColors';
import { MarechalImage, type MarechalPose } from '@/components/MarechalImage';
import { useApp, JournalEntry, MoodType, getTodayString } from '@/context/AppContext';
import { formatDateBR, shiftDateKey } from '@/utils/locale';

// ─── Configuração de humor ────────────────────────────────────────────────────

const MOODS: { type: MoodType; icon: string; label: string; colorKey: string }[] = [
  { type: 'amazing', icon: 'sunny', label: 'Ótimo', colorKey: 'warning' },
  { type: 'good', icon: 'partly-sunny', label: 'Bem', colorKey: 'success' },
  { type: 'okay', icon: 'cloud-outline', label: 'Ok', colorKey: 'muted' },
  { type: 'bad', icon: 'rainy-outline', label: 'Mal', colorKey: 'accent' },
  { type: 'terrible', icon: 'thunderstorm-outline', label: 'Péssimo', colorKey: 'destructive' },
];

function getMoodColor(moodType: MoodType, colors: ReturnType<typeof useColors>): string {
  const mood = MOODS.find((m) => m.type === moodType);
  if (!mood) return colors.mutedForeground;
  return ({
    warning: colors.warning,
    success: colors.success,
    muted: colors.mutedForeground,
    accent: colors.accent,
    destructive: colors.destructive,
  } as Record<string, string>)[mood.colorKey] ?? colors.mutedForeground;
}

function formatarData(dateStr: string): string {
  if (dateStr === getTodayString()) return 'Hoje';
  if (dateStr === shiftDateKey(getTodayString(), -1)) return 'Ontem';
  return formatDateBR(dateStr);
}

// ─── Tela ─────────────────────────────────────────────────────────────────────

export default function JournalScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { journalEntries, upsertJournalEntry, deleteJournalEntry } = useApp();

  const today = getTodayString();
  const todayEntry = journalEntries.find((e) => e.date === today);

  const [content, setContent] = useState(todayEntry?.content ?? '');
  const [mood, setMood] = useState<MoodType>(todayEntry?.mood ?? 'okay');
  const [saved, setSaved] = useState(false);

  const topPad = Platform.OS === 'web' ? 67 : insets.top;

  // Sincronizar com entrada existente
  useEffect(() => {
    if (todayEntry) {
      setContent(todayEntry.content);
      setMood(todayEntry.mood);
    }
  }, []);

  const handleSave = useCallback(() => {
    if (!content.trim() && !todayEntry) return;
    upsertJournalEntry(today, content.trim(), mood);
    setSaved(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => setSaved(false), 2000);
  }, [content, mood, today, upsertJournalEntry, todayEntry]);

  const pastEntries = journalEntries
    .filter((e) => e.date !== today)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      {/* Cabeçalho — o Marechal reage ao humor do dia: sorri nos dias
          bons, fica triste nos dias ruins, reverência no "Ok". */}
      <View style={[s.header, { paddingTop: topPad + 10 }]}>
        <View style={s.headerTop}>
          <MarechalImage
            pose={
              (mood === 'amazing' || mood === 'good'
                ? 'sorrindo'
                : mood === 'bad' || mood === 'terrible'
                  ? 'triste'
                  : 'reverencia') as MarechalPose
            }
            size={64}
          />
          <View style={s.headerText}>
            <Text style={[s.headerTitle, { color: colors.foreground }]}>Diário</Text>
            <Text style={[s.headerSub, { color: colors.mutedForeground }]}>
              {formatDateBR(today)}
            </Text>
          </View>
        </View>
      </View>

      <FlatList
        data={pastEntries}
        keyExtractor={(e) => e.id}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: Platform.OS === 'web' ? 110 : insets.bottom + 100 }}
        ListHeaderComponent={
          <>
            {/* Entrada de hoje */}
            <View style={[s.todayCard, { backgroundColor: colors.card, borderColor: colors.primary + '40' }]}>
              <Text style={[s.todayLabel, { color: colors.primary }]}>Entrada de Hoje</Text>

              {/* Seletor de humor */}
              <View style={s.moodRow}>
                {MOODS.map((m) => {
                  const mColor = getMoodColor(m.type, colors);
                  const active = mood === m.type;
                  return (
                    <TouchableOpacity
                      key={m.type}
                      style={[s.moodBtn, { backgroundColor: active ? mColor + '22' : colors.muted, borderColor: active ? mColor : 'transparent', borderWidth: active ? 1.5 : 0 }]}
                      onPress={() => {
                        setMood(m.type);
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      }}
                      activeOpacity={0.7}
                    >
                      <Ionicons name={m.icon as any} size={22} color={active ? mColor : colors.mutedForeground} />
                      <Text style={[s.moodLabel, { color: active ? mColor : colors.mutedForeground }]}>{m.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Área de texto */}
              <TextInput
                style={[s.textarea, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="O que está na sua mente hoje? Reflita sobre seus pensamentos, sentimentos e experiências..."
                placeholderTextColor={colors.mutedForeground}
                multiline
                value={content}
                onChangeText={(t) => {
                  setContent(t);
                  setSaved(false);
                }}
                textAlignVertical="top"
              />

              {/* Botão salvar */}
              <TouchableOpacity
                style={[s.saveBtn, { backgroundColor: saved ? colors.success : colors.primary }]}
                onPress={handleSave}
                activeOpacity={0.85}
              >
                <Ionicons name={saved ? 'checkmark' : 'save-outline'} size={18} color={colors.primaryForeground} />
                <Text style={[s.saveBtnText, { color: colors.primaryForeground }]}>{saved ? 'Salvo!' : 'Salvar'}</Text>
              </TouchableOpacity>
            </View>

            {/* Título de entradas anteriores */}
            {pastEntries.length > 0 && (
              <Text style={[s.pastHeader, { color: colors.foreground }]}>Entradas Anteriores</Text>
            )}
          </>
        }
        renderItem={({ item }) => (
          <EntryCard entry={item} colors={colors} onDelete={() => {
            deleteJournalEntry(item.id);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          }} />
        )}
        ListEmptyComponent={
          pastEntries.length === 0 ? (
            <View style={s.emptyPast}>
              <Ionicons name="book-outline" size={36} color={colors.mutedForeground} />
              <Text style={[s.emptyText, { color: colors.mutedForeground }]}>Suas entradas anteriores aparecerão aqui.</Text>
            </View>
          ) : null
        }
      />
    </View>
  );
}

// ─── EntryCard ────────────────────────────────────────────────────────────────

function EntryCard({
  entry,
  colors,
  onDelete,
}: {
  entry: JournalEntry;
  colors: ReturnType<typeof useColors>;
  onDelete: () => void;
}) {
  const moodConfig = MOODS.find((m) => m.type === entry.mood)!;
  const moodColor = getMoodColor(entry.mood, colors);

  return (
    <View style={[ec.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={ec.top}>
        <View style={ec.moodWrap}>
          <View style={[ec.moodIcon, { backgroundColor: moodColor + '20' }]}>
            <Ionicons name={moodConfig.icon as any} size={16} color={moodColor} />
          </View>
          <View>
            <Text style={[ec.date, { color: colors.foreground }]}>{formatarData(entry.date)}</Text>
            <Text style={[ec.mood, { color: moodColor }]}>{moodConfig.label}</Text>
          </View>
        </View>
        <TouchableOpacity onPress={onDelete} hitSlop={8}>
          <Ionicons name="trash-outline" size={17} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>
      {entry.content ? (
        <Text style={[ec.content, { color: colors.foreground }]} numberOfLines={3}>
          {entry.content}
        </Text>
      ) : (
        <Text style={[ec.content, { color: colors.mutedForeground }]}>Sem conteúdo.</Text>
      )}
    </View>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 16, gap: 4 },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerText: { flex: 1, gap: 4 },
  headerTitle: { fontSize: 26, fontFamily: 'Inter_700Bold' },
  headerSub: { fontSize: 14, fontFamily: 'Inter_400Regular' },
  todayCard: { margin: 16, borderRadius: 20, borderWidth: 1.5, padding: 16, gap: 14 },
  todayLabel: { fontSize: 13, fontFamily: 'Inter_600SemiBold', letterSpacing: 0.5 },
  moodRow: { flexDirection: 'row', gap: 8 },
  moodBtn: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, gap: 4 },
  moodLabel: { fontSize: 10, fontFamily: 'Inter_500Medium' },
  textarea: { borderWidth: 1, borderRadius: 14, padding: 14, fontSize: 15, fontFamily: 'Inter_400Regular', minHeight: 120, lineHeight: 22 },
  saveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 14, gap: 8 },
  saveBtnText: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  pastHeader: { fontSize: 17, fontFamily: 'Inter_700Bold', marginHorizontal: 16, marginBottom: 10 },
  emptyPast: { alignItems: 'center', gap: 10, paddingVertical: 32, paddingHorizontal: 32 },
  emptyText: { fontSize: 14, fontFamily: 'Inter_400Regular', textAlign: 'center' },
});

const ec = StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 10, borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  moodWrap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  moodIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  date: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  mood: { fontSize: 12, fontFamily: 'Inter_500Medium', marginTop: 1 },
  content: { fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 21 },
});
