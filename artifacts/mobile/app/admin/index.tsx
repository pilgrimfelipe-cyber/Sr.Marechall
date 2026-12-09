import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth, useClerk, useUser } from '@clerk/expo';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { useVpn } from '@/context/VpnContext';
import { getAdminAccess, getAdminMaintenance, type MaintenanceStatus } from '@workspace/api-client-react';
import { formatDateBR, formatTimeBR } from '@/utils/locale';
import {
  clearAccessLog,
  isPrimaryAdminEmail,
  loadAccessBlock,
  loadAccessLog,
  setAccessBlocked,
  type AccessBlockState,
  type AccessLogEntry,
} from '@/utils/adminAccess';

const KIND_LABELS: Record<AccessLogEntry['kind'], string> = {
  login: 'Entrada',
  block: 'Acesso bloqueado',
  unblock: 'Acesso liberado',
};

const VPN_LEVEL_LABELS: Record<string, string> = { low: 'Low', mid: 'Mid', hard: 'Hard' };

function formatDateTimeBR(iso: string): string {
  return `${formatDateBR(iso)} às ${formatTimeBR(iso)}`;
}

export default function AdminMaintenanceScreen() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();
  const colors = useColors();
  const {
    habits,
    goals,
    journalEntries,
    profile,
    getComodoroStats,
    getHabitsCompletedToday,
  } = useApp();
  const vpn = useVpn();
  const [status, setStatus] = useState<MaintenanceStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [adminVerified, setAdminVerified] = useState(false);
  const [log, setLog] = useState<AccessLogEntry[]>([]);
  const [logLoading, setLogLoading] = useState(true);
  const [block, setBlock] = useState<AccessBlockState>({ blocked: false, blockedAt: null, blockedBy: null });
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const result = await getAdminMaintenance(token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
      setStatus(result);
      setDenied(false);
    } catch (error) {
      const statusCode = typeof error === 'object' && error !== null && 'status' in error
        ? Number(error.status)
        : 0;
      setDenied(statusCode === 401 || statusCode === 403);
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  const loadAdminData = useCallback(async () => {
    setLogLoading(true);
    try {
      const token = await getToken();
      try {
        const access = await getAdminAccess(token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
        setAdminVerified(access.isAdministrator);
      } catch {
        // Sem servidor, vale o fallback local (e-mail principal de admin).
        setAdminVerified(isPrimaryAdminEmail(user?.primaryEmailAddress?.emailAddress ?? ''));
      }
      const [entries, blockState] = await Promise.all([loadAccessLog(), loadAccessBlock()]);
      setLog(entries);
      setBlock(blockState);
    } finally {
      setLogLoading(false);
    }
  }, [getToken]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadAdminData(); }, [loadAdminData]);

  const goConsumer = () => router.replace('/(tabs)');
  const email = user?.primaryEmailAddress?.emailAddress ?? 'Conta autenticada';
  // Liberação: conta administradora confirmada pelo servidor, e-mail
  // principal de administrador (fallback local sem servidor), ou quem
  // bloqueou (fallback local caso o servidor esteja indisponível).
  const canManageAccess = adminVerified || isPrimaryAdminEmail(email) || (block.blockedBy !== null && block.blockedBy === email);

  const handleToggleBlock = async () => {
    if (!canManageAccess || busy) return;
    setBusy(true);
    try {
      if (!block.blocked) {
        const next = await setAccessBlocked(true, email);
        setBlock(next);
        setLog(await loadAccessLog());
        setConfirmBlock(false);
      } else {
        const next = await setAccessBlocked(false, email);
        setBlock(next);
        setLog(await loadAccessLog());
        setConfirmBlock(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClearLog = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await clearAccessLog();
      setLog([]);
      setConfirmClear(false);
    } finally {
      setBusy(false);
    }
  };

  const comodoro = getComodoroStats();
  const habitsCompletedTotal = habits.reduce((sum, h) => sum + h.completedDates.length, 0);
  const goalsCompleted = goals.filter((g) => g.completed).length;
  const lastLogin = log.find((entry) => entry.kind === 'login' && entry.email === email);
  const createdAt = user?.createdAt instanceof Date ? user.createdAt : null;
  const lastSignInAt = user?.lastSignInAt instanceof Date ? user.lastSignInAt : null;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={s.page}>
      <View style={s.top}>
        <View style={[s.logo, { backgroundColor: colors.primary + '20' }]}><Ionicons name="settings-outline" size={23} color={colors.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[s.kicker, { color: colors.primary }]}>SR.MARECHAL · ADMINISTRAÇÃO</Text>
          <Text style={[s.title, { color: colors.foreground }]}>Manutenção</Text>
        </View>
      </View>
      <Text style={[s.subtitle, { color: colors.mutedForeground }]}>Acesso privado para administrar e acompanhar o serviço Sr.Marechal.</Text>
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[s.label, { color: colors.mutedForeground }]}>SESSÃO ADMINISTRATIVA</Text>
        <Text style={[s.value, { color: colors.foreground }]}>{email}</Text>
        <Text style={[s.note, { color: colors.mutedForeground }]}>A permissão é confirmada pelo servidor com o e-mail verificado da conta — ou, sem servidor, pelo e-mail principal de administrador do app.</Text>
      </View>
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={s.row}>
          <Text style={[s.section, { color: colors.foreground }]}>Status do serviço</Text>
          <TouchableOpacity onPress={() => { void load(); }} accessibilityRole="button" accessibilityLabel="Atualizar status">
            <Ionicons name="refresh-outline" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>
        {loading ? <ActivityIndicator color={colors.primary} /> : denied ? (
          <Text style={[s.note, { color: colors.destructive }]}>Esta conta não tem permissão administrativa.</Text>
        ) : status ? (
          <>
            <View style={s.statusRow}><View style={[s.dot, { backgroundColor: colors.success }]} /><Text style={[s.value, { color: colors.foreground }]}>{status.status === 'online' ? 'Operacional' : status.status}</Text></View>
            <Text style={[s.note, { color: colors.mutedForeground }]}>Tempo ativo: {Math.floor(status.uptimeSeconds / 60)} min</Text>
            <Text style={[s.note, { color: colors.mutedForeground }]}>Verificado às {formatTimeBR(status.checkedAt)}</Text>
          </>
        ) : <Text style={[s.note, { color: colors.mutedForeground }]}>Não foi possível consultar o serviço. Toque em atualizar para tentar de novo.</Text>}
      </View>

      {/* ── Admin v1: Histórico de acessos ─────────────────────────────── */}
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={s.row}>
          <Text style={[s.section, { color: colors.foreground }]}>Histórico de acessos</Text>
          <TouchableOpacity onPress={() => { void loadAdminData(); }} accessibilityRole="button" accessibilityLabel="Atualizar histórico">
            <Ionicons name="refresh-outline" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <Text style={[s.note, { color: colors.mutedForeground }]}>Registrado neste aparelho. Localização não é coletada — só conta, data, hora e aparelho.</Text>
        {logLoading ? <ActivityIndicator color={colors.primary} /> : log.length === 0 ? (
          <Text style={[s.note, { color: colors.mutedForeground }]}>Nenhum acesso registrado ainda. A próxima entrada no app aparece aqui.</Text>
        ) : (
          log.slice(0, 50).map((entry) => (
            <View key={entry.id} style={[s.logRow, { borderTopColor: colors.border }]}>
              <Ionicons
                name={entry.kind === 'login' ? 'log-in-outline' : entry.kind === 'block' ? 'lock-closed-outline' : 'lock-open-outline'}
                size={18}
                color={entry.kind === 'login' ? colors.primary : colors.warning}
              />
              <View style={{ flex: 1 }}>
                <Text style={[s.logTitle, { color: colors.foreground }]}>{KIND_LABELS[entry.kind]} · {entry.email}</Text>
                <Text style={[s.logMeta, { color: colors.mutedForeground }]}>{formatDateTimeBR(entry.at)}</Text>
                <Text style={[s.logMeta, { color: colors.mutedForeground }]}>{entry.device}</Text>
              </View>
            </View>
          ))
        )}
        {log.length > 0 && !confirmClear && (
          <TouchableOpacity style={[s.ghostButton, { borderColor: colors.border }]} onPress={() => setConfirmClear(true)} disabled={busy}>
            <Text style={[s.ghostButtonText, { color: colors.mutedForeground }]}>Limpar histórico</Text>
          </TouchableOpacity>
        )}
        {confirmClear && (
          <View style={[s.confirmBox, { borderColor: colors.destructive }]}>
            <Text style={[s.note, { color: colors.foreground }]}>Apagar todo o histórico de acessos registrado neste aparelho?</Text>
            <View style={s.confirmRow}>
              <TouchableOpacity style={[s.confirmButton, { backgroundColor: colors.muted }]} onPress={() => setConfirmClear(false)} disabled={busy}>
                <Text style={[s.confirmButtonText, { color: colors.mutedForeground }]}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.confirmButton, { backgroundColor: colors.destructive }]} onPress={() => { void handleClearLog(); }} disabled={busy}>
                <Text style={[s.confirmButtonText, { color: colors.destructiveForeground }]}>Apagar tudo</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* ── Admin v1: Usuários cadastrados ─────────────────────────────── */}
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[s.section, { color: colors.foreground }]}>Usuários cadastrados</Text>
        <Text style={[s.note, { color: colors.mutedForeground }]}>Hoje o app é pessoal: só a conta abaixo está cadastrada. Outros usuários só existirão se o app virar multiusuário, com o servidor ligado.</Text>
        <View style={[s.userRow, { borderTopColor: colors.border }]}>
          <View style={[s.avatar, { backgroundColor: colors.primary + '25' }]}>
            <Text style={[s.avatarLetter, { color: colors.primary }]}>{(user?.fullName ?? profile.name ?? '?').charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.logTitle, { color: colors.foreground }]}>{user?.fullName ?? profile.name}</Text>
            <Text style={[s.logMeta, { color: colors.mutedForeground }]}>{email}</Text>
            <Text style={[s.logMeta, { color: colors.mutedForeground }]}>Conta criada em {createdAt ? formatDateBR(createdAt) : 'não informado'}</Text>
            <Text style={[s.logMeta, { color: colors.mutedForeground }]}>Último login (Clerk): {lastSignInAt ? formatDateTimeBR(lastSignInAt.toISOString()) : 'não informado'}</Text>
            <Text style={[s.logMeta, { color: colors.mutedForeground }]}>Última entrada registrada aqui: {lastLogin ? formatDateTimeBR(lastLogin.at) : 'ainda não registrada'}</Text>
          </View>
        </View>
      </View>

      {/* ── Admin v1: Bloquear / liberar acesso ────────────────────────── */}
      <View style={[s.card, { backgroundColor: colors.card, borderColor: block.blocked ? colors.destructive + '60' : colors.border }]}>
        <Text style={[s.section, { color: colors.foreground }]}>Bloquear / liberar acesso</Text>
        <View style={s.statusRow}>
          <View style={[s.dot, { backgroundColor: block.blocked ? colors.destructive : colors.success }]} />
          <Text style={[s.value, { color: colors.foreground }]}>{block.blocked ? 'Acesso bloqueado' : 'Acesso liberado'}</Text>
        </View>
        {block.blocked && (
          <Text style={[s.note, { color: colors.mutedForeground }]}>
            Bloqueado em {block.blockedAt ? formatDateTimeBR(block.blockedAt) : 'data não registrada'}
            {block.blockedBy ? ` por ${block.blockedBy}` : ''}. Quem não é administrador vê uma tela de bloqueio ao entrar — nenhum dado é apagado.
          </Text>
        )}
        {!block.blocked && (
          <Text style={[s.note, { color: colors.mutedForeground }]}>Ao bloquear, o app mostra uma tela de bloqueio para quem entrar, até o administrador liberar de novo. Os dados não são apagados.</Text>
        )}
        {!canManageAccess && (
          <Text style={[s.note, { color: colors.destructive }]}>Só a conta administradora pode bloquear ou liberar. A confirmação vem do servidor ou do e-mail principal de administrador configurado no app.</Text>
        )}
        {!confirmBlock && (
          <TouchableOpacity
            style={[s.blockButton, { backgroundColor: block.blocked ? colors.success : colors.destructive, opacity: canManageAccess && !busy ? 1 : 0.5 }]}
            onPress={() => setConfirmBlock(true)}
            disabled={!canManageAccess || busy}
          >
            <Text style={[s.buttonText, { color: block.blocked ? '#07070F' : '#FFFFFF' }]}>{block.blocked ? 'Liberar acesso' : 'Bloquear acesso'}</Text>
          </TouchableOpacity>
        )}
        {confirmBlock && (
          <View style={[s.confirmBox, { borderColor: block.blocked ? colors.success : colors.destructive }]}>
            <Text style={[s.note, { color: colors.foreground }]}>
              {block.blocked
                ? 'Liberar o acesso a este aparelho? Quem entrar volta a usar o app normalmente.'
                : 'Bloquear o acesso a este aparelho? Quem entrar verá uma tela de bloqueio até você liberar.'}
            </Text>
            <View style={s.confirmRow}>
              <TouchableOpacity style={[s.confirmButton, { backgroundColor: colors.muted }]} onPress={() => setConfirmBlock(false)} disabled={busy}>
                <Text style={[s.confirmButtonText, { color: colors.mutedForeground }]}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.confirmButton, { backgroundColor: block.blocked ? colors.success : colors.destructive }]} onPress={() => { void handleToggleBlock(); }} disabled={busy}>
                <Text style={[s.confirmButtonText, { color: block.blocked ? '#07070F' : '#FFFFFF' }]}>{block.blocked ? 'Liberar' : 'Bloquear'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* ── Admin v1: Relatórios de uso ───────────────────────────────── */}
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[s.section, { color: colors.foreground }]}>Relatórios de uso</Text>
        <Text style={[s.note, { color: colors.mutedForeground }]}>Resumo da conta atual, com os dados já registrados neste aparelho. Nada aqui é inventado.</Text>
        <View style={s.statsGrid}>
          <StatCell label="Dias protegidos (Comodoro)" value={String(comodoro.protectedDays)} colors={colors} />
          <StatCell label="Sequência protegida atual" value={`${comodoro.currentStreak} dias`} colors={colors} />
          <StatCell label="Melhor sequência protegida" value={`${comodoro.bestStreak} dias`} colors={colors} />
          <StatCell label="Minutos recuperados (est.)" value={String(comodoro.estimatedMinutesRecovered)} colors={colors} />
          <StatCell label="Hábitos cumpridos (total)" value={String(habitsCompletedTotal)} colors={colors} />
          <StatCell label="Hábitos cumpridos hoje" value={`${getHabitsCompletedToday()}/${habits.length}`} colors={colors} />
          <StatCell label="Entradas no diário" value={String(journalEntries.length)} colors={colors} />
          <StatCell label="Metas concluídas" value={`${goalsCompleted}/${goals.length}`} colors={colors} />
          <StatCell label="VPN" value={vpn.enabled ? `${VPN_LEVEL_LABELS[vpn.level] ?? vpn.level} · ${vpn.running ? 'ativa' : 'parada'}` : 'desligada'} colors={colors} />
          <StatCell label="Bloqueios da VPN" value={String(vpn.blockedCount)} colors={colors} />
        </View>
      </View>

      <TouchableOpacity style={[s.primaryButton, { backgroundColor: colors.primary }]} onPress={goConsumer}>
        <Text style={[s.buttonText, { color: colors.primaryForeground }]}>Abrir aplicativo consumidor</Text>
        <Ionicons name="arrow-forward" size={18} color={colors.primaryForeground} />
      </TouchableOpacity>
      <TouchableOpacity style={s.signOut} onPress={() => { void signOut(); router.replace('/(auth)/sign-in' as any); }}>
        <Text style={[s.signOutText, { color: colors.mutedForeground }]}>Sair da conta</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function StatCell({ label, value, colors }: { label: string; value: string; colors: ReturnType<typeof useColors> }) {
  return (
    <View style={[sc.cell, { backgroundColor: colors.background, borderColor: colors.border }]}>
      <Text style={[sc.value, { color: colors.foreground }]}>{value}</Text>
      <Text style={[sc.label, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

const sc = StyleSheet.create({
  cell: { width: '48%', padding: 12, borderRadius: 14, borderWidth: 1, gap: 4 },
  value: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  label: { fontSize: 11, lineHeight: 15, fontFamily: 'Inter_500Medium' },
});

const s = StyleSheet.create({
  page: { padding: 24, paddingTop: 54, gap: 16 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  logo: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontSize: 10, letterSpacing: 1.2, fontFamily: 'Inter_600SemiBold' },
  title: { fontSize: 26, fontFamily: 'Inter_700Bold', marginTop: 4 },
  subtitle: { fontSize: 14, lineHeight: 21, fontFamily: 'Inter_400Regular', marginBottom: 4 },
  card: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 8 },
  label: { fontSize: 10, letterSpacing: 1, fontFamily: 'Inter_600SemiBold' },
  value: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  note: { fontSize: 12, lineHeight: 18, fontFamily: 'Inter_400Regular' },
  section: { fontSize: 16, fontFamily: 'Inter_600SemiBold' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  primaryButton: { minHeight: 50, borderRadius: 14, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, marginTop: 4 },
  buttonText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  signOut: { alignItems: 'center', paddingVertical: 14 },
  signOutText: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  logRow: { flexDirection: 'row', gap: 10, paddingTop: 10, borderTopWidth: 1 },
  logTitle: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  logMeta: { fontSize: 12, lineHeight: 17, fontFamily: 'Inter_400Regular' },
  ghostButton: { borderWidth: 1, borderRadius: 12, paddingVertical: 11, alignItems: 'center', marginTop: 4 },
  ghostButtonText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  confirmBox: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 12, marginTop: 4 },
  confirmRow: { flexDirection: 'row', gap: 10 },
  confirmButton: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  confirmButtonText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  userRow: { flexDirection: 'row', gap: 12, paddingTop: 10, borderTopWidth: 1 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  blockButton: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
