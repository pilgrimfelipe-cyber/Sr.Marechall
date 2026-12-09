import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Modal,
  TextInput,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useColors } from '@/hooks/useColors';
import { useApp, Habit, Goal, HabitColorKey, GoalCategory, generateId } from '@/context/AppContext';
import { ProgressRing } from '@/components/ProgressRing';
import { EvidenceModal } from '@/components/EvidenceModal';
import { MarechalImage } from '@/components/MarechalImage';

// ─── Paleta Gamer Discipline UI (hex diretos — os tokens ainda não
// existem em constants/colors.ts) ────────────────────────────────────────────
const GAMER = {
  pink: '#FF5E7E',
  violet: '#6C5CE7',
  cyan: '#00D2FF',
  green: '#10B981',
  gold: '#F5B841',
} as const;

// ─── Ícones e cores disponíveis ───────────────────────────────────────────────

const HABIT_ICONS = [
  'sunny-outline','book-outline','barbell-outline','water-outline','moon-outline',
  'leaf-outline','musical-notes-outline','heart-outline','pencil-outline','walk-outline',
  'nutrition-outline','medkit-outline','bicycle-outline','flower-outline','school-outline',
];

const HABIT_COLORS: { key: HabitColorKey; label: string }[] = [
  { key: 'primary', label: 'Violeta' },
  { key: 'accent', label: 'Ciano' },
  { key: 'success', label: 'Verde' },
  { key: 'warning', label: 'Âmbar' },
  { key: 'destructive', label: 'Vermelho' },
];

const GOAL_CATEGORIES: { key: GoalCategory; label: string }[] = [
  { key: 'personal', label: 'Pessoal' },
  { key: 'professional', label: 'Profissional' },
  { key: 'health', label: 'Saúde' },
  { key: 'academic', label: 'Acadêmico' },
];

const CATEGORY_LABELS: Record<GoalCategory, string> = {
  personal: 'Pessoal',
  professional: 'Profissional',
  health: 'Saúde',
  academic: 'Acadêmico',
};

function getHabitColor(colorKey: string, colors: ReturnType<typeof useColors>): string {
  return ({
    primary: colors.primary,
    accent: colors.accent,
    success: colors.success,
    warning: colors.warning,
    destructive: colors.destructive,
  } as Record<string, string>)[colorKey] ?? colors.primary;
}

// ─── Tela ─────────────────────────────────────────────────────────────────────

