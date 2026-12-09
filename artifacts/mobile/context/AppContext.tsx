import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { shiftDateKey, toLocalDateKey } from '@/utils/locale';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type HabitFrequency = 'daily' | 'weekly';
export type GoalCategory = 'personal' | 'professional' | 'health' | 'academic';
export type MoodType = 'amazing' | 'good' | 'okay' | 'bad' | 'terrible';
export type HabitColorKey = 'primary' | 'accent' | 'success' | 'warning' | 'destructive';

export interface Habit {
  id: string;
  name: string;
  icon: string;
  colorKey: HabitColorKey;
  frequency: HabitFrequency;
  streak: number;
  completedDates: string[]; // 'YYYY-MM-DD'
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  category: GoalCategory;
  progress: number; // 0-100
  deadline: string;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
}

export interface JournalEntry {
  id: string;
  date: string; // 'YYYY-MM-DD'
  content: string;
  mood: MoodType;
  createdAt: string;
}

export interface UserProfile {
  name: string;
  photoUri?: string;
  emergencyPrayerEnabled?: boolean;
  aiContextSharingEnabled?: boolean;
  themeMode?: 'dark' | 'light' | 'system';
  accentColor?: 'violet' | 'blue' | 'cyan' | 'pink';
}

export interface HabitEvidence {
  id: string;
  habitId: string;
  date: string; // 'YYYY-MM-DD'
  photoUri?: string;
  fileUri?: string;
  fileName?: string;
  mimeType?: string;
  note?: string;
  createdAt: string;
}

export interface KnowledgeItem {
  id: string;
  title: string;
  content: string;
  type: 'nota' | 'link' | 'arquivo';
  url?: string;
  fileUri?: string;
  fileName?: string;
  mimeType?: string;
  tags: string[];
  createdAt: string;
}

export interface ProtectionSettings {
  enabled: boolean;
  filterContent: boolean;
  trustedContactName: string;
  trustedContactEmail: string;
}

export type ComodoroStatus = 'protected' | 'relapse';

export interface ComodoroSettings {
  trackedBehavior: string;
  minutesPerDayEstimate: number;
  shareSummaryWithAI: boolean;
}

export interface ComodoroEntry {
  date: string;
  status: ComodoroStatus;
  createdAt: string;
}

export interface ComodoroStats {
  protectedDays: number;
  currentStreak: number;
  bestStreak: number;
  protectedDaysThisWeek: number;
  estimatedMinutesRecovered: number;
}

export interface AchievementDef {
  id: string;
  icon: string;
  title: string;
  description: string;
  unlocked: boolean;
}

export interface TimelineEvent {
  id: string;
  date: string;
  type: 'goal' | 'streak' | 'achievement' | 'journal' | 'level' | 'evidence' | 'record';
  icon: string;
  title: string;
  description?: string;
}

// ─── Definições de conquistas ─────────────────────────────────────────────────

export const ACHIEVEMENT_DEFS: Omit<AchievementDef, 'unlocked'>[] = [
  { id: 'first_habit',  icon: 'checkmark-circle', title: 'Construtor de Hábitos', description: 'Adicione seu primeiro hábito' },
  { id: 'first_goal',   icon: 'flag',              title: 'Definidor de Metas',    description: 'Crie sua primeira meta' },
  { id: 'streak_2',     icon: 'flame',             title: 'Primeira Sequência',    description: 'Complete um hábito 2 dias seguidos' },
  { id: 'streak_7',     icon: 'flame',             title: '7 Dias Seguidos',       description: 'Mantenha um hábito por 7 dias' },
  { id: 'streak_30',    icon: 'trophy',            title: '30 Dias Seguidos',      description: 'Mantenha um hábito por 30 dias' },
  { id: 'streak_100',   icon: 'trophy',            title: '100 Dias Seguidos',     description: 'Mantenha um hábito por 100 dias' },
  { id: 'goal_done',    icon: 'checkmark-done',    title: 'Realizador',            description: 'Conclua sua primeira meta' },
  { id: 'journal_7',    icon: 'book',              title: 'Diário Fiel',           description: 'Escreva 7 entradas no diário' },
  { id: 'level_5',      icon: 'star',              title: 'Nível 5',               description: 'Alcance o nível 5' },
  { id: 'perfect_day',  icon: 'sunny',             title: 'Dia Perfeito',          description: 'Complete todos os hábitos em um dia' },
  { id: 'evidence_1',   icon: 'camera',            title: 'Evidenciador',          description: 'Adicione evidência a um hábito' },
  { id: 'knowledge_1',  icon: 'library',           title: 'Estudioso',             description: 'Adicione um item à base de conhecimento' },
  { id: 'protected_1',  icon: 'shield-checkmark',   title: 'Primeiro Dia Protegido', description: 'Registre seu primeiro dia protegido' },
  { id: 'protected_7',  icon: 'shield-checkmark',   title: '7 Dias Protegidos',      description: 'Registre 7 dias protegidos' },
  { id: 'protected_30', icon: 'shield-checkmark',   title: '30 Dias Protegidos',     description: 'Registre 30 dias protegidos' },
  { id: 'protected_100',icon: 'trophy',             title: '100 Dias Protegidos',    description: 'Registre 100 dias protegidos' },
];

