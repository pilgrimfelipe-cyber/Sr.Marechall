import React, { useState, useMemo, useEffect } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@clerk/expo';
import { formatDateBR } from '@/utils/locale';
import { useListPersonalRecords } from '@workspace/api-client-react';

type FilterType = 'todos' | 'habitos' | 'metas' | 'diario' | 'conhecimento' | 'evidencias' | 'conversas' | 'registros';

interface ResultItem {
  id: string;
  type: FilterType;
  title: string;
  subtitle?: string;
  icon: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  personal: 'Pessoal', professional: 'Profissional',
  health: 'Saúde', academic: 'Acadêmico',
};

const MOOD_LABELS: Record<string, string> = {
  amazing: 'Ótimo', good: 'Bem', okay: 'Ok', bad: 'Mal', terrible: 'Péssimo',
};

const RECORD_KIND_LABELS: Record<string, string> = {
  task: 'Tarefa',
  project: 'Projeto',
  event: 'Compromisso',
  discipline: 'Disciplina',
  study: 'Estudo',
  health: 'Saúde',
  memory: 'Memória',
};

const TYPE_CONFIG: Record<FilterType, { label: string; icon: string; color: string }> = {
  todos:        { label: 'Todos',       icon: 'search',              color: '#7C5CFF' },
  habitos:      { label: 'Hábitos',     icon: 'checkmark-circle',    color: '#00D47A' },
  metas:        { label: 'Metas',       icon: 'flag',                color: '#7C5CFF' },
  diario:       { label: 'Diário',      icon: 'book',                color: '#00C4FF' },
  conhecimento: { label: 'Conhecimento',icon: 'library',             color: '#F59E0B' },
  evidencias:   { label: 'Evidências',  icon: 'attach',              color: '#00C4FF' },
  conversas:    { label: 'Conversas',   icon: 'chatbubble-ellipses', color: '#7C5CFF' },
  registros:    { label: 'Organização', icon: 'file-tray-outline',   color: '#589BFF' },
};