export default function HabitsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { habits, goals, profile, addHabit, toggleHabitToday, deleteHabit, addGoal, updateGoalProgress, completeGoal, deleteGoal, isHabitCompletedToday, getLevel, getTotalXP, getComodoroStats, getAchievements } = useApp();

  const [tab, setTab] = useState<'habits' | 'goals'>('habits');
  const [showAddHabit, setShowAddHabit] = useState(false);
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [evidenceHabit, setEvidenceHabit] = useState<Habit | null>(null);
  // Celebração: ao completar um hábito, o Marechal bate continência.
  const [celebratedHabit, setCelebratedHabit] = useState<string | null>(null);

  // Permite abrir direto na aba Metas (ex.: botão "Adicionar primeira
  // meta" da home): router.push({ pathname: '/(tabs)/habits', params: { tab: 'goals' } }).
  // E abrir direto o modal de novo hábito/meta (ex.: botões dos Relatórios):
  // router.push('/(tabs)/habits?add=habit') ou '?add=goal'.
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string; add?: string }>();
  const addParamConsumedRef = useRef<string | null>(null);
  useEffect(() => {
    if (params.tab === 'goals') setTab('goals');
  }, [params.tab]);
  useEffect(() => {
    if (!params.add) { addParamConsumedRef.current = null; return; }
    if (addParamConsumedRef.current === params.add) return;
    addParamConsumedRef.current = params.add;
    if (params.add === 'goal') { setTab('goals'); setShowAddGoal(true); }
    else if (params.add === 'habit') { setTab('habits'); setShowAddHabit(true); }
    router.setParams({ add: undefined });
  }, [params.add, router]);

  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const activeGoals = goals.filter((g) => !g.completed);
  const completedGoals = goals.filter((g) => g.completed);
  // Dados reais do perfil para o banner: nível e XP totais, dias limpos
  // seguidos do Comodoro e conquistas desbloqueadas. O app não tem
  // ranking/placar — a 3ª coluna mostra o Nível, que é dado real.
  const level = getLevel();
  const xp = getTotalXP();
  const cleanDays = getComodoroStats().currentStreak;
  const maxStreak = Math.max(...habits.map((h) => h.streak), 0);
  const unlockedAchievements = getAchievements().filter((a) => a.unlocked).length;

  const handleFAB = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (tab === 'habits') setShowAddHabit(true);
    else setShowAddGoal(true);
  };

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      {/* Banner de perfil — gradiente Gamer, nome, badges e estatísticas.
          O Marechal sobrepõe a borda inferior do banner (popOut) com
          flutuação contínua: dá joia quando todos os hábitos de hoje
          estão completos, senão sorri. */}
      <LinearGradient
        colors={[GAMER.pink, GAMER.violet, GAMER.cyan]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[s.banner, { paddingTop: topPad + 14 }]}
      >
        <Text style={s.bannerTitle}>Hábitos e Metas</Text>
        <Text style={s.bannerSub}>{profile.name} • Nível {level} • {xp} XP</Text>
        <View style={s.pills}>
          <View style={s.pill}>
            <Ionicons name="star" size={12} color={GAMER.gold} />
            <Text style={s.pillText}>Nível {level}</Text>
          </View>
          <View style={s.pill}>
            <Ionicons name="flame" size={12} color={GAMER.gold} />
            <Text style={s.pillText}>{maxStreak}d de sequência</Text>
          </View>
          <View style={s.pill}>
            <Ionicons name="trophy" size={12} color={GAMER.gold} />
            <Text style={s.pillText}>{unlockedAchievements} conquistas</Text>
          </View>
        </View>
        <View style={s.statsRow}>
          <View style={s.stat}>
            <Text style={s.statValue}>{cleanDays}</Text>
            <Text style={s.statLabel}>Dias Limpos</Text>
          </View>
          <View style={s.statDiv} />
          <View style={s.stat}>
            <Text style={s.statValue}>{xp}</Text>
            <Text style={s.statLabel}>XP Total</Text>
          </View>
          <View style={s.statDiv} />
          <View style={s.stat}>
            <Text style={s.statValue}>{level}</Text>
            <Text style={s.statLabel}>Nível</Text>
          </View>
        </View>
      </LinearGradient>
      <View style={s.mascotRow}>
        <MarechalImage
          pose={habits.length > 0 && habits.every((h) => isHabitCompletedToday(h)) ? 'joia' : 'sorrindo'}
          size={88}
          popOut
        />
      </View>

      <View style={[s.segmented, { backgroundColor: colors.muted, marginHorizontal: 20 }]}>
        {(['habits', 'goals'] as const).map((t) => (
          <TouchableOpacity
            key={t}
            style={[s.seg, tab === t && { backgroundColor: colors.primary }]}
            onPress={() => setTab(t)}
            activeOpacity={0.8}
          >
            <Text style={[s.segText, { color: tab === t ? colors.primaryForeground : colors.mutedForeground }]}>
              {t === 'habits' ? `Hábitos (${habits.length})` : `Metas (${activeGoals.length})`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Conteúdo */}
      {tab === 'habits' ? (
        <FlatList
          data={habits}
          keyExtractor={(h) => h.id}
          renderItem={({ item }) => (
            <HabitItem
              habit={item}
              completed={isHabitCompletedToday(item)}
              color={getHabitColor(item.colorKey, colors)}
              colors={colors}
              onToggle={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                const wasCompleted = isHabitCompletedToday(item);
                toggleHabitToday(item.id);
                if (!wasCompleted) {
                  setCelebratedHabit(item.name);
                  setEvidenceHabit(item);
                }
              }}
              onEvidence={() => setEvidenceHabit(item)}
              onDelete={() => {
                Alert.alert('Excluir Hábito', `Remover "${item.name}"?`, [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Excluir', style: 'destructive', onPress: () => deleteHabit(item.id) },
                ]);
              }}
            />
          )}
          contentContainerStyle={[s.list, habits.length === 0 && s.listCenter]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState icon="checkmark-circle-outline" text="Nenhum hábito ainda. Adicione seu primeiro hábito abaixo." colors={colors} />
          }
        />
      ) : (
        <FlatList
          data={[...activeGoals, ...completedGoals]}
          keyExtractor={(g) => g.id}
          renderItem={({ item }) => (
            <GoalItem
              goal={item}
              colors={colors}
              onUpdate={(p) => updateGoalProgress(item.id, p)}
              onComplete={() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                completeGoal(item.id);
              }}
              onDelete={() => {
                Alert.alert('Excluir Meta', `Remover "${item.title}"?`, [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Excluir', style: 'destructive', onPress: () => deleteGoal(item.id) },
                ]);
              }}
            />
          )}
          contentContainerStyle={[s.list, goals.length === 0 && s.listCenter]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState icon="flag-outline" text="Nenhuma meta ainda. Defina sua primeira meta abaixo." colors={colors} />
          }
        />
      )}

      {/* Botão de ação flutuante */}
      <TouchableOpacity
        style={[s.fab, { backgroundColor: colors.primary, bottom: Platform.OS === 'web' ? 100 : insets.bottom + 90 }]}
        onPress={handleFAB}
        activeOpacity={0.85}
      >
        <Ionicons name="add" size={28} color={colors.primaryForeground} />
      </TouchableOpacity>

      {/* Modal de adicionar hábito */}
      <AddHabitModal
        visible={showAddHabit}
        colors={colors}
        onClose={() => setShowAddHabit(false)}
        onAdd={(h) => {
          addHabit(h);
          setShowAddHabit(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }}
      />

      {/* Modal de adicionar meta */}
      <AddGoalModal
        visible={showAddGoal}
        colors={colors}
        onClose={() => setShowAddGoal(false)}
        onAdd={(g) => {
          addGoal(g);
          setShowAddGoal(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }}
      />
      <EvidenceModal
        visible={evidenceHabit !== null}
        habit={evidenceHabit}
        onClose={() => setEvidenceHabit(null)}
      />

      {/* Celebração de hábito completo — o Marechal bate continência. */}
      <Modal visible={celebratedHabit !== null} transparent animationType="fade" onRequestClose={() => setCelebratedHabit(null)}>
        <View style={mod.overlay}>
          <View style={[mod.sheet, { backgroundColor: colors.card, alignItems: 'center' }]}>
            <MarechalImage pose="novoContinencia" size={170} />
            <Text style={[mod.title, { color: colors.foreground, textAlign: 'center' }]}>Hábito completo!</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 14, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 20 }}>
              Você completou “{celebratedHabit}”. O Marechal bate continência para você.
            </Text>
            <TouchableOpacity
              style={[mod.btn, { backgroundColor: colors.primary, alignSelf: 'stretch' }]}
              onPress={() => setCelebratedHabit(null)}
              activeOpacity={0.85}
            >
              <Text style={[mod.btnText, { color: colors.primaryForeground }]}>Continuar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ─── HabitItem ────────────────────────────────────────────────────────────────

function HabitItem({
  habit, completed, color, colors, onToggle, onDelete, onEvidence,
}: {
  habit: Habit; completed: boolean; color: string; colors: ReturnType<typeof useColors>; onToggle: () => void; onDelete: () => void; onEvidence: () => void;
}) {
  return (
    <View style={[item.row, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[item.iconBox, { backgroundColor: color + '20' }]}>
        <Ionicons name={habit.icon as any} size={20} color={color} />
      </View>
      <View style={item.info}>
        <Text style={[item.name, { color: completed ? colors.mutedForeground : colors.foreground, textDecorationLine: completed ? 'line-through' : 'none' }]} numberOfLines={1}>
          {habit.name}
        </Text>
        <View style={item.meta}>
          <Text style={[item.freq, { color: colors.mutedForeground }]}>
            {habit.frequency === 'daily' ? 'diário' : 'semanal'}
          </Text>
          {habit.streak > 0 && (
            <View style={[item.streak, { backgroundColor: color + '18' }]}>
              <Ionicons name="flame" size={11} color={color} />
              <Text style={[item.streakNum, { color }]}>{habit.streak}d</Text>
            </View>
          )}
        </View>
      </View>
      {/* XP do hábito à direita: 10 XP por dia concluído, a mesma
          conta que forma o XP total do perfil. */}
      <View style={item.xp}>
        <Text style={item.xpText}>+{habit.completedDates.length * 10} XP</Text>
      </View>
      <TouchableOpacity onPress={onDelete} hitSlop={8} style={item.del}>
        <Ionicons name="trash-outline" size={17} color={colors.mutedForeground} />
      </TouchableOpacity>
      <TouchableOpacity onPress={onEvidence} hitSlop={8} style={item.del} accessibilityRole="button" accessibilityLabel={`Anexar evidência a ${habit.name}`}>
        <Ionicons name="attach-outline" size={18} color={colors.primary} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onToggle}
        style={[item.check, { borderColor: completed ? color : colors.border, backgroundColor: completed ? color : 'transparent' }]}
        activeOpacity={0.7}
      >
        {completed && <Ionicons name="checkmark" size={14} color="#fff" />}
      </TouchableOpacity>
    </View>
  );
}

// ─── GoalItem ─────────────────────────────────────────────────────────────────

function GoalItem({
  goal, colors, onUpdate, onComplete, onDelete,
}: {
  goal: Goal; colors: ReturnType<typeof useColors>; onUpdate: (p: number) => void; onComplete: () => void; onDelete: () => void;
}) {
  return (
    <View style={[goal_.card, { backgroundColor: colors.card, borderColor: goal.completed ? colors.border : colors.primary + '40' }]}>
      <View style={goal_.top}>
        <ProgressRing size={48} progress={goal.progress} color={goal.completed ? colors.mutedForeground : colors.primary} trackColor={colors.muted} strokeWidth={5}>
          <Text style={[goal_.pct, { color: goal.completed ? colors.mutedForeground : colors.primary }]}>{goal.progress}%</Text>
        </ProgressRing>
        <View style={goal_.info}>
          <Text style={[goal_.title, { color: goal.completed ? colors.mutedForeground : colors.foreground, textDecorationLine: goal.completed ? 'line-through' : 'none' }]} numberOfLines={2}>
            {goal.title}
          </Text>
          {goal.description ? <Text style={[goal_.desc, { color: colors.mutedForeground }]} numberOfLines={1}>{goal.description}</Text> : null}
          <View style={[goal_.badge, { backgroundColor: colors.muted }]}>
            <Text style={[goal_.badgeText, { color: colors.mutedForeground }]}>
              {CATEGORY_LABELS[goal.category as GoalCategory] ?? goal.category}
            </Text>
          </View>
        </View>
        <TouchableOpacity onPress={onDelete} hitSlop={8}>
          <Ionicons name="trash-outline" size={17} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>

      {!goal.completed && (
        <View style={goal_.actions}>
          {[25, 50, 75, 100].map((p) => (
            <TouchableOpacity
              key={p}
              style={[goal_.progBtn, { backgroundColor: goal.progress >= p ? colors.primary : colors.muted }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                if (p === 100) onComplete();
                else onUpdate(p);
              }}
              activeOpacity={0.7}
            >
              <Text style={[goal_.progBtnText, { color: goal.progress >= p ? colors.primaryForeground : colors.mutedForeground }]}>
                {p}%
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

// ─── Modais ───────────────────────────────────────────────────────────────────

function AddHabitModal({
  visible, colors, onClose, onAdd,
}: {
  visible: boolean; colors: ReturnType<typeof useColors>; onClose: () => void;
  onAdd: (h: Omit<import('@/context/AppContext').Habit, 'id' | 'streak' | 'completedDates'>) => void;
}) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState(HABIT_ICONS[0]);
  const [colorKey, setColorKey] = useState<HabitColorKey>('primary');

  function getHC(k: string): string {
    return ({ primary: colors.primary, accent: colors.accent, success: colors.success, warning: colors.warning, destructive: colors.destructive } as Record<string, string>)[k] ?? colors.primary;
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={mod.overlay}>
        <View style={[mod.sheet, { backgroundColor: colors.card }]}>
          <View style={mod.handle} />
          <Text style={[mod.title, { color: colors.foreground }]}>Novo Hábito</Text>

          <TextInput
            style={[mod.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            placeholder="Nome do hábito"
            placeholderTextColor={colors.mutedForeground}
            value={name}
            onChangeText={setName}
            autoFocus
            maxLength={60}
          />

          <Text style={[mod.label, { color: colors.mutedForeground }]}>Ícone</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={mod.iconRow}>
            {HABIT_ICONS.map((ic) => (
              <TouchableOpacity
                key={ic}
                style={[mod.iconBtn, { backgroundColor: icon === ic ? colors.primary + '20' : colors.muted, borderColor: icon === ic ? colors.primary : 'transparent', borderWidth: 2 }]}
                onPress={() => setIcon(ic)}
              >
                <Ionicons name={ic as any} size={22} color={icon === ic ? colors.primary : colors.mutedForeground} />
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={[mod.label, { color: colors.mutedForeground }]}>Cor</Text>
          <View style={mod.colorRow}>
            {HABIT_COLORS.map(({ key }) => (
              <TouchableOpacity
                key={key}
                style={[mod.colorDot, { backgroundColor: getHC(key), borderWidth: colorKey === key ? 3 : 0, borderColor: '#fff' }]}
                onPress={() => setColorKey(key)}
              />
            ))}
          </View>

          <View style={mod.btnRow}>
            <TouchableOpacity style={[mod.btn, { backgroundColor: colors.muted }]} onPress={onClose}>
              <Text style={[mod.btnText, { color: colors.mutedForeground }]}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[mod.btn, { backgroundColor: name.trim() ? colors.primary : colors.muted }]}
              onPress={() => name.trim() && onAdd({ name: name.trim(), icon, colorKey, frequency: 'daily' })}
            >
              <Text style={[mod.btnText, { color: name.trim() ? colors.primaryForeground : colors.mutedForeground }]}>Adicionar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function AddGoalModal({
  visible, colors, onClose, onAdd,
}: {
  visible: boolean; colors: ReturnType<typeof useColors>; onClose: () => void;
  onAdd: (g: Omit<Goal, 'id' | 'completed' | 'createdAt'>) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<GoalCategory>('personal');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={mod.overlay}>
        <View style={[mod.sheet, { backgroundColor: colors.card }]}>
          <View style={mod.handle} />
          <Text style={[mod.title, { color: colors.foreground }]}>Nova Meta</Text>

          <TextInput
            style={[mod.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            placeholder="Título da meta"
            placeholderTextColor={colors.mutedForeground}
            value={title}
            onChangeText={setTitle}
            autoFocus
            maxLength={80}
          />
          <TextInput
            style={[mod.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            placeholder="Descrição (opcional)"
            placeholderTextColor={colors.mutedForeground}
            value={description}
            onChangeText={setDescription}
            maxLength={200}
          />

          <Text style={[mod.label, { color: colors.mutedForeground }]}>Categoria</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={mod.iconRow}>
            {GOAL_CATEGORIES.map(({ key, label }) => (
              <TouchableOpacity
                key={key}
                style={[mod.catBtn, { backgroundColor: category === key ? colors.primary : colors.muted }]}
                onPress={() => setCategory(key)}
              >
                <Text style={[mod.catText, { color: category === key ? colors.primaryForeground : colors.mutedForeground }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={mod.btnRow}>
            <TouchableOpacity style={[mod.btn, { backgroundColor: colors.muted }]} onPress={onClose}>
              <Text style={[mod.btnText, { color: colors.mutedForeground }]}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[mod.btn, { backgroundColor: title.trim() ? colors.primary : colors.muted }]}
              onPress={() => title.trim() && onAdd({ title: title.trim(), description, category, progress: 0, deadline: '' })}
            >
              <Text style={[mod.btnText, { color: title.trim() ? colors.primaryForeground : colors.mutedForeground }]}>Adicionar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function EmptyState({ icon, text, colors }: { icon: string; text: string; colors: ReturnType<typeof useColors> }) {
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingTop: 60 }}>
      <Ionicons name={icon as any} size={48} color={colors.mutedForeground} />
      <Text style={{ color: colors.mutedForeground, fontSize: 15, fontFamily: 'Inter_400Regular', textAlign: 'center', paddingHorizontal: 32 }}>{text}</Text>
    </View>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: { flex: 1 },
  banner: { paddingHorizontal: 20, paddingBottom: 64, gap: 10 },
  bannerTitle: { fontSize: 26, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  bannerSub: { fontSize: 14, fontFamily: 'Inter_500Medium', color: 'rgba(255,255,255,0.85)' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(13,16,33,0.35)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  pillText: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: '#FFFFFF' },
  statsRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(13,16,33,0.35)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 16, paddingVertical: 12, marginTop: 4 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statDiv: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.25)' },
  statValue: { fontSize: 20, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  statLabel: { fontSize: 11, fontFamily: 'Inter_500Medium', color: 'rgba(255,255,255,0.8)' },
  mascotRow: { alignItems: 'center', marginBottom: 10 },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 3, gap: 3, marginBottom: 12 },
  seg: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  segText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  list: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 120 },
  listCenter: { flexGrow: 1 },
  fab: { position: 'absolute', right: 20, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', elevation: 4 },
});

const item = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 10, gap: 12 },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  freq: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  streak: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 20, gap: 3 },
  streakNum: { fontSize: 11, fontFamily: 'Inter_600SemiBold' },
  xp: { backgroundColor: '#6C5CE720', borderWidth: 1, borderColor: '#6C5CE740', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20 },
  xpText: { fontSize: 11, fontFamily: 'Inter_700Bold', color: '#6C5CE7' },
  del: { padding: 4 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});

const goal_ = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 12, gap: 12 },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  info: { flex: 1, gap: 5 },
  title: { fontSize: 15, fontFamily: 'Inter_600SemiBold', lineHeight: 22 },
  desc: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  badgeText: { fontSize: 11, fontFamily: 'Inter_500Medium' },
  pct: { fontSize: 11, fontFamily: 'Inter_700Bold' },
  actions: { flexDirection: 'row', gap: 8 },
  progBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  progBtnText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
});

const mod = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#00000088', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 40, gap: 14 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#ccc', alignSelf: 'center', marginBottom: 4 },
  title: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontFamily: 'Inter_400Regular' },
  label: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  iconRow: { marginHorizontal: -4 },
  iconBtn: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
  colorRow: { flexDirection: 'row', gap: 12 },
  colorDot: { width: 32, height: 32, borderRadius: 16 },
  catBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, marginHorizontal: 4 },
  catText: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  btnRow: { flexDirection: 'row', gap: 12, marginTop: 4 },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  btnText: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
});