// ─── Contexto ─────────────────────────────────────────────────────────────────

interface AppContextType {
  habits: Habit[];
  goals: Goal[];
  journalEntries: JournalEntry[];
  profile: UserProfile;
  habitEvidence: HabitEvidence[];
  knowledgeBase: KnowledgeItem[];
  protectionSettings: ProtectionSettings;
  comodoroSettings: ComodoroSettings;
  comodoroEntries: ComodoroEntry[];
  isLoading: boolean;
  // Hábitos
  addHabit: (h: Omit<Habit, 'id' | 'streak' | 'completedDates'>) => void;
  toggleHabitToday: (id: string) => void;
  deleteHabit: (id: string) => void;
  // Metas
  addGoal: (g: Omit<Goal, 'id' | 'completed' | 'completedAt' | 'createdAt'>) => void;
  updateGoalProgress: (id: string, progress: number) => void;
  completeGoal: (id: string) => void;
  deleteGoal: (id: string) => void;
  // Diário
  upsertJournalEntry: (date: string, content: string, mood: MoodType) => void;
  deleteJournalEntry: (id: string) => void;
  // Perfil
  updateProfile: (updates: Partial<UserProfile>) => void;
  // Evidências
  addEvidence: (e: Omit<HabitEvidence, 'id' | 'createdAt'>) => void;
  getEvidenceForHabit: (habitId: string) => HabitEvidence[];
  deleteEvidence: (id: string) => void;
  // Base de conhecimento
  addKnowledgeItem: (item: Omit<KnowledgeItem, 'id' | 'createdAt'>) => void;
  deleteKnowledgeItem: (id: string) => void;
  updateKnowledgeItem: (id: string, updates: Partial<KnowledgeItem>) => void;
  // Proteção
  updateProtectionSettings: (s: Partial<ProtectionSettings>) => void;
  // Sistema Comodoro
  updateComodoroSettings: (settings: Partial<ComodoroSettings>) => void;
  recordComodoroDay: (status: ComodoroStatus) => void;
  getComodoroStats: () => ComodoroStats;
  // Helpers computados
  getTodayString: () => string;
  isHabitCompletedToday: (h: Habit) => boolean;
  getHabitsCompletedToday: () => number;
  getTodayMood: () => MoodType | null;
  getLevel: () => number;
  getTotalXP: () => number;
  getAchievements: () => AchievementDef[];
  getTimeline: () => TimelineEvent[];
  getWeeklyHabitStats: () => { date: string; rate: number }[];
  buildAIContext: () => string;
}

// ─── Utilitários ──────────────────────────────────────────────────────────────

export const generateId = () =>
  Date.now().toString(36) + Math.random().toString(36).substr(2, 9);

export const getTodayString = () => toLocalDateKey();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isHabit(value: unknown): value is Habit {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.icon === 'string' &&
    ['primary', 'accent', 'success', 'warning', 'destructive'].includes(String(value.colorKey)) &&
    ['daily', 'weekly'].includes(String(value.frequency)) &&
    typeof value.streak === 'number' &&
    Array.isArray(value.completedDates) &&
    value.completedDates.every(isDateKey);
}

function isGoal(value: unknown): value is Goal {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.description === 'string' &&
    ['personal', 'professional', 'health', 'academic'].includes(String(value.category)) &&
    typeof value.progress === 'number' &&
    typeof value.deadline === 'string' &&
    typeof value.completed === 'boolean' &&
    typeof value.createdAt === 'string';
}

function isJournalEntry(value: unknown): value is JournalEntry {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    isDateKey(value.date) &&
    typeof value.content === 'string' &&
    ['amazing', 'good', 'okay', 'bad', 'terrible'].includes(String(value.mood)) &&
    typeof value.createdAt === 'string';
}

function isUserProfile(value: unknown): value is UserProfile {
  return isRecord(value) &&
    typeof value.name === 'string' &&
    (value.photoUri === undefined || typeof value.photoUri === 'string') &&
    (value.themeMode === undefined || ['dark', 'light', 'system'].includes(String(value.themeMode))) &&
    (value.accentColor === undefined || ['violet', 'blue', 'cyan', 'pink'].includes(String(value.accentColor))) &&
    (value.emergencyPrayerEnabled === undefined || typeof value.emergencyPrayerEnabled === 'boolean') &&
    (value.aiContextSharingEnabled === undefined || typeof value.aiContextSharingEnabled === 'boolean');
}