export default function SearchScreen() {
  const colors = useColors();
  const { habits, goals, journalEntries, knowledgeBase, habitEvidence } = useApp();
  const { userId } = useAuth();
  const [conversationMessages, setConversationMessages] = useState<Array<{ role: string; content: string }>>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterType>('todos');
  const recordsQuery = useListPersonalRecords({ q: query.trim() || undefined });
  const conversationKey = `@pm/accounts/${encodeURIComponent(userId ?? 'signed-out')}/ai_messages`;

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(conversationKey).then((stored) => {
      if (active && stored) {
        const parsed = JSON.parse(stored) as Array<{ role: string; content: string }>;
        setConversationMessages(parsed.filter(m => typeof m.content === 'string'));
      }
    }).catch(() => setConversationMessages([]));
    return () => { active = false; };
  }, [conversationKey]);

  const results = useMemo((): ResultItem[] => {
    if (!query.trim()) return [];
    const q = query.trim().toLocaleLowerCase('pt-BR');

    const all: ResultItem[] = [];

    if (filter === 'todos' || filter === 'habitos') {
      habits.filter(h => h.name.toLowerCase().includes(q)).forEach(h =>
        all.push({ id: `h-${h.id}`, type: 'habitos', title: h.name, subtitle: `Sequência: ${h.streak} dias`, icon: h.icon })
      );
    }
    if (filter === 'todos' || filter === 'metas') {
      goals.filter(g => g.title.toLowerCase().includes(q) || g.description?.toLowerCase().includes(q)).forEach(g =>
        all.push({ id: `g-${g.id}`, type: 'metas', title: g.title, subtitle: `${CATEGORY_LABELS[g.category] ?? g.category} · ${g.progress}%`, icon: 'flag' })
      );
    }
    if (filter === 'todos' || filter === 'diario') {
      journalEntries.filter(e => e.content.toLowerCase().includes(q)).forEach(e => {
        all.push({ id: `j-${e.id}`, type: 'diario', title: formatDateBR(e.date), subtitle: e.content.slice(0, 80), icon: 'book' });
      });
    }
    if (filter === 'todos' || filter === 'conhecimento') {
      knowledgeBase.filter(k => k.title.toLowerCase().includes(q) || k.content.toLowerCase().includes(q) || k.tags.some(t => t.toLowerCase().includes(q)) || k.url?.toLowerCase().includes(q)).forEach(k =>
        all.push({ id: `k-${k.id}`, type: 'conhecimento', title: k.title, subtitle: k.content.slice(0, 80), icon: k.type === 'link' ? 'link' : 'document-text' })
      );
    }
    if (filter === 'todos' || filter === 'evidencias') {
      habitEvidence.filter(e => e.note?.toLowerCase().includes(q) || e.fileName?.toLowerCase().includes(q) || habits.find(h => h.id === e.habitId)?.name.toLowerCase().includes(q)).forEach(e => {
        const habit = habits.find(h => h.id === e.habitId);
        all.push({ id: `e-${e.id}`, type: 'evidencias', title: habit ? `Evidência: ${habit.name}` : 'Evidência de hábito', subtitle: e.note ?? e.fileName ?? 'Anexo', icon: e.mimeType?.startsWith('video/') ? 'videocam' : 'attach' });
      });
    }
    if (filter === 'todos' || filter === 'conversas') {
      conversationMessages.filter(m => m.content.toLocaleLowerCase('pt-BR').includes(q)).forEach((m, index) => {
        all.push({ id: `c-${index}`, type: 'conversas', title: m.role === 'user' ? 'Sua mensagem' : 'Resposta da IA', subtitle: m.content.slice(0, 100), icon: 'chatbubble-ellipses' });
      });
    }
    if (filter === 'todos' || filter === 'registros') {
      (recordsQuery.data?.records ?? []).forEach((record) => {
        const typeLabel = TYPE_CONFIG.registros.label;
        const details = [
          RECORD_KIND_LABELS[record.kind] ?? 'Registro',
          record.date ? formatDateBR(record.date) : '',
          record.category ?? '',
          record.description?.slice(0, 70) ?? '',
        ].filter(Boolean).join(' · ');
        all.push({
          id: `r-${record.id}`,
          type: 'registros',
          title: record.title,
          subtitle: `${typeLabel} · ${details}`,
          icon: 'file-tray-outline',
        });
      });
    }
    return all;
  }, [query, filter, habits, goals, journalEntries, knowledgeBase, habitEvidence, conversationMessages, recordsQuery.data?.records]);

  const typeColor = (t: FilterType) => TYPE_CONFIG[t]?.color ?? colors.primary;

  return (
    <>
      <Stack.Screen options={{ title: 'Pesquisa', headerBackTitle: 'Voltar', headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.foreground }, headerTintColor: colors.primary }} />
      <View style={[s.root, { backgroundColor: colors.background }]}>
        {/* Barra de pesquisa */}
        <View style={[s.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="search" size={18} color={colors.mutedForeground} />
          <TextInput
            style={[s.input, { color: colors.foreground }]}
            placeholder="Pesquisar em tudo..."
            placeholderTextColor={colors.mutedForeground}
            value={query}
            onChangeText={setQuery}
            autoFocus
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filtros */}
        <FlatList
          horizontal
          data={Object.entries(TYPE_CONFIG) as [FilterType, typeof TYPE_CONFIG[FilterType]][]}
          keyExtractor={([k]) => k}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.filters}
          renderItem={({ item: [key, cfg] }) => (
            <TouchableOpacity
              style={[s.filterBtn, { backgroundColor: filter === key ? colors.primary : colors.muted }]}
              onPress={() => setFilter(key)}
            >
              <Text style={[s.filterText, { color: filter === key ? colors.primaryForeground : colors.mutedForeground }]}>{cfg.label}</Text>
            </TouchableOpacity>
          )}
        />

        {/* Resultados */}
        <FlatList
          data={results}
          keyExtractor={r => r.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            query.trim() ? (
              <View style={s.empty}>
                <Ionicons name="search-outline" size={40} color={colors.mutedForeground} />
                <Text style={[s.emptyText, { color: colors.mutedForeground }]}>
                  {recordsQuery.isError && (filter === 'todos' || filter === 'registros')
                    ? 'Não foi possível pesquisar os registros da sua conta.'
                    : `Nenhum resultado para "${query}"`}
                </Text>
              </View>
            ) : (
              <View style={s.empty}>
                <Ionicons name="search-outline" size={40} color={colors.mutedForeground} />
                <Text style={[s.emptyText, { color: colors.mutedForeground }]}>Digite algo para pesquisar</Text>
              </View>
            )
          }
          renderItem={({ item }) => (
            <View style={[s.resultCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={[s.resultIcon, { backgroundColor: typeColor(item.type) + '20' }]}>
                <Ionicons name={item.icon as any} size={18} color={typeColor(item.type)} />
              </View>
              <View style={s.resultInfo}>
                <Text style={[s.resultTitle, { color: colors.foreground }]} numberOfLines={1}>{item.title}</Text>
                {item.subtitle && <Text style={[s.resultSub, { color: colors.mutedForeground }]} numberOfLines={2}>{item.subtitle}</Text>}
              </View>
              <View style={[s.typeBadge, { backgroundColor: typeColor(item.type) + '18' }]}>
                <Text style={[s.typeText, { color: typeColor(item.type) }]}>{TYPE_CONFIG[item.type]?.label}</Text>
              </View>
            </View>
          )}
        />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  root:       { flex: 1 },
  searchBar:  { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12 },
  input:      { flex: 1, fontSize: 16, fontFamily: 'Inter_400Regular' },
  filters:    { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  filterBtn:  { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  filterText: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  list:       { paddingHorizontal: 16, paddingBottom: 40 },
  resultCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 10 },
  resultIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  resultInfo: { flex: 1, gap: 3 },
  resultTitle:{ fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  resultSub:  { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  typeBadge:  { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  typeText:   { fontSize: 10, fontFamily: 'Inter_600SemiBold' },
  empty:      { alignItems: 'center', gap: 10, paddingTop: 60 },
  emptyText:  { fontSize: 14, fontFamily: 'Inter_400Regular', color: '#888' },
});
