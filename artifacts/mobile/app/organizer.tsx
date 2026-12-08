import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  getListPersonalRecordsQueryKey,
  useCreatePersonalRecord,
  useDeletePersonalRecord,
  useListPersonalRecords,
  useUpdatePersonalRecord,
  type PersonalRecord,
  type PersonalRecordInput,
  type PersonalRecordKind,
  type PersonalRecordUpdate,
} from '@workspace/api-client-react';
import { useApp } from '@/context/AppContext';
import { useColors } from '@/hooks/useColors';
import { formatDateBR, toLocalDateKey } from '@/utils/locale';

const RECORD_KINDS: { kind: PersonalRecordKind; label: string; icon: string }[] = [
  { kind: 'task', label: 'Tarefa', icon: 'checkbox-outline' },
  { kind: 'project', label: 'Projeto', icon: 'folder-outline' },
  { kind: 'event', label: 'Agenda', icon: 'calendar-outline' },
  { kind: 'discipline', label: 'Disciplina', icon: 'school-outline' },
  { kind: 'study', label: 'Estudo', icon: 'book-outline' },
  { kind: 'health', label: 'Saúde', icon: 'heart-outline' },
  { kind: 'memory', label: 'Memória', icon: 'bulb-outline' },
];

type RecordForm = {
  kind: PersonalRecordKind;
  title: string;
  description: string;
  date: string;
  category: string;
  parentId: string;
  goalId: string;
  habitId: string;
};

function emptyForm(kind: PersonalRecordKind = 'task'): RecordForm {
  return {
    kind,
    title: '',
    description: '',
    date: formatDateBR(toLocalDateKey()),
    category: '',
    parentId: '',
    goalId: '',
    habitId: '',
  };
}

function dateBRToISO(value: string): string | undefined | null {
  if (!value.trim()) return undefined;
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dayText, monthText, yearText] = match;
  const day = Number(dayText);
  const month = Number(monthText);
  const year = Number(yearText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;
  return `${yearText}-${monthText}-${dayText}`;
}

function kindLabel(kind: string): string {
  return RECORD_KINDS.find((item) => item.kind === kind)?.label ?? 'Registro';
}

