import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth, useClerk, useUser } from '@clerk/expo';
import { useColors } from '@/hooks/useColors';
import { MarechalImage } from '@/components/MarechalImage';
import { getAdminAccess } from '@workspace/api-client-react';
import { isPrimaryAdminEmail, loadAccessBlock, recordAccessEntry } from '@/utils/adminAccess';

export default function EntryScreen() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [checkingRole, setCheckingRole] = useState(false);
  const [adminDenied, setAdminDenied] = useState(false);
  const [accessBlocked, setAccessBlocked] = useState(false);
  // Registra a entrada uma só vez por abertura do app, por conta.
  const recordedForRef = useRef<string | null>(null);

  const email = user?.primaryEmailAddress?.emailAddress ?? 'Conta autenticada';

  useEffect(() => {
    let active = true;
    if (!isLoaded || !isSignedIn) return;
    setCheckingRole(true);
    (async () => {
      // 1) Histórico de acessos (admin v1): registra a entrada localmente,
      // uma só vez por conta a cada minuto (evita duplicar em re-render).
      const recordKey = `${email}:${new Date().toISOString().slice(0, 16)}`;
      if (recordedForRef.current !== recordKey) {
        recordedForRef.current = recordKey;
        void recordAccessEntry('login', email);
      }
      // 2) Bloqueio de acesso (admin v1): quem bloqueou pode liberar mesmo
      // se o servidor estiver indisponível; qualquer outra conta fica fora.
      const block = await loadAccessBlock();
      let isAdministrator = isPrimaryAdminEmail(email);
      try {
        const token = await getToken();
        const result = await getAdminAccess(token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
        isAdministrator = isAdministrator || result.isAdministrator;
      } catch {
        // Sem servidor, vale o fallback local (e-mail principal de admin).
      }
      if (!active) return;
      const canAdmin = isAdministrator || (block.blockedBy !== null && block.blockedBy === email);
      if (block.blocked && !canAdmin) {
        setAccessBlocked(true);
        setCheckingRole(false);
        return;
      }
      if (params.mode === 'admin' && !isAdministrator) {
        setAdminDenied(true);
        setCheckingRole(false);
        return;
      }
      router.replace((isAdministrator ? '/admin' : '/(tabs)') as any);
      if (active) setCheckingRole(false);
    })();
    return () => { active = false; };
  }, [isLoaded, isSignedIn, getToken, params.mode, router, user?.id, email]);

  if (!isLoaded) return <View style={[s.center, { backgroundColor: colors.background }]}><ActivityIndicator color={colors.primary} /></View>;
  if (!isSignedIn) return <Redirect href={'/(auth)/sign-in' as any} />;

  if (accessBlocked) {
    return (
      <View style={[s.center, { backgroundColor: colors.background, padding: 28 }]}>
        <Text style={[s.title, { color: colors.foreground }]}>Acesso bloqueado</Text>
        <Text style={[s.message, { color: colors.mutedForeground }]}>O acesso a este aparelho foi bloqueado pelo administrador. Seus dados não foram apagados. Para voltar a entrar, peça a liberação à conta administradora.</Text>
        <TouchableOpacity style={[s.button, { backgroundColor: colors.primary }]} onPress={() => { void signOut(); router.replace('/(auth)/sign-in' as any); }}>
          <Text style={[s.buttonText, { color: colors.primaryForeground }]}>Sair da conta</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (adminDenied) {
    return (
      <View style={[s.center, { backgroundColor: colors.background, padding: 28 }]}>
        <Text style={[s.title, { color: colors.foreground }]}>Acesso administrativo não autorizado</Text>
        <Text style={[s.message, { color: colors.mutedForeground }]}>Esta área está disponível somente para a conta administradora autorizada.</Text>
        <TouchableOpacity style={[s.button, { backgroundColor: colors.primary }]} onPress={() => router.replace('/(tabs)' as any)}>
          <Text style={[s.buttonText, { color: colors.primaryForeground }]}>Continuar como consumidor</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[s.center, { backgroundColor: colors.background }]}>
      <MarechalImage pose="novoAcenando" size={150} />
      <Text style={[s.title, { color: colors.foreground }]}>Sr.Marechal</Text>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  title: { textAlign: 'center', fontSize: 21, fontFamily: 'Inter_700Bold' },
  message: { textAlign: 'center', fontSize: 14, lineHeight: 21, fontFamily: 'Inter_400Regular' },
  button: { marginTop: 8, paddingVertical: 13, paddingHorizontal: 18, borderRadius: 14 },
  buttonText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
});
