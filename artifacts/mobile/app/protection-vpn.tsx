import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useColors } from '@/hooks/useColors';
import {
  HARD_UNLOCK_DELAY_MS,
  REFLECTION_MIN_CHARS,
  VPN_LEVELS,
  useVpn,
} from '@/context/VpnContext';
import { ADULT_DOMAINS } from 'sr-marechal-vpn';
import { ESSENTIAL_WHITELIST } from 'sr-marechal-vpn';
import type { VpnLevel } from 'sr-marechal-vpn';

function formatCountdown(until: number, now: number): string {
  const remaining = Math.max(0, until - now);
  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export default function ProtectionVpnScreen() {
  const colors = useColors();
  const router = useRouter();
  const vpn = useVpn();
  const [reflection, setReflection] = useState('');
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  // Nível pedido enquanto o Hard bloqueia a troca direta: o desbloqueio
  // do Hard abaixo (reflexão/contato + 15 min) agenda a mudança.
  const [desiredLevel, setDesiredLevel] = useState<VpnLevel | null>(null);

  useEffect(() => {
    if (!vpn.pendingStopAt && !vpn.pendingLevelAt) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [vpn.pendingStopAt, vpn.pendingLevelAt]);

  const levelInfo = VPN_LEVELS.find((item) => item.key === vpn.level) ?? VPN_LEVELS[1];
  const desiredLevelInfo = desiredLevel
    ? (VPN_LEVELS.find((item) => item.key === desiredLevel) ?? VPN_LEVELS[1])
    : null;
  const pendingLevelInfo = vpn.pendingLevel
    ? (VPN_LEVELS.find((item) => item.key === vpn.pendingLevel) ?? VPN_LEVELS[1])
    : null;

  const handleToggle = () => {
    if (!vpn.supported) {
      Alert.alert(
        'VPN indisponível',
        'A VPN local só funciona num build de desenvolvimento ou no APK. No Expo Go ela não existe — instale o APK do Sr.Marechal para usar a proteção.',
      );
      return;
    }
    if (vpn.running) {
      void handleRequestStop(false);
    } else {
      vpn.start();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const handleRequestStop = async (useTrustedContact: boolean) => {
    setBusy(true);
    try {
      const result = await vpn.requestStop(reflection, useTrustedContact);
      if (!result.ok) {
        if (result.reason === 'reflection-too-short') {
          Alert.alert(
            'Reflexão curta demais',
            `No nível Hard, escreva uma reflexão com pelo menos ${REFLECTION_MIN_CHARS} caracteres sobre o que está sentindo e o que vai fazer no lugar — ou use a aprovação do contato de confiança.`,
          );
        } else if (result.reason === 'no-trusted-contact') {
          Alert.alert(
            'Sem contato de confiança',
            'Cadastre um contato de confiança na tela Proteção Digital para usar essa opção.',
          );
        }
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (result.delayedUntil) {
        Alert.alert(
          'Desligamento agendado',
          `A VPN será desligada em ${Math.round(HARD_UNLOCK_DELAY_MS / 60000)} minutos. Se mudar de ideia, cancele aqui mesmo.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLevelPress = (level: VpnLevel) => {
    const result = vpn.setLevel(level);
    if (!result.ok) {
      // Baixar de Hard exige o desbloqueio do Hard: guarda o pedido e
      // aponta para a seção de desbloqueio abaixo.
      setDesiredLevel(level);
      Alert.alert(
        'Desbloqueio do Hard',
        'Para baixar do nível Hard, complete o desbloqueio do Hard abaixo: escreva a reflexão de 500 caracteres ou use o contato de confiança. A mudança vale depois dos 15 minutos.',
      );
    }
  };

  /** Desbloqueio do Hard: desliga ou (com nível pedido) agenda a troca. */
  const handleHardUnlock = async (useTrustedContact: boolean) => {
    if (!desiredLevel) {
      await handleRequestStop(useTrustedContact);
      return;
    }
    setBusy(true);
    try {
      const result = await vpn.requestLevelChange(desiredLevel, reflection, useTrustedContact);
      if (!result.ok) {
        if (result.reason === 'reflection-too-short') {
          Alert.alert(
            'Reflexão curta demais',
            `No nível Hard, escreva uma reflexão com pelo menos ${REFLECTION_MIN_CHARS} caracteres sobre o que está sentindo e o que vai fazer no lugar — ou use a aprovação do contato de confiança.`,
          );
        } else if (result.reason === 'no-trusted-contact') {
          Alert.alert(
            'Sem contato de confiança',
            'Cadastre um contato de confiança na tela Proteção Digital para usar essa opção.',
          );
        }
        return;
      }
      const label = desiredLevelInfo?.label ?? desiredLevel;
      setDesiredLevel(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (result.delayedUntil) {
        Alert.alert(
          'Mudança de nível agendada',
          `O nível muda para ${label} em ${Math.round(HARD_UNLOCK_DELAY_MS / 60000)} minutos. Se mudar de ideia, cancele aqui mesmo.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'VPN — Bloqueio de sites',
          headerBackTitle: 'Voltar',
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { color: colors.foreground },
          headerTintColor: colors.primary,
        }}
      />
      <ScrollView style={[s.root, { backgroundColor: colors.background }]} contentContainerStyle={s.content}>
        {!vpn.supported && (
          <View style={[s.notice, { backgroundColor: colors.warning + '18', borderColor: colors.warning + '40' }]}>
            <Ionicons name="warning" size={20} color={colors.warning} />
            <Text style={[s.noticeText, { color: colors.foreground }]}>
              VPN indisponível aqui (Expo Go ou web). Ela só funciona no APK / dev build do Sr.Marechal.
            </Text>
          </View>
        )}

        {vpn.needsConsent && (
          <View style={[s.notice, { backgroundColor: colors.primary + '18', borderColor: colors.primary + '40' }]}>
            <Ionicons name="key" size={20} color={colors.primary} />
            <Text style={[s.noticeText, { color: colors.foreground }]}>
              O Android pediu aprovação para criar a VPN. Aprove a solicitação do sistema para a proteção começar.
            </Text>
          </View>
        )}

        <View style={[s.statusCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.statusRow}>
            <View style={[s.statusIcon, { backgroundColor: vpn.running ? colors.success + '20' : colors.muted }]}>
              <Ionicons
                name={vpn.running ? 'shield-checkmark' : 'shield-outline'}
                size={26}
                color={vpn.running ? colors.success : colors.mutedForeground}
              />
            </View>
            <View style={s.statusInfo}>
              <Text style={[s.statusTitle, { color: colors.foreground }]}>
                {vpn.pendingStopAt
                  ? 'Desligamento agendado'
                  : vpn.pendingLevelAt
                    ? 'Mudança de nível agendada'
                    : vpn.running
                      ? 'Protegido'
                      : 'Desligado'}
              </Text>
              <Text style={[s.statusSubtitle, { color: colors.mutedForeground }]}>
                {vpn.pendingStopAt
                  ? `A VPN desliga em ${formatCountdown(vpn.pendingStopAt, now)}`
                  : vpn.pendingLevelAt
                    ? `Muda para ${pendingLevelInfo?.label ?? ''} em ${formatCountdown(vpn.pendingLevelAt, now)}`
                    : `${levelInfo.label} · ${ADULT_DOMAINS.length} domínios adultos bloqueados`}
              </Text>
            </View>
            <Switch
              value={vpn.running}
              onValueChange={handleToggle}
              disabled={!vpn.supported || busy || Boolean(vpn.pendingStopAt)}
              trackColor={{ false: colors.muted, true: colors.primary + '80' }}
              thumbColor={vpn.running ? colors.primary : '#f4f3f4'}
            />
          </View>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            {vpn.blockedCount} bloqueio(s) registrado(s) neste aparelho (só a quantidade — nenhum histórico de navegação é salvo).
          </Text>
          {vpn.pendingStopAt && (
            <TouchableOpacity
              style={[s.cancelButton, { backgroundColor: colors.muted }]}
              onPress={vpn.cancelPendingStop}
            >
              <Text style={[s.cancelText, { color: colors.foreground }]}>Cancelar desligamento</Text>
            </TouchableOpacity>
          )}
          {vpn.pendingLevelAt && (
            <TouchableOpacity
              style={[s.cancelButton, { backgroundColor: colors.muted }]}
              onPress={vpn.cancelPendingLevelChange}
            >
              <Text style={[s.cancelText, { color: colors.foreground }]}>Cancelar mudança de nível</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={[s.section, { color: colors.foreground }]}>Nível de proteção</Text>
        {VPN_LEVELS.map((item) => {
          const selected = vpn.level === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[
                s.levelCard,
                {
                  backgroundColor: selected ? colors.primary + '14' : colors.card,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
              onPress={() => handleLevelPress(item.key)}
            >
              <Text style={[s.levelTitle, { color: colors.foreground }]}>{item.label}</Text>
              <Text style={[s.levelDescription, { color: colors.mutedForeground }]}>{item.description}</Text>
            </TouchableOpacity>
          );
        })}

        {(vpn.running || vpn.enabled) && vpn.level === 'hard' && !vpn.pendingStopAt && (
          <>
            <Text style={[s.section, { color: colors.foreground }]}>Para desligar no nível Hard</Text>
            <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {desiredLevel && desiredLevelInfo && (
                <>
                  <Text style={[s.hint, { color: colors.foreground }]}>
                    Você pediu para mudar para {desiredLevelInfo.label}. Complete o desbloqueio
                    abaixo para agendar a mudança — ela vale depois dos 15 minutos.
                  </Text>
                  <TouchableOpacity
                    style={[s.cancelButton, { backgroundColor: colors.muted }]}
                    onPress={() => setDesiredLevel(null)}
                  >
                    <Text style={[s.cancelText, { color: colors.foreground }]}>Cancelar pedido de mudança de nível</Text>
                  </TouchableOpacity>
                </>
              )}
              <Text style={[s.hint, { color: colors.mutedForeground }]}>
                Escreva uma reflexão com pelo menos {REFLECTION_MIN_CHARS} caracteres sobre o que está
                sentindo e o que vai fazer no lugar. Depois de enviar, a VPN desliga em 15 minutos.
              </Text>
              <TextInput
                style={[s.reflectionInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="O que estou sentindo agora, o que me levou até aqui e o que vou fazer no lugar..."
                placeholderTextColor={colors.mutedForeground}
                value={reflection}
                onChangeText={setReflection}
                multiline
                maxLength={2000}
              />
              <Text style={[s.counter, { color: colors.mutedForeground }]}>
                {reflection.trim().length}/{REFLECTION_MIN_CHARS} caracteres
              </Text>
              <TouchableOpacity
                style={[s.actionButton, { backgroundColor: colors.primary }]}
                onPress={() => void handleHardUnlock(false)}
                disabled={busy}
              >
                <Text style={[s.actionText, { color: colors.primaryForeground }]}>
                  {desiredLevel
                    ? `Enviar reflexão e agendar mudança para ${desiredLevelInfo?.label ?? ''}`
                    : 'Enviar reflexão e agendar desligamento'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.actionButton, { backgroundColor: colors.muted }]}
                onPress={() => void handleHardUnlock(true)}
                disabled={busy || !vpn.trustedContactEmail}
              >
                <Text style={[s.actionText, { color: colors.foreground }]}>
                  {vpn.trustedContactEmail
                    ? `Pedir aprovação de ${vpn.trustedContactName || vpn.trustedContactEmail}`
                    : 'Aprovação do contato de confiança (cadastre um contato primeiro)'}
                </Text>
              </TouchableOpacity>
              <Text style={[s.hint, { color: colors.mutedForeground }]}>
                A aprovação do contato ainda não envia e-mail automático — fale com a pessoa e confirme
                aqui que ela aprovou. O envio automático depende de um serviço externo, ainda não configurado.
              </Text>
            </View>
          </>
        )}

        <Text style={[s.section, { color: colors.foreground }]}>Sempre liberados</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {ESSENTIAL_WHITELIST.map((service) => (
            <View key={service.id} style={s.whitelistRow}>
              <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              <Text style={[s.whitelistText, { color: colors.foreground }]}>{service.label}</Text>
            </View>
          ))}
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            Emergências, ligações, bancos, e-mail, mapas e a Play Store nunca são bloqueados, em nenhum nível.
          </Text>
        </View>

        <Text style={[s.section, { color: colors.foreground }]}>O que a VPN faz — e o que não faz</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            A VPN é local: ela só intercepta consultas de DNS neste aparelho e responde que o site
            bloqueado não existe. Ela não envia sua navegação para nenhum servidor, não lê o conteúdo
            dos sites e não descriptografa HTTPS. Você pode desligá-la nas Configurações do Android ou
            desinstalar o app — nenhum bloqueio é 100% à prova de desinstalação sem gerenciamento corporativo.
          </Text>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            Depois de reiniciar o celular, abra o app para a proteção voltar: o Android não deixa o
            app ligar a VPN sozinho após o reboot. O &ldquo;Always-on VPN&rdquo; é uma configuração que
            você mesmo liga nas Configurações do Android, em Rede e internet → VPN → Sr.Marechal.
          </Text>
          <TouchableOpacity
            style={[s.linkButton]}
            onPress={() => router.push('/protection' as never)}
          >
            <Text style={[s.linkText, { color: colors.primary }]}>Voltar para Proteção Digital</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16 },
  notice: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, alignItems: 'flex-start', marginBottom: 16 },
  noticeText: { flex: 1, fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 21 },
  statusCard: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10, marginBottom: 8 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  statusInfo: { flex: 1, gap: 2 },
  statusTitle: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  statusSubtitle: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  hint: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 20 },
  cancelButton: { borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  cancelText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  section: { fontSize: 17, fontFamily: 'Inter_700Bold', marginBottom: 10, marginTop: 12 },
  levelCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 4, marginBottom: 8 },
  levelTitle: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  levelDescription: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 12, marginBottom: 8 },
  reflectionInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, fontFamily: 'Inter_400Regular', minHeight: 110, textAlignVertical: 'top' },
  counter: { fontSize: 11, fontFamily: 'Inter_500Medium', textAlign: 'right' },
  actionButton: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  actionText: { fontSize: 13, fontFamily: 'Inter_600SemiBold', textAlign: 'center', paddingHorizontal: 10 },
  whitelistRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 3 },
  whitelistText: { fontSize: 14, fontFamily: 'Inter_500Medium' },
  linkButton: { paddingTop: 4 },
  linkText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
});