export default function OrganizerScreen() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const { goals, habits } = useApp();
  const [filter, setFilter] = useState<PersonalRecordKind | 'all'>('all');
  const [query, setQuery] = useState('');
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<PersonalRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PersonalRecord | null>(null);
  const [form, setForm] = useState<RecordForm>(emptyForm());
  const [formError, setFormError] = useState('');
  const recordsQuery = useListPersonalRecords({
    q: query.trim() || undefined,
    kind: filter === 'all' ? undefined : filter,
  });
  const records = recordsQuery.data?.records ?? [];
  const invalidateRecords = () => {
    void queryClient.invalidateQueries({ queryKey: getListPersonalRecordsQueryKey() });
  };
  const createMutation = useCreatePersonalRecord({
    mutation: { onSuccess: invalidateRecords },
  });
  const updateMutation = useUpdatePersonalRecord({
    mutation: { onSuccess: invalidateRecords },
  });
  const deleteMutation = useDeletePersonalRecord({
    mutation: { onSuccess: invalidateRecords },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setFormVisible(true);
  };

  const openEdit = (record: PersonalRecord) => {
    setEditing(record);
    setForm({
      kind: record.kind,
      title: record.title,
      description: record.description ?? '',
      date: record.date ? formatDateBR(record.date) : '',
      category: record.category ?? '',
      parentId: record.parentId ?? '',
      goalId: record.goalId ?? '',
      habitId: record.habitId ?? '',
    });
    setFormError('');
    setFormVisible(true);
  };

  const saveRecord = async () => {
    const title = form.title.trim();
    if (!title) {
      setFormError('Informe um título para continuar.');
      return;
    }
    const date = dateBRToISO(form.date);
    if (date === null) {
      setFormError('Use uma data válida no formato DD/MM/AAAA.');
      return;
    }

    const commonBody = {
      kind: form.kind,
      title,
      description: form.description.trim(),
      status: editing?.status ?? 'open',
      parentId: form.parentId,
      goalId: form.goalId,
      habitId: form.habitId,
      category: form.category.trim(),
    };
    try {
      if (editing) {
        const body: PersonalRecordUpdate = {
          ...commonBody,
          date: date ?? null,
        };
        await updateMutation.mutateAsync({ id: editing.id, data: body });
      } else {
        const body: PersonalRecordInput = {
          ...commonBody,
          ...(date ? { date } : {}),
        };
        await createMutation.mutateAsync({ data: body });
      }
      setFormVisible(false);
      setEditing(null);
      setFormError('');
    } catch {
      // O estado e a mensagem ficam visíveis no próprio formulário.
    }
  };

  const toggleStatus = async (record: PersonalRecord) => {
    try {
      await updateMutation.mutateAsync({
        id: record.id,
        data: { status: record.status === 'done' ? 'open' : 'done' },
      });
    } catch {
      // A lista continua intacta quando o servidor rejeita a atualização.
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync({ id: deleteTarget.id });
      setDeleteTarget(null);
    } catch {
      setDeleteTarget(null);
    }
  };

  const parentOptions = form.kind === 'task'
    ? records.filter((record) => record.kind === 'project' && record.id !== editing?.id)
    : form.kind === 'study'
      ? records.filter((record) => record.kind === 'discipline' && record.id !== editing?.id)
      : [];
  const formBusy = createMutation.isPending || updateMutation.isPending;

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Organização pessoal',
          headerBackTitle: 'Voltar',
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { color: colors.foreground },
          headerTintColor: colors.primary,
        }}
      />
      <View style={[s.root, { backgroundColor: colors.background }]}>
        <View style={s.top}>
          <Text style={[s.intro, { color: colors.mutedForeground }]}>
            Tarefas, projetos, agenda, estudos, saúde e memórias ficam salvos na sua conta.
          </Text>
          <View style={[s.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Ionicons name="search-outline" size={18} color={colors.mutedForeground} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Pesquisar registros..."
              placeholderTextColor={colors.mutedForeground}
              style={[s.searchInput, { color: colors.foreground }]}
              returnKeyType="search"
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Limpar pesquisa">
                <Ionicons name="close-circle" size={18} color={colors.mutedForeground} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.filters}
        >
          {([{ kind: 'all', label: 'Todos' }, ...RECORD_KINDS] as const).map((item) => {
            const selected = filter === item.kind;
            return (
              <TouchableOpacity
                key={item.kind}
                onPress={() => setFilter(item.kind)}
                style={[s.filterChip, { backgroundColor: selected ? colors.primary : colors.muted }]}
              >
                <Text style={[s.filterText, { color: selected ? colors.primaryForeground : colors.mutedForeground }]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <FlatList
          data={records}
          keyExtractor={(record) => record.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          refreshing={recordsQuery.isFetching}
          onRefresh={() => void recordsQuery.refetch()}
          ListEmptyComponent={
            recordsQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 48 }} />
            ) : (
              <View style={s.empty}>
                <Ionicons name="file-tray-outline" size={42} color={colors.mutedForeground} />
                <Text style={[s.emptyTitle, { color: colors.foreground }]}>
                  {recordsQuery.isError ? 'Não foi possível carregar seus registros' : 'Nenhum registro encontrado'}
                </Text>
                <Text style={[s.emptyHint, { color: colors.mutedForeground }]}>
                  {recordsQuery.isError
                    ? 'Verifique sua conexão e tente novamente.'
                    : 'Crie seu primeiro registro para organizar sua rotina.'}
                </Text>
              </View>
            )
          }
          renderItem={({ item }) => {
            const kind = RECORD_KINDS.find((entry) => entry.kind === item.kind);
            const relatedParent = records.find((record) => record.id === item.parentId);
            const relatedGoal = goals.find((goal) => goal.id === item.goalId);
            const relatedHabit = habits.find((habit) => habit.id === item.habitId);
            return (
              <View style={[s.recordCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={s.recordHeading}>
                  <View style={[s.recordIcon, { backgroundColor: colors.primary + '20' }]}>
                    <Ionicons name={(kind?.icon ?? 'document-outline') as any} size={18} color={colors.primary} />
                  </View>
                  <View style={s.recordTitleWrap}>
                    <Text style={[s.recordTitle, { color: colors.foreground }]} numberOfLines={2}>{item.title}</Text>
                    <Text style={[s.recordMeta, { color: colors.mutedForeground }]}>
                      {kindLabel(item.kind)}{item.date ? ` · ${formatDateBR(item.date)}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => openEdit(item)} accessibilityLabel={`Editar ${item.title}`} hitSlop={8}>
                    <Ionicons name="create-outline" size={20} color={colors.mutedForeground} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setDeleteTarget(item)} accessibilityLabel={`Excluir ${item.title}`} hitSlop={8}>
                    <Ionicons name="trash-outline" size={19} color={colors.destructive} />
                  </TouchableOpacity>
                </View>
                {!!item.description && (
                  <Text style={[s.recordDescription, { color: colors.mutedForeground }]} numberOfLines={3}>
                    {item.description}
                  </Text>
                )}
                <View style={s.badges}>
                  {!!item.category && <Text style={[s.badge, { backgroundColor: colors.muted, color: colors.mutedForeground }]}>{item.category}</Text>}
                  {!!relatedParent && <Text style={[s.badge, { backgroundColor: colors.muted, color: colors.mutedForeground }]}>{kindLabel(relatedParent.kind)}: {relatedParent.title}</Text>}
                  {!!relatedGoal && <Text style={[s.badge, { backgroundColor: colors.muted, color: colors.mutedForeground }]}>Meta: {relatedGoal.title}</Text>}
                  {!!relatedHabit && <Text style={[s.badge, { backgroundColor: colors.muted, color: colors.mutedForeground }]}>Hábito: {relatedHabit.name}</Text>}
                </View>
                {(item.kind === 'task' || item.kind === 'event') && (
                  <TouchableOpacity
                    onPress={() => void toggleStatus(item)}
                    disabled={updateMutation.isPending}
                    style={[s.completeButton, { borderColor: item.status === 'done' ? colors.success : colors.border }]}
                  >
                    <Ionicons
                      name={item.status === 'done' ? 'checkmark-circle' : 'ellipse-outline'}
                      size={16}
                      color={item.status === 'done' ? colors.success : colors.mutedForeground}
                    />
                    <Text style={[s.completeText, { color: item.status === 'done' ? colors.success : colors.mutedForeground }]}>
                      {item.status === 'done' ? 'Concluído' : 'Marcar como concluído'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
        />

        <TouchableOpacity
          onPress={openCreate}
          style={[s.fab, { backgroundColor: colors.primary }]}
          accessibilityRole="button"
          accessibilityLabel="Criar registro"
        >
          <Ionicons name="add" size={24} color={colors.primaryForeground} />
          <Text style={[s.fabText, { color: colors.primaryForeground }]}>Novo registro</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={formVisible} transparent animationType="slide" onRequestClose={() => setFormVisible(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={s.modalOverlay}
        >
          <View style={[s.formSheet, { backgroundColor: colors.background }]}>
            <View style={s.modalHeader}>
              <Text style={[s.modalTitle, { color: colors.foreground }]}>{editing ? 'Editar registro' : 'Novo registro'}</Text>
              <TouchableOpacity onPress={() => setFormVisible(false)} accessibilityLabel="Fechar formulário">
                <Ionicons name="close" size={24} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={s.formContent} keyboardShouldPersistTaps="handled">
              <Text style={[s.fieldLabel, { color: colors.foreground }]}>Tipo</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.kindChips}>
                {RECORD_KINDS.map((item) => (
                  <TouchableOpacity
                    key={item.kind}
                    onPress={() => setForm((current) => ({ ...current, kind: item.kind, parentId: '' }))}
                    style={[s.filterChip, { backgroundColor: form.kind === item.kind ? colors.primary : colors.muted }]}
                  >
                    <Text style={[s.filterText, { color: form.kind === item.kind ? colors.primaryForeground : colors.mutedForeground }]}>{item.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Field label="Título" value={form.title} onChange={(title) => setForm((current) => ({ ...current, title }))} placeholder="Ex.: Revisar o planejamento semanal" colors={colors} />
              <Field label="Detalhes" value={form.description} onChange={(description) => setForm((current) => ({ ...current, description }))} placeholder="Anotações ou informações adicionais" colors={colors} multiline />
              <View style={s.fieldRow}>
                <View style={{ flex: 1 }}>
                  <Field label="Data" value={form.date} onChange={(date) => setForm((current) => ({ ...current, date }))} placeholder="DD/MM/AAAA" colors={colors} keyboardType="numbers-and-punctuation" />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Categoria" value={form.category} onChange={(category) => setForm((current) => ({ ...current, category }))} placeholder="Opcional" colors={colors} />
                </View>
              </View>
              {parentOptions.length > 0 && (
                <ChoiceField
                  label={form.kind === 'task' ? 'Projeto relacionado' : 'Disciplina relacionada'}
                  selected={form.parentId}
                  options={parentOptions.map((record) => ({ id: record.id, label: record.title }))}
                  onChange={(parentId) => setForm((current) => ({ ...current, parentId }))}
                  colors={colors}
                />
              )}
              {(form.kind === 'project' || form.kind === 'task') && goals.length > 0 && (
                <ChoiceField
                  label="Meta relacionada"
                  selected={form.goalId}
                  options={goals.map((goal) => ({ id: goal.id, label: goal.title }))}
                  onChange={(goalId) => setForm((current) => ({ ...current, goalId }))}
                  colors={colors}
                />
              )}
              {(form.kind === 'task' || form.kind === 'health') && habits.length > 0 && (
                <ChoiceField
                  label="Hábito relacionado"
                  selected={form.habitId}
                  options={habits.map((habit) => ({ id: habit.id, label: habit.name }))}
                  onChange={(habitId) => setForm((current) => ({ ...current, habitId }))}
                  colors={colors}
                />
              )}
              {(formError || createMutation.isError || updateMutation.isError) && (
                <Text style={[s.formError, { color: colors.destructive }]}>
                  {formError || 'Não foi possível salvar. Confira os campos e tente novamente.'}
                </Text>
              )}
              <TouchableOpacity
                onPress={() => void saveRecord()}
                disabled={formBusy || !form.title.trim()}
                style={[s.saveButton, { backgroundColor: formBusy ? colors.muted : colors.primary }]}
              >
                {formBusy
                  ? <ActivityIndicator color={colors.primaryForeground} />
                  : <Text style={[s.saveText, { color: colors.primaryForeground }]}>Salvar registro</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={Boolean(deleteTarget)} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}>
        <View style={s.confirmOverlay}>
          <View style={[s.confirmCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[s.modalTitle, { color: colors.foreground }]}>Excluir registro?</Text>
            <Text style={[s.confirmText, { color: colors.mutedForeground }]}>
              {deleteTarget?.kind === 'project'
                ? 'As tarefas continuarão salvas, mas deixarão de estar vinculadas a este projeto.'
                : `“${deleteTarget?.title ?? ''}” será removido da sua conta.`}
            </Text>
            <View style={s.confirmActions}>
              <TouchableOpacity onPress={() => setDeleteTarget(null)} style={[s.actionButton, { backgroundColor: colors.muted }]}>
                <Text style={[s.actionText, { color: colors.foreground }]}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void confirmDelete()} disabled={deleteMutation.isPending} style={[s.actionButton, { backgroundColor: colors.destructive }]}>
                <Text style={[s.actionText, { color: '#fff' }]}>{deleteMutation.isPending ? 'Excluindo…' : 'Excluir'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  colors,
  multiline = false,
  keyboardType = 'default',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  colors: ReturnType<typeof useColors>;
  multiline?: boolean;
  keyboardType?: 'default' | 'numbers-and-punctuation' | 'decimal-pad';
}) {
  return (
    <View style={s.field}>
      <Text style={[s.fieldLabel, { color: colors.foreground }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        keyboardType={keyboardType}
        multiline={multiline}
        maxLength={multiline ? 5000 : 160}
        style={[
          s.fieldInput,
          multiline && s.multiline,
          { color: colors.foreground, backgroundColor: colors.card, borderColor: colors.border },
        ]}
      />
    </View>
  );
}

function ChoiceField({
  label,
  selected,
  options,
  onChange,
  colors,
}: {
  label: string;
  selected: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={s.field}>
      <Text style={[s.fieldLabel, { color: colors.foreground }]}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.kindChips}>
        {[{ id: '', label: 'Sem vínculo' }, ...options].map((option) => (
          <TouchableOpacity
            key={option.id || 'none'}
            onPress={() => onChange(option.id)}
            style={[s.filterChip, { backgroundColor: selected === option.id ? colors.primary : colors.muted }]}
          >
            <Text numberOfLines={1} style={[s.filterText, { color: selected === option.id ? colors.primaryForeground : colors.mutedForeground }]}>
              {option.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  top: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
  intro: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  searchInput: { flex: 1, fontSize: 14, fontFamily: 'Inter_400Regular' },
  filters: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  filterChip: { borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8 },
  filterText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  list: { paddingHorizontal: 16, paddingBottom: 100, flexGrow: 1 },
  empty: { alignItems: 'center', paddingTop: 52, gap: 10 },
  emptyTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', textAlign: 'center' },
  emptyHint: { fontSize: 13, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 20, maxWidth: 280 },
  recordCard: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 10, gap: 10 },
  recordHeading: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  recordIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  recordTitleWrap: { flex: 1, gap: 2 },
  recordTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold', lineHeight: 19 },
  recordMeta: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  recordDescription: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, fontSize: 10, fontFamily: 'Inter_500Medium' },
  completeButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 6 },
  completeText: { fontSize: 11, fontFamily: 'Inter_500Medium' },
  fab: { position: 'absolute', right: 18, bottom: 18, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', gap: 8, elevation: 4 },
  fabText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' },
  formSheet: { maxHeight: '94%', borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#3A3A45' },
  modalTitle: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  formContent: { paddingHorizontal: 18, paddingBottom: 30, gap: 12 },
  kindChips: { gap: 8, paddingVertical: 3 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  fieldInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, fontFamily: 'Inter_400Regular' },
  multiline: { minHeight: 82, textAlignVertical: 'top' },
  fieldRow: { flexDirection: 'row', gap: 10 },
  formError: { fontSize: 12, fontFamily: 'Inter_500Medium' },
  saveButton: { minHeight: 46, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  saveText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  confirmOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 22, backgroundColor: '#0009' },
  confirmCard: { width: '100%', maxWidth: 420, borderRadius: 18, borderWidth: 1, padding: 18, gap: 12 },
  confirmText: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 20 },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  actionButton: { minWidth: 96, alignItems: 'center', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  actionText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
});