function isEvidence(value: unknown): value is HabitEvidence {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.habitId === 'string' &&
    isDateKey(value.date) &&
    typeof value.createdAt === 'string' &&
    ['photoUri', 'fileUri', 'fileName', 'mimeType', 'note'].every(key => value[key] === undefined || typeof value[key] === 'string');
}

function isKnowledgeItem(value: unknown): value is KnowledgeItem {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.content === 'string' &&
    ['nota', 'link', 'arquivo'].includes(String(value.type)) &&
    Array.isArray(value.tags) &&
    value.tags.every(tag => typeof tag === 'string') &&
    typeof value.createdAt === 'string' &&
    ['url', 'fileUri', 'fileName', 'mimeType'].every(key => value[key] === undefined || typeof value[key] === 'string');
}

function isProtectionSettings(value: unknown): value is ProtectionSettings {
  return isRecord(value) &&
    typeof value.enabled === 'boolean' &&
    typeof value.filterContent === 'boolean' &&
    typeof value.trustedContactName === 'string' &&
    typeof value.trustedContactEmail === 'string';
}

function isComodoroSettings(value: unknown): value is ComodoroSettings {
  return isRecord(value) &&
    typeof value.trackedBehavior === 'string' &&
    value.trackedBehavior.length <= 120 &&
    typeof value.minutesPerDayEstimate === 'number' &&
    Number.isInteger(value.minutesPerDayEstimate) &&
    value.minutesPerDayEstimate >= 0 &&
    value.minutesPerDayEstimate <= 1440 &&
    typeof value.shareSummaryWithAI === 'boolean';
}

function isComodoroEntry(value: unknown): value is ComodoroEntry {
  return isRecord(value) &&
    isDateKey(value.date) &&
    ['protected', 'relapse'].includes(String(value.status)) &&
    typeof value.createdAt === 'string';
}

export function calculateProtectedStreak(entries: ComodoroEntry[], today = getTodayString()): number {
  const byDate = new Map(entries.map(entry => [entry.date, entry]));
  const startDate = byDate.has(today) ? today : shiftDateKey(today, -1);
  if (byDate.get(startDate)?.status !== 'protected') return 0;

  let streak = 0;
  let date = startDate;
  while (byDate.get(date)?.status === 'protected') {
    streak++;
    date = shiftDateKey(date, -1);
  }
  return streak;
}

export function calculateBestProtectedStreak(entries: ComodoroEntry[]): number {
  const uniqueEntries = [...new Map(entries.map(entry => [entry.date, entry])).values()]
    .sort((a, b) => a.date.localeCompare(b.date));
  let best = 0;
  let current = 0;
  let previousDate = '';

  for (const entry of uniqueEntries) {
    if (entry.status !== 'protected') {
      current = 0;
      previousDate = entry.date;
      continue;
    }
    current = previousDate && entry.date === shiftDateKey(previousDate, 1) ? current + 1 : 1;
    best = Math.max(best, current);
    previousDate = entry.date;
  }
  return best;
}

async function backUpInvalidValue(key: string, raw: string): Promise<void> {
  try {
    await AsyncStorage.setItem(`${key}:recovery:${Date.now()}`, raw);
  } catch {
    console.warn('O Sr.Marechal não conseguiu criar uma cópia de recuperação dos dados locais.');
  }
}

async function loadStoredList<T>(
  key: string,
  raw: string | null,
  isItem: (value: unknown) => value is T,
): Promise<T[]> {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      await backUpInvalidValue(key, raw);
      return [];
    }
    const validItems = parsed.filter(isItem);
    if (validItems.length !== parsed.length) await backUpInvalidValue(key, raw);
    return validItems;
  } catch {
    await backUpInvalidValue(key, raw);
    return [];
  }
}

async function loadStoredValue<T>(
  key: string,
  raw: string | null,
  fallback: T,
  isValid: (value: unknown) => value is T,
): Promise<T> {
  if (raw === null) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isValid(parsed)) return parsed;
  } catch {
    // A cópia bruta abaixo permite recuperar o conteúdo se o formato estiver corrompido.
  }
  await backUpInvalidValue(key, raw);
  return fallback;
}

function persistStoredValue(key: string, value: unknown): void {
  void AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {
    console.warn('O Sr.Marechal não conseguiu salvar os dados neste aparelho.');
  });
}

