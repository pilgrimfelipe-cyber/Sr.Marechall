import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth, useClerk, useUser } from '@clerk/expo';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { getAdminMaintenance, type MaintenanceStatus } from '@workspace/api-client-react';
import { formatTimeBR } from '@/utils/locale';

export default function AdminMaintenanceScreen() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();
  const colors = useColors();
  const [status, setStatus] = useState<MaintenanceStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);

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

  useEffect(() => { void load(); }, [load]);

  const goConsumer = () => router.replace('/(tabs)');
  const email = user?.primaryEmailAddress?.emailAddress ?? 'Conta autenticada';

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
        <Text style={[s.note, { color: colors.mutedForeground }]}>A permissão é confirmada pelo servidor com o e-mail verificado da conta.</Text>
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
});