function dateNumber(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function weekStartDateKey(dateKey: string): string {
  const weekday = new Date(dateNumber(dateKey)).getUTCDay();
  return shiftDateKey(dateKey, -((weekday + 6) % 7));
}

function calculateStreak(dates: string[], frequency: HabitFrequency = 'daily'): number {
  const today = getTodayString();
  const completedDates = [...new Set(dates.filter(isDateKey))]
    .filter(date => date <= today)
    .sort()
    .reverse();
  if (completedDates.length === 0) return 0;

  if (frequency === 'weekly') {
    const currentWeek = weekStartDateKey(today);
    const latestWeek = weekStartDateKey(completedDates[0]);
    const weeksSinceLastCompletion = (dateNumber(currentWeek) - dateNumber(latestWeek)) / (7 * 86400000);
    if (weeksSinceLastCompletion > 1) return 0;
    const completedWeeks = new Set(completedDates.map(weekStartDateKey));
    let streak = 0;
    let expectedWeek = latestWeek;
    while (completedWeeks.has(expectedWeek)) {
      streak++;
      expectedWeek = shiftDateKey(expectedWeek, -7);
    }
    return streak;
  }

  const daysSinceLastCompletion = (dateNumber(today) - dateNumber(completedDates[0])) / 86400000;
  if (daysSinceLastCompletion > 1) return 0;
  let streak = 0;
  let expectedDate = completedDates[0];
  for (const date of completedDates) {
    if (date !== expectedDate) break;
    streak++;
    expectedDate = shiftDateKey(expectedDate, -1);
  }
  return streak;
}

const CATEGORY_LABELS: Record<GoalCategory, string> = {
  personal: 'Pessoal', professional: 'Profissional',
  health: 'Saúde', academic: 'Acadêmico',
};

const MOOD_LABELS: Record<MoodType, string> = {
  amazing: 'ótimo', good: 'bem', okay: 'ok', bad: 'mal', terrible: 'péssimo',
};

const DEFAULT_PROTECTION: ProtectionSettings = {
  enabled: false, filterContent: false,
  trustedContactName: '', trustedContactEmail: '',
};
const DEFAULT_COMODORO_SETTINGS: ComodoroSettings = {
  trackedBehavior: '',
  minutesPerDayEstimate: 0,
  shareSummaryWithAI: false,
};
const DEFAULT_PROFILE: UserProfile = {
  name: 'Amigo',
  emergencyPrayerEnabled: false,
  aiContextSharingEnabled: false,
  themeMode: 'dark',
  accentColor: 'violet',
};

// ─── Provider ─────────────────────────────────────────────────────────────────

const AppContext = createContext<AppContextType | null>(null);

export function AppContextProvider({ children, storageScope = 'guest' }: { children: React.ReactNode; storageScope?: string }) {
  const keys = useMemo(() => {
    const prefix = `@pm/accounts/${encodeURIComponent(storageScope)}`;
    return {
      HABITS: `${prefix}/habits`,
      GOALS: `${prefix}/goals`,
      JOURNAL: `${prefix}/journal`,
      PROFILE: `${prefix}/profile`,
      EVIDENCE: `${prefix}/evidence`,
      KNOWLEDGE: `${prefix}/knowledge`,
      PROTECTION: `${prefix}/protection`,
      COMODORO_SETTINGS: `${prefix}/comodoro-settings`,
      COMODORO_ENTRIES: `${prefix}/comodoro-entries`,
    };
  }, [storageScope]);
  const [habits,     setHabits]     = useState<Habit[]>([]);
  const [goals,      setGoals]      = useState<Goal[]>([]);
  const [journalEntries, setJournal] = useState<JournalEntry[]>([]);
  const [profile,    setProfile]    = useState<UserProfile>(DEFAULT_PROFILE);
  const [habitEvidence, setEvidence] = useState<HabitEvidence[]>([]);
  const [knowledgeBase, setKnowledge] = useState<KnowledgeItem[]>([]);
  const [protectionSettings, setProtection] = useState<ProtectionSettings>(DEFAULT_PROTECTION);
  const [comodoroSettings, setComodoroSettings] = useState<ComodoroSettings>(DEFAULT_COMODORO_SETTINGS);
  const [comodoroEntries, setComodoroEntries] = useState<ComodoroEntry[]>([]);
  const [isLoading,  setIsLoading]  = useState(true);

  // ── Carregar ──────────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const [hJ, gJ, jJ, pJ, eJ, kJ, prJ, csJ, ceJ] = await Promise.all([
          AsyncStorage.getItem(keys.HABITS),
          AsyncStorage.getItem(keys.GOALS),
          AsyncStorage.getItem(keys.JOURNAL),
          AsyncStorage.getItem(keys.PROFILE),
          AsyncStorage.getItem(keys.EVIDENCE),
          AsyncStorage.getItem(keys.KNOWLEDGE),
          AsyncStorage.getItem(keys.PROTECTION),
          AsyncStorage.getItem(keys.COMODORO_SETTINGS),
          AsyncStorage.getItem(keys.COMODORO_ENTRIES),
        ]);
        const [loadedHabits, loadedGoals, loadedJournal, loadedProfile, loadedEvidence, loadedKnowledge, loadedProtection, loadedComodoroSettings, loadedComodoroEntries] = await Promise.all([
          loadStoredList(keys.HABITS, hJ, isHabit),
          loadStoredList(keys.GOALS, gJ, isGoal),
          loadStoredList(keys.JOURNAL, jJ, isJournalEntry),
          loadStoredValue(keys.PROFILE, pJ, DEFAULT_PROFILE, isUserProfile),
          loadStoredList(keys.EVIDENCE, eJ, isEvidence),
          loadStoredList(keys.KNOWLEDGE, kJ, isKnowledgeItem),
          loadStoredValue(keys.PROTECTION, prJ, DEFAULT_PROTECTION, isProtectionSettings),
          loadStoredValue(keys.COMODORO_SETTINGS, csJ, DEFAULT_COMODORO_SETTINGS, isComodoroSettings),
          loadStoredList(keys.COMODORO_ENTRIES, ceJ, isComodoroEntry),
        ]);
        setHabits(loadedHabits.map(h => ({ ...h, streak: calculateStreak(h.completedDates, h.frequency) })));
        setGoals(loadedGoals);
        setJournal(loadedJournal);
        setProfile({ ...DEFAULT_PROFILE, ...loadedProfile });
        setEvidence(loadedEvidence);
        setKnowledge(loadedKnowledge);
        setProtection(loadedProtection);
        setComodoroSettings(loadedComodoroSettings);
        setComodoroEntries(loadedComodoroEntries);
      } catch {
        console.warn('Não foi possível carregar todos os dados locais do Sr.Marechal.');
        setHabits([]);
        setGoals([]);
        setJournal([]);
        setProfile(DEFAULT_PROFILE);
        setEvidence([]);
        setKnowledge([]);
        setProtection(DEFAULT_PROTECTION);
        setComodoroSettings(DEFAULT_COMODORO_SETTINGS);
        setComodoroEntries([]);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [keys]);

  // ── Persistir ─────────────────────────────────────────────────────────────
  useEffect(() => { if (!isLoading) persistStoredValue(keys.HABITS, habits); }, [habits, isLoading, keys]);
  useEffect(() => { if (!isLoading) persistStoredValue(keys.GOALS, goals); }, [goals, isLoading, keys]);
  useEffect(() => { if (!isLoading) persistStoredValue(keys.JOURNAL, journalEntries); }, [journalEntries, isLoading, keys]);
  useEffect(() => { if (!isLoading) persistStoredValue(keys.PROFILE, profile); }, [profile, isLoading, keys]);
  useEffect(() => { if (!isLoading) persistStoredValue(keys.EVIDENCE, habitEvidence); }, [habitEvidence, isLoading, keys]);
  useEffect(() => { if (!isLoading) persistStoredValue(keys.KNOWLEDGE, knowledgeBase); }, [knowledgeBase, isLoading, keys]);
  useEffect(() => { if (!isLoading) persistStoredValue(keys.PROTECTION, protectionSettings); }, [protectionSettings, isLoading, keys]);
  useEffect(() => { if (!isLoading) persistStoredValue(keys.COMODORO_SETTINGS, comodoroSettings); }, [comodoroSettings, isLoading, keys]);
  useEffect(() => { if (!isLoading) persistStoredValue(keys.COMODORO_ENTRIES, comodoroEntries); }, [comodoroEntries, isLoading, keys]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  const isHabitCompletedToday = useCallback((h: Habit) => h.completedDates.includes(getTodayString()), []);
  const getHabitsCompletedToday = useCallback(() => habits.filter(h => h.completedDates.includes(getTodayString())).length, [habits]);
  const getTodayMood = useCallback((): MoodType | null => journalEntries.find(e => e.date === getTodayString())?.mood ?? null, [journalEntries]);
  const getTotalXP = useCallback(() => {
    const hXP = habits.reduce((a, h) => a + h.completedDates.length * 10, 0);
    const gXP = goals.filter(g => g.completed).length * 100;
    const jXP = journalEntries.length * 5;
    const eXP = habitEvidence.length * 5;
    return hXP + gXP + jXP + eXP;
  }, [habits, goals, journalEntries, habitEvidence]);
  const getLevel = useCallback(() => Math.floor(getTotalXP() / 100) + 1, [getTotalXP]);

  const getAchievements = useCallback((): AchievementDef[] => {
    const xp = getTotalXP();
    const level = Math.floor(xp / 100) + 1;
    const today = getTodayString();
    const todayCompleted = habits.filter(h => h.completedDates.includes(today)).length;
    const protectedDays = comodoroEntries.filter(entry => entry.status === 'protected').length;
    return ACHIEVEMENT_DEFS.map(def => {
      let unlocked = false;
      switch (def.id) {
        case 'first_habit':  unlocked = habits.length > 0; break;
        case 'first_goal':   unlocked = goals.length > 0; break;
        case 'streak_2':     unlocked = habits.some(h => h.streak >= 2); break;
        case 'streak_7':     unlocked = habits.some(h => h.streak >= 7); break;
        case 'streak_30':    unlocked = habits.some(h => h.streak >= 30); break;
        case 'streak_100':   unlocked = habits.some(h => h.streak >= 100); break;
        case 'goal_done':    unlocked = goals.some(g => g.completed); break;
        case 'journal_7':    unlocked = journalEntries.length >= 7; break;
        case 'level_5':      unlocked = level >= 5; break;
        case 'perfect_day':  unlocked = habits.length > 0 && todayCompleted === habits.length; break;
        case 'evidence_1':   unlocked = habitEvidence.length > 0; break;
        case 'knowledge_1':  unlocked = knowledgeBase.length > 0; break;
        case 'protected_1':   unlocked = protectedDays >= 1; break;
        case 'protected_7':   unlocked = protectedDays >= 7; break;
        case 'protected_30':  unlocked = protectedDays >= 30; break;
        case 'protected_100': unlocked = protectedDays >= 100; break;
      }
      return { ...def, unlocked };
    });
  }, [habits, goals, journalEntries, habitEvidence, knowledgeBase, comodoroEntries, getTotalXP]);

  const getTimeline = useCallback((): TimelineEvent[] => {
    const events: TimelineEvent[] = [];
    goals.filter(g => g.completed).forEach(g => {
      events.push({ id: `goal-${g.id}`, date: g.completedAt ?? g.createdAt, type: 'goal', icon: 'trophy', title: `Meta concluída: ${g.title}`, description: CATEGORY_LABELS[g.category] });
    });
    habits.forEach(h => {
      if (h.streak >= 100) events.push({ id: `str100-${h.id}`, date: getTodayString(), type: 'streak', icon: 'flame', title: `100 dias: ${h.name}`, description: 'Sequência incrível!' });
      else if (h.streak >= 30) events.push({ id: `str30-${h.id}`, date: getTodayString(), type: 'streak', icon: 'flame', title: `30 dias: ${h.name}`, description: 'Sequência consistente' });
      else if (h.streak >= 7) events.push({ id: `str7-${h.id}`, date: getTodayString(), type: 'streak', icon: 'flame', title: `7 dias: ${h.name}`, description: 'Uma semana seguida!' });
    });
    journalEntries.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).forEach(e => {
      if (e.content) events.push({ id: `jrn-${e.id}`, date: e.date, type: 'journal', icon: 'book', title: `Entrada no diário`, description: e.content.slice(0, 80) + (e.content.length > 80 ? '…' : '') });
    });
    habitEvidence.forEach(e => {
      const habit = habits.find(h => h.id === e.habitId);
      events.push({
        id: `evidence-${e.id}`,
        date: e.date,
        type: 'evidence',
        icon: e.mimeType?.startsWith('video/') ? 'videocam' : e.fileName ? 'attach' : 'camera',
        title: `Evidência: ${habit?.name ?? 'Hábito'}`,
        description: e.note ?? e.fileName ?? 'Evidência registrada',
      });
    });
    comodoroEntries.forEach(entry => {
      events.push({
        id: `comodoro-${entry.date}`,
        date: entry.date,
        type: entry.status === 'protected' ? 'streak' : 'journal',
        icon: entry.status === 'protected' ? 'shield-checkmark' : 'refresh',
        title: entry.status === 'protected' ? 'Dia protegido registrado' : 'Recaída registrada',
        description: entry.status === 'protected'
          ? 'Registro manual, sem bloqueio automático de aplicativos ou sites.'
          : 'O histórico anterior foi mantido; você pode recomeçar sem perder sua evolução.',
      });
    });
    return events.sort((a, b) => b.date.localeCompare(a.date));
  }, [habits, goals, journalEntries, habitEvidence, comodoroEntries]);

  const getWeeklyHabitStats = useCallback((): { date: string; rate: number }[] => {
    const today = getTodayString();
    return Array.from({ length: 7 }, (_, i) => {
      const dateStr = shiftDateKey(today, i - 6);
      const completed = habits.filter(h => h.completedDates.includes(dateStr)).length;
      const rate = habits.length > 0 ? Math.round((completed / habits.length) * 100) : 0;
      return { date: dateStr, rate };
    });
  }, [habits]);

  const getComodoroStats = useCallback((): ComodoroStats => {
    const today = getTodayString();
    const weekStart = weekStartDateKey(today);
    const protectedEntries = comodoroEntries.filter(entry => entry.status === 'protected');
    return {
      protectedDays: protectedEntries.length,
      currentStreak: calculateProtectedStreak(comodoroEntries, today),
      bestStreak: calculateBestProtectedStreak(comodoroEntries),
      protectedDaysThisWeek: protectedEntries.filter(entry => entry.date >= weekStart && entry.date <= today).length,
      estimatedMinutesRecovered: protectedEntries.length * comodoroSettings.minutesPerDayEstimate,
    };
  }, [comodoroEntries, comodoroSettings]);

  const buildAIContext = useCallback((): string => {
    const today = getTodayString();
    const completedToday = habits.filter(h => h.completedDates.includes(today)).length;
    const activeGoals = goals.filter(g => !g.completed);
    const mood = journalEntries.find(e => e.date === today)?.mood;
    const recentJournal = journalEntries.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const recentEvidence = habitEvidence.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
    const xp = getTotalXP();
    const level = Math.floor(xp / 100) + 1;
    const weekStats = getWeeklyHabitStats();
    const avgRate = Math.round(weekStats.reduce((a, w) => a + w.rate, 0) / 7);
    const comodoroStats = getComodoroStats();

    return [
      `Nome: ${profile.name}`,
      `Nível: ${level} | XP Total: ${xp}`,
      `Hábitos: ${habits.length} total | ${completedToday}/${habits.length} completados hoje | média semanal: ${avgRate}%`,
      habits.length > 0 ? `Detalhes dos hábitos: ${habits.map(h => `${h.name} (sequência: ${h.streak}d)`).join(', ')}` : '',
      `Metas ativas: ${activeGoals.length}`,
      activeGoals.length > 0 ? `Metas: ${activeGoals.map(g => `${g.title} (${g.progress}%; prazo: ${g.deadline || 'não definido'})`).join('; ')}` : '',
      mood ? `Humor hoje: ${MOOD_LABELS[mood]}` : '',
      recentJournal.length > 0 ? `Diário recente: ${recentJournal.map(e => `[${e.date}] humor: ${MOOD_LABELS[e.mood]}; registro: ${e.content.slice(0, 500)}`).join('\n')}` : '',
      recentEvidence.length > 0 ? `Evidências recentes: ${recentEvidence.map(e => `${e.date} · ${habits.find(h => h.id === e.habitId)?.name ?? 'hábito'} · ${e.note ?? e.fileName ?? 'anexo'}`).join('; ')}` : '',
      knowledgeBase.length > 0 ? `Base de conhecimento: ${knowledgeBase.slice(0, 10).map(k => `${k.title}: ${k.content.slice(0, 800)}${k.url ? ` (${k.url})` : ''}`).join('\n')}` : '',
      `Filtro de conteúdo da IA: ${protectionSettings.filterContent ? 'ativado' : 'desativado'}`,
      comodoroSettings.shareSummaryWithAI
        ? `Resumo do Sistema Comodoro (compartilhado por autorização): objetivo definido: ${comodoroSettings.trackedBehavior || 'não informado'}; dias protegidos registrados: ${comodoroStats.protectedDays}; sequência atual: ${comodoroStats.currentStreak}; tempo recuperado estimado: ${comodoroStats.estimatedMinutesRecovered} minutos. Os registros são autodeclarados e não indicam bloqueio de aplicativos ou sites.`
        : '',
    ].filter(Boolean).join('\n').slice(0, 11_000);
  }, [habits, goals, journalEntries, profile, knowledgeBase, habitEvidence, protectionSettings, comodoroSettings, getComodoroStats, getTotalXP, getWeeklyHabitStats]);

  // ── Ops hábitos ───────────────────────────────────────────────────────────
  const addHabit = useCallback((h: Omit<Habit, 'id' | 'streak' | 'completedDates'>) => {
    setHabits(prev => [...prev, { ...h, id: generateId(), streak: 0, completedDates: [] }]);
  }, []);

  const toggleHabitToday = useCallback((id: string) => {
    const today = getTodayString();
    setHabits(prev => prev.map(h => {
      if (h.id !== id) return h;
      const done = h.completedDates.includes(today);
      const newDates = done ? h.completedDates.filter(d => d !== today) : [...h.completedDates, today];
      return { ...h, completedDates: newDates, streak: calculateStreak(newDates, h.frequency) };
    }));
  }, []);

  const deleteHabit = useCallback((id: string) => setHabits(prev => prev.filter(h => h.id !== id)), []);

  // ── Ops metas ─────────────────────────────────────────────────────────────
  const addGoal = useCallback((g: Omit<Goal, 'id' | 'completed' | 'completedAt' | 'createdAt'>) => {
    setGoals(prev => [...prev, { ...g, id: generateId(), completed: false, createdAt: new Date().toISOString() }]);
  }, []);

  const updateGoalProgress = useCallback((id: string, progress: number) => {
    setGoals(prev => prev.map(g => g.id === id ? { ...g, progress: Math.min(100, Math.max(0, progress)) } : g));
  }, []);

  const completeGoal = useCallback((id: string) => {
    setGoals(prev => prev.map(g => g.id === id ? { ...g, completed: true, progress: 100, completedAt: new Date().toISOString() } : g));
  }, []);

  const deleteGoal = useCallback((id: string) => setGoals(prev => prev.filter(g => g.id !== id)), []);

  // ── Ops diário ────────────────────────────────────────────────────────────
  const upsertJournalEntry = useCallback((date: string, content: string, mood: MoodType) => {
    setJournal(prev => {
      const exists = prev.find(e => e.date === date);
      if (exists) return prev.map(e => e.date === date ? { ...e, content, mood } : e);
      return [...prev, { id: generateId(), date, content, mood, createdAt: new Date().toISOString() }];
    });
  }, []);

  const deleteJournalEntry = useCallback((id: string) => setJournal(prev => prev.filter(e => e.id !== id)), []);

  // ── Ops perfil ────────────────────────────────────────────────────────────
  const updateProfile = useCallback((updates: Partial<UserProfile>) => setProfile(prev => ({ ...prev, ...updates })), []);

  // ── Ops evidências ────────────────────────────────────────────────────────
  const addEvidence = useCallback((e: Omit<HabitEvidence, 'id' | 'createdAt'>) => {
    setEvidence(prev => [...prev, { ...e, id: generateId(), createdAt: new Date().toISOString() }]);
  }, []);

  const getEvidenceForHabit = useCallback((habitId: string) => habitEvidence.filter(e => e.habitId === habitId), [habitEvidence]);

  const deleteEvidence = useCallback((id: string) => {
    const target = habitEvidence.find(e => e.id === id);
    setEvidence(prev => prev.filter(e => e.id !== id));
    if (!target) return;
    // Apaga também o arquivo físico copiado para o armazenamento do app:
    // antes, só o registro sumia e o anexo ficava órfão em disco. A falha
    // ao apagar o arquivo (ex.: já removido) não trava a exclusão do
    // registro. photoUri e fileUri apontam para o mesmo arquivo salvo.
    for (const uri of [target.fileUri, target.photoUri]) {
      if (!uri) continue;
      void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }, [habitEvidence]);

  // ── Ops base de conhecimento ──────────────────────────────────────────────
  const addKnowledgeItem = useCallback((item: Omit<KnowledgeItem, 'id' | 'createdAt'>) => {
    setKnowledge(prev => [...prev, { ...item, id: generateId(), createdAt: new Date().toISOString() }]);
  }, []);

  const deleteKnowledgeItem = useCallback((id: string) => setKnowledge(prev => prev.filter(k => k.id !== id)), []);

  const updateKnowledgeItem = useCallback((id: string, updates: Partial<KnowledgeItem>) => {
    setKnowledge(prev => prev.map(k => k.id === id ? { ...k, ...updates } : k));
  }, []);

  // ── Proteção ──────────────────────────────────────────────────────────────
  const updateProtectionSettings = useCallback((s: Partial<ProtectionSettings>) => {
    setProtection(prev => ({ ...prev, ...s }));
  }, []);

  const updateComodoroSettings = useCallback((updates: Partial<ComodoroSettings>) => {
    setComodoroSettings(prev => {
      const estimate = updates.minutesPerDayEstimate;
      return {
        ...prev,
        ...updates,
        trackedBehavior: updates.trackedBehavior === undefined
          ? prev.trackedBehavior
          : updates.trackedBehavior.slice(0, 120),
        minutesPerDayEstimate: estimate === undefined || !Number.isFinite(estimate)
          ? prev.minutesPerDayEstimate
          : Math.max(0, Math.min(1440, Math.round(estimate))),
      };
    });
  }, []);

  const recordComodoroDay = useCallback((status: ComodoroStatus) => {
    if (!comodoroSettings.trackedBehavior.trim()) return;
    const date = getTodayString();
    const entry: ComodoroEntry = { date, status, createdAt: new Date().toISOString() };
    setComodoroEntries(prev => prev.some(item => item.date === date)
      ? prev.map(item => item.date === date ? entry : item)
      : [...prev, entry]);
  }, [comodoroSettings.trackedBehavior]);

  return (
    <AppContext.Provider value={{
      habits, goals, journalEntries, profile, habitEvidence, knowledgeBase, protectionSettings,
      comodoroSettings, comodoroEntries, isLoading,
      addHabit, toggleHabitToday, deleteHabit,
      addGoal, updateGoalProgress, completeGoal, deleteGoal,
      upsertJournalEntry, deleteJournalEntry,
      updateProfile,
      addEvidence, getEvidenceForHabit, deleteEvidence,
      addKnowledgeItem, deleteKnowledgeItem, updateKnowledgeItem,
      updateProtectionSettings,
      updateComodoroSettings, recordComodoroDay,
      getTodayString, isHabitCompletedToday, getHabitsCompletedToday,
      getTodayMood, getLevel, getTotalXP, getComodoroStats,
      getAchievements, getTimeline, getWeeklyHabitStats, buildAIContext,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppContextProvider');
  return ctx;
}

export function useAppOptional() {
  return useContext(AppContext);
}
