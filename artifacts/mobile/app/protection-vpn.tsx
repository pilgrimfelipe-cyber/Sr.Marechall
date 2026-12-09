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
  PAUSE_LABELS,
  REFLECTION_MIN_CHARS,
  TRUSTED_STOP_CODE_TTL_MS,
  VPN_DURATIONS,
  VPN_LEVELS,
  useVpn,
  type BlockSeverity,
} from '@/context/VpnContext';
import { VpnDurationPicker } from '@/components/VpnDurationPicker';
import { MarechalImage, marechalPoseForVpn } from '@/components/MarechalImage';
import { ADULT_DOMAINS } from 'sr-marechal-vpn';
import { ESSENTIAL_WHITELIST } from 'sr-marechal-vpn';
import { isGenericBlockedKeyword } from 'sr-marechal-vpn';
import type { VpnLevel } from 'sr-marechal-vpn';

/** Texto do motivo da pausa (genérico — nunca mostra o domínio consultado). */
const PAUSE_REASON_TEXT: Record<string, string> = {
  domain: 'Tentativa de abrir um site adulto bloqueado.',
  keyword: 'Endereço com uma palavra bloqueada.',
  doh: 'Tentativa de contornar o DNS local.',
};

function pauseColor(severity: BlockSeverity, colors: ReturnType<typeof useColors>): string {
  if (severity === 'grave') return colors.destructive;
  if (severity === 'media') return colors.warning;
  return colors.primary;
}

function formatCountdown(until: number, now: number): string {
  const remaining = Math.max(0, until - now);
  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatRemaining(until: number, now: number): string {
  const remaining = Math.max(0, until - now);
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  if (hours > 0) return `${hours}h ${minutes}min restantes`;
  return `${minutes}min restantes`;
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
  // Ativação com duração e desativação com código do contato de confiança.
  const [showDurationPicker, setShowDurationPicker] = useState(false);
  const [showTrustedStop, setShowTrustedStop] = useState(false);
  const [stopCode, setStopCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  // Palavra nova para a lista de palavras-chave bloqueadas.
  const [newKeyword, setNewKeyword] = useState('');

  useEffect(() => {
    if (!vpn.pendingStopAt && !vpn.pendingLevelAt && !vpn.pendingHardActionAt && !vpn.sessionEndsAt && !vpn.pendingStopRequest && !vpn.pauseEndsAt) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [vpn.pendingStopAt, vpn.pendingLevelAt, vpn.pendingHardActionAt, vpn.sessionEndsAt, vpn.pendingStopRequest, vpn.pauseEndsAt]);

  // Pausa de segurança ativa: o acesso bloqueado continua travado e a
  // proteção não pode ser desligada até a contagem acabar.
  const pauseActive = vpn.pauseEndsAt !== null && vpn.pauseEndsAt > now;

  const levelInfo = VPN_LEVELS.find((item) => item.key === vpn.level) ?? VPN_LEVELS[1];
  const desiredLevelInfo = desiredLevel
    ? (VPN_LEVELS.find((item) => item.key === desiredLevel) ?? VPN_LEVELS[1])
    : null;
  const pendingLevelInfo = vpn.pendingLevel
    ? (VPN_LEVELS.find((item) => item.key === vpn.pendingLevel) ?? VPN_LEVELS[1])
    : null;

  /**
   * Ligar: abre o seletor de duração — a VPN nunca liga sem o usuário
   * escolher por quanto tempo. Desligar: abre o fluxo de aprovação do
   * contato de confiança (desativar antes do prazo só com o código dele).
   */
  const handleToggle = () => {
    if (!vpn.supported) {
      Alert.alert(
        'VPN indisponível',
        'A VPN local só funciona num build de desenvolvimento ou no APK. No Expo Go ela não existe — instale o APK do Sr.Marechal para usar a proteção.',
      );
      return;
    }
    if (pauseActive && vpn.pauseEndsAt) {
      Alert.alert(
        'Pausa de segurança ativa',
        `A proteção não pode ser desligada agora. Aguarde ${formatCountdown(vpn.pauseEndsAt, now)} para a pausa acabar.`,
      );
      return;
    }
    if (vpn.running) {
      setShowTrustedStop(true);
    } else {
      setShowDurationPicker(true);
    }
  };

  const handleActivate = (duration: Parameters<typeof vpn.start>[0]) => {
    setShowDurationPicker(false);
    vpn.start(duration);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  /** Gera o código de 6 dígitos para o contato de confiança aprovar. */
  const handleRequestCode = () => {
    const result = vpn.requestTrustedStopCode();
    if (!result.ok) {
      Alert.alert(
        'Sem contato de confiança',
        'Cadastre um contato de confiança na tela Proteção Digital para usar essa opção.',
      );
      return;
    }
    setStopCode(result.code);
    setCodeInput('');
    setCodeError('');
    setShowTrustedStop(true);
  };

  /** Confirma o código do contato: desliga (ou agenda a troca de nível / a ação do Hard). */
  const handleConfirmCode = async () => {
    if (!codeInput.trim()) {
      setCodeError('Digite o código de 6 dígitos que o contato te passou.');
      return;
    }
    if (pauseActive) {
      setCodeError('Pausa de segurança ativa: aguarde a contagem acabar para confirmar o código.');
      return;
    }
    const purpose = desiredLevel ? 'level-change' : vpn.pendingHardAction ? 'hard-action' : 'stop';
    setBusy(true);
    try {
      const result = await vpn.confirmTrustedStopCode(
        codeInput,
        purpose,
        desiredLevel ?? undefined,
      );
      if (!result.ok) {
        if (result.reason === 'code-invalid') setCodeError('Código errado. Confira com o contato e tente de novo.');
        else if (result.reason === 'code-expired') setCodeError('O código venceu (vale 30 minutos). Peça um código novo.');
        else if (result.reason === 'no-request') setCodeError('Nenhum pedido de código ativo. Peça um código novo.');
        else if (result.reason === 'pause-active') setCodeError('Pausa de segurança ativa: aguarde a contagem acabar para confirmar o código.');
        else setCodeError('Não foi possível confirmar o código agora.');
        return;
      }
      setStopCode(null);
      setCodeInput('');
      setCodeError('');
      setShowTrustedStop(false);
      setDesiredLevel(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (result.delayedUntil) {
        Alert.alert(
          'Aprovado pelo contato',
          purpose === 'hard-action'
            ? `A mudança vale em ${Math.round(HARD_UNLOCK_DELAY_MS / 60000)} minutos. Se mudar de ideia, cancele aqui mesmo.`
            : `A VPN será desligada em ${Math.round(HARD_UNLOCK_DELAY_MS / 60000)} minutos. Se mudar de ideia, cancele aqui mesmo.`,
        );
      } else if (purpose === 'hard-action') {
        Alert.alert('Alteração aplicada', 'A mudança pedida no nível Hard foi aplicada.');
      } else {
        Alert.alert('Desativado', 'A proteção foi desativada com a aprovação do contato de confiança.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRequestStop = async (useTrustedContact: boolean) => {
    // Desativar antes do prazo só com o código do contato — em qualquer
    // nível. O caminho da reflexão (Hard) continua abaixo.
    if (useTrustedContact) {
      handleRequestCode();
      return;
    }
    setBusy(true);
    try {
      const result = await vpn.requestStop(reflection, false);
      if (!result.ok) {
        if (result.reason === 'reflection-too-short') {
          Alert.alert(
            'Reflexão curta demais',
            `No nível Hard, escreva uma reflexão com pelo menos ${REFLECTION_MIN_CHARS} caracteres sobre o que está sentindo e o que vai fazer no lugar — ou use a aprovação do contato de confiança.`,
          );
        } else if (result.reason === 'trusted-code-required') {
          setShowTrustedStop(true);
        } else if (result.reason === 'pause-active') {
          Alert.alert(
            'Pausa de segurança ativa',
            `A proteção não pode ser desligada agora. Aguarde ${vpn.pauseEndsAt ? formatCountdown(vpn.pauseEndsAt, now) : ''} para a pausa acabar.`,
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
    if (pauseActive && vpn.pauseEndsAt) {
      Alert.alert(
        'Pausa de segurança ativa',
        `O nível não pode mudar agora. Aguarde ${formatCountdown(vpn.pauseEndsAt, now)} para a pausa acabar.`,
      );
      return;
    }
    const result = vpn.setLevel(level);
    if (!result.ok) {
      if (result.reason === 'trusted-code-required') {
        // Trocar para Low com a sessão ativa é desligar a proteção.
        setShowTrustedStop(true);
        Alert.alert(
          'Aprovação do contato de confiança',
          'Mudar para Low desliga a proteção antes do prazo — só com a aprovação do contato de confiança, pelo código.',
        );
        return;
      }
      // Baixar de Hard exige o desbloqueio do Hard: guarda o pedido e
      // aponta para a seção de desbloqueio abaixo.
      setDesiredLevel(level);
      Alert.alert(
        'Desbloqueio do Hard',
        'Para baixar do nível Hard, complete o desbloqueio do Hard abaixo: escreva a reflexão de 500 caracteres ou use o contato de confiança. A mudança vale depois dos 15 minutos.',
      );
    }
  };

  /**
   * Desligar o SafeSearch no Hard com a proteção ligada não vale na
   * hora: pede o desbloqueio do Hard (reflexão/contato + 15 min), igual
   * ao desligamento. Ligar o SafeSearch é sempre imediato.
   */
  const handleSafeSearchToggle = (value: boolean) => {
    if (value) {
      vpn.setSafeSearch(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return;
    }
    const result = vpn.setSafeSearch(false);
    if (result.ok) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return;
    }
    if (result.reason === 'hard-unlock-required') {
      Alert.alert(
        'Desbloqueio do Hard',
        'Para desligar o SafeSearch no nível Hard, complete o desbloqueio do Hard abaixo: escreva a reflexão de 500 caracteres ou use o contato de confiança. A mudança vale depois dos 15 minutos.',
      );
    } else if (result.reason === 'pause-active') {
      Alert.alert(
        'Pausa de segurança ativa',
        `O SafeSearch não pode ser desligado agora. Aguarde ${vpn.pauseEndsAt ? formatCountdown(vpn.pauseEndsAt, now) : ''} para a pausa acabar.`,
      );
    }
  };

  /** Tirar uma palavra da lista no Hard também exige o desbloqueio do Hard. */
  const handleRemoveKeyword = (word: string) => {
    const result = vpn.removeBlockedKeyword(word);
    if (result.ok) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      return;
    }
    if (result.reason === 'hard-unlock-required') {
      Alert.alert(
        'Desbloqueio do Hard',
        `Para tirar "${word}" da lista de bloqueio no nível Hard, complete o desbloqueio do Hard abaixo: escreva a reflexão de 500 caracteres ou use o contato de confiança. A palavra continua bloqueando até a mudança valer, depois dos 15 minutos.`,
      );
    } else if (result.reason === 'pause-active') {
      Alert.alert(
        'Pausa de segurança ativa',
        `A palavra não pode ser retirada agora. Aguarde ${vpn.pauseEndsAt ? formatCountdown(vpn.pauseEndsAt, now) : ''} para a pausa acabar.`,
      );
    }
  };

  /** Adiciona uma palavra-chave bloqueada (com aviso se já existir ou for inválida). */
  const handleAddKeyword = () => {
    const clean = newKeyword.trim().toLowerCase();
    if (!clean) {
      Alert.alert('Palavra vazia', 'Digite uma palavra para bloquear, por exemplo: mulheres nuas.');
      return;
    }
    if (clean.length > 50) {
      Alert.alert('Palavra longa demais', 'Use no máximo 50 caracteres por palavra.');
      return;
    }
    if (isGenericBlockedKeyword(clean)) {
      Alert.alert(
        'Palavra genérica demais',
        `"${clean}" faz parte de quase todos os endereços (é um final de domínio, como .com), então bloquear essa palavra travaria praticamente toda a internet. Use uma palavra mais específica.`,
      );
      return;
    }
    if (vpn.blockedKeywords.includes(clean)) {
      Alert.alert('Já está na lista', `"${clean}" já é uma palavra bloqueada.`);
      return;
    }
    vpn.addBlockedKeyword(clean);
    setNewKeyword('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  /** Desbloqueio do Hard: desliga, agenda a troca de nível ou aplica a ação pedida. */
  const handleHardUnlock = async (useTrustedContact: boolean) => {
    // Caminho do contato de confiança: gera o código de 6 dígitos — a
    // confirmação do código (abaixo) é que agenda o desligamento, a
    // troca de nível ou a ação pedida, depois dos 15 minutos no Hard.
    if (useTrustedContact) {
      handleRequestCode();
      return;
    }
    // Ação de enfraquecimento pedida (desligar o SafeSearch ou tirar
    // uma palavra da lista): mesma fricção do desligamento.
    if (vpn.pendingHardAction) {
      setBusy(true);
      try {
        const result = await vpn.requestHardAction(vpn.pendingHardAction, reflection, false);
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
          } else if (result.reason === 'pause-active') {
            Alert.alert(
              'Pausa de segurança ativa',
              `A mudança não pode ser pedida agora. Aguarde ${vpn.pauseEndsAt ? formatCountdown(vpn.pauseEndsAt, now) : ''} para a pausa acabar.`,
            );
          }
          return;
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        if (result.delayedUntil) {
          Alert.alert(
            'Mudança agendada',
            `A mudança pedida vale em ${Math.round(HARD_UNLOCK_DELAY_MS / 60000)} minutos. Se mudar de ideia, cancele aqui mesmo.`,
          );
        }
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!desiredLevel) {
      await handleRequestStop(false);
      return;
    }
    setBusy(true);
    try {
      const result = await vpn.requestLevelChange(desiredLevel, reflection, false);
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
        } else if (result.reason === 'pause-active') {
          Alert.alert(
            'Pausa de segurança ativa',
            `A mudança de nível não pode ser pedida agora. Aguarde ${vpn.pauseEndsAt ? formatCountdown(vpn.pauseEndsAt, now) : ''} para a pausa acabar.`,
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
        {/* Marechal Queque e o nível da VPN: bravo no Hard ("agora o
            negócio é sério"), reverência com a mão no peito no Mid/Low,
            pose padrão quando a VPN está desligada. */}
        <View style={[s.marechalBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <MarechalImage pose={marechalPoseForVpn(vpn.running, vpn.level)} size={84} />
          <View style={s.marechalBannerText}>
            <Text style={[s.marechalBannerTitle, { color: colors.foreground }]}>
              {vpn.running && vpn.level === 'hard'
                ? 'Modo Hard — agora o negócio é sério'
                : vpn.running
                  ? `Nível ${levelInfo.label} — proteção ativa`
                  : 'Proteção desligada'}
            </Text>
            <Text style={[s.marechalBannerSub, { color: colors.mutedForeground }]}>
              {vpn.running && vpn.level === 'hard'
                ? 'O Marechal está sério: no Hard, desligar só com o contato de confiança.'
                : vpn.running
                  ? 'O Marechal está de olho: sites adultos bloqueados no DNS.'
                  : 'Ative a VPN escolhendo por quanto tempo ela fica ligada.'}
            </Text>
          </View>
        </View>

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
                    : vpn.pendingHardActionAt
                      ? 'Mudança de proteção agendada'
                      : vpn.running
                        ? 'Protegido'
                        : 'Desligado'}
              </Text>
              <Text style={[s.statusSubtitle, { color: colors.mutedForeground }]}>
                {vpn.pendingStopAt
                  ? `A VPN desliga em ${formatCountdown(vpn.pendingStopAt, now)}`
                  : vpn.pendingLevelAt
                    ? `Muda para ${pendingLevelInfo?.label ?? ''} em ${formatCountdown(vpn.pendingLevelAt, now)}`
                    : vpn.pendingHardActionAt
                      ? `${vpn.pendingHardAction?.kind === 'safesearch-off'
                          ? 'O SafeSearch desliga'
                          : `A palavra “${vpn.pendingHardAction?.kind === 'remove-keyword' ? vpn.pendingHardAction.keyword : ''}” sai da lista`} em ${formatCountdown(vpn.pendingHardActionAt, now)}`
                      : vpn.running && vpn.sessionEndsAt
                        ? `${levelInfo.label} · ${formatRemaining(vpn.sessionEndsAt, now)}`
                        : vpn.running
                          ? `${levelInfo.label} · sem prazo para acabar`
                          : `${levelInfo.label} · ${ADULT_DOMAINS.length} domínios adultos bloqueados`}
              </Text>
            </View>
            <Switch
              value={vpn.running}
              onValueChange={handleToggle}
              disabled={!vpn.supported || busy || Boolean(vpn.pendingStopAt) || pauseActive}
              trackColor={{ false: colors.muted, true: colors.primary + '80' }}
              thumbColor={vpn.running ? colors.primary : '#f4f3f4'}
            />
          </View>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            {vpn.blockedCount} bloqueio(s) registrado(s) neste aparelho (só a quantidade — nenhum histórico de navegação é salvo).
          </Text>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            A VPN nunca liga sozinha: você ativa na home, escolhendo por quanto tempo
            (1 hora, 3 horas, 12 horas, 24 horas ou Indefinido). Ao acabar o prazo,
            desliga sozinha.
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
          {vpn.pendingHardActionAt && (
            <TouchableOpacity
              style={[s.cancelButton, { backgroundColor: colors.muted }]}
              onPress={vpn.cancelPendingHardAction}
            >
              <Text style={[s.cancelText, { color: colors.foreground }]}>Cancelar mudança agendada</Text>
            </TouchableOpacity>
          )}
        </View>

        {pauseActive && vpn.pauseSeverity && vpn.pauseEndsAt && vpn.pauseDurationMs !== null && (
          <View
            style={[
              s.pauseCard,
              {
                backgroundColor: pauseColor(vpn.pauseSeverity, colors) + '14',
                borderColor: pauseColor(vpn.pauseSeverity, colors) + '60',
              },
            ]}
          >
            <View style={s.statusRow}>
              <View style={[s.statusIcon, { backgroundColor: pauseColor(vpn.pauseSeverity, colors) + '20' }]}>
                <Ionicons name="timer-outline" size={26} color={pauseColor(vpn.pauseSeverity, colors)} />
              </View>
              <View style={s.statusInfo}>
                <Text style={[s.statusTitle, { color: colors.foreground }]}>Pausa de segurança</Text>
                <Text style={[s.statusSubtitle, { color: colors.mutedForeground }]}>
                  Gravidade {PAUSE_LABELS[vpn.pauseSeverity]} ·{' '}
                  {vpn.pauseReason ? (PAUSE_REASON_TEXT[vpn.pauseReason] ?? '') : ''}
                </Text>
              </View>
              <Text style={[s.pauseCountdown, { color: pauseColor(vpn.pauseSeverity, colors) }]}>
                {formatCountdown(vpn.pauseEndsAt, now)}
              </Text>
            </View>
            <Text style={[s.hint, { color: colors.mutedForeground }]}>
              O acesso bloqueado continua travado até a contagem acabar, e a proteção
              não pode ser desligada durante a pausa. O resto do app continua
              funcionando normalmente — Comodoro, hábitos e diário não são afetados.
            </Text>
          </View>
        )}

        {vpn.blockHistory.length > 0 && (
          <>
            <Text style={[s.section, { color: colors.foreground }]}>Histórico de pausas</Text>
            <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {vpn.blockHistory.map((event, index) => (
                <View key={`${event.at}-${index}`} style={s.historyRow}>
                  <Ionicons
                    name="shield-checkmark"
                    size={18}
                    color={pauseColor(event.severity, colors)}
                  />
                  <View style={s.statusInfo}>
                    <Text style={[s.whitelistText, { color: colors.foreground }]}>
                      {PAUSE_LABELS[event.severity]} · {Math.round(event.durationMs / 60000)} min
                    </Text>
                    <Text style={[s.statusSubtitle, { color: colors.mutedForeground }]}>
                      {new Date(event.at).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {PAUSE_REASON_TEXT[event.reason] ?? ''}
                    </Text>
                  </View>
                </View>
              ))}
              <Text style={[s.hint, { color: colors.mutedForeground }]}>
                Só a gravidade, a duração e o motivo são guardados — nenhum endereço
                ou histórico de navegação é salvo.
              </Text>
            </View>
          </>
        )}

        {/* Durante a pausa de segurança, a seção do código some: a
            proteção não pode ser desligada até a contagem acabar. */}
        {vpn.running && !vpn.pendingStopAt && !pauseActive && (
          <>
            <Text style={[s.section, { color: colors.foreground }]}>Desativar antes do prazo</Text>
            <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[s.hint, { color: colors.mutedForeground }]}>
                A proteção só desliga antes do prazo com a aprovação do contato de confiança
                {vpn.trustedContactEmail ? ` (${vpn.trustedContactName || vpn.trustedContactEmail})` : ''}.
                Quando o prazo acaba, ela desliga sozinha — sem precisar de aprovação.
              </Text>
              {!vpn.trustedContactEmail ? (
                <>
                  <Text style={[s.hint, { color: colors.foreground }]}>
                    Nenhum contato de confiança cadastrado. Cadastre um na tela Proteção Digital
                    para poder desativar antes do prazo.
                  </Text>
                  <TouchableOpacity
                    style={[s.actionButton, { backgroundColor: colors.primary }]}
                    onPress={() => router.push('/protection' as never)}
                  >
                    <Text style={[s.actionText, { color: colors.primaryForeground }]}>Cadastrar contato de confiança</Text>
                  </TouchableOpacity>
                </>
              ) : !stopCode ? (
                <TouchableOpacity
                  style={[s.actionButton, { backgroundColor: colors.primary }]}
                  onPress={handleRequestCode}
                  disabled={busy}
                >
                  <Text style={[s.actionText, { color: colors.primaryForeground }]}>Pedir código de aprovação</Text>
                </TouchableOpacity>
              ) : (
                <>
                  <Text style={[s.hint, { color: colors.foreground }]}>
                    Mostre este código a {vpn.trustedContactName || vpn.trustedContactEmail} e peça
                    para ele confirmar que aprova a desativação:
                  </Text>
                  <View style={[s.codeBox, { backgroundColor: colors.background, borderColor: colors.primary }]}>
                    <Text style={[s.codeText, { color: colors.primary }]}>{stopCode}</Text>
                  </View>
                  <Text style={[s.hint, { color: colors.mutedForeground }]}>
                    O código vale {Math.round(TRUSTED_STOP_CODE_TTL_MS / 60000)} minutos
                    {vpn.pendingStopRequest ? ` (vence em ${formatCountdown(vpn.pendingStopRequest.expiresAt, now)})` : ''}.
                    Ele NÃO foi enviado por e-mail — ainda não há envio automático. Passe o
                    código ao contato por mensagem ou ligação e digite aqui o código que ele
                    te confirmou.
                  </Text>
                  <TextInput
                    style={[s.codeInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                    placeholder="Digite o código de 6 dígitos"
                    placeholderTextColor={colors.mutedForeground}
                    value={codeInput}
                    onChangeText={(value) => { setCodeInput(value.replace(/[^0-9]/g, '').slice(0, 6)); setCodeError(''); }}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  {codeError ? (
                    <Text style={[s.hint, { color: colors.destructive }]}>{codeError}</Text>
                  ) : null}
                  <TouchableOpacity
                    style={[s.actionButton, { backgroundColor: colors.primary }]}
                    onPress={() => void handleConfirmCode()}
                    disabled={busy}
                  >
                    <Text style={[s.actionText, { color: colors.primaryForeground }]}>
                      {desiredLevel
                        ? `Confirmar código e agendar mudança para ${desiredLevelInfo?.label ?? ''}`
                        : vpn.pendingHardAction
                          ? 'Confirmar código e agendar a mudança'
                          : 'Confirmar código e desativar'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.cancelButton, { backgroundColor: colors.muted }]}
                    onPress={() => {
                      vpn.cancelTrustedStopRequest();
                      setStopCode(null);
                      setCodeInput('');
                      setCodeError('');
                    }}
                  >
                    <Text style={[s.cancelText, { color: colors.foreground }]}>Cancelar pedido de código</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </>
        )}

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

        <Text style={[s.section, { color: colors.foreground }]}>SafeSearch</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.statusRow}>
            <View style={[s.statusIcon, { backgroundColor: vpn.safeSearch ? colors.primary + '20' : colors.muted }]}>
              <Ionicons
                name={vpn.safeSearch ? 'search' : 'search-outline'}
                size={26}
                color={vpn.safeSearch ? colors.primary : colors.mutedForeground}
              />
            </View>
            <View style={s.statusInfo}>
              <Text style={[s.statusTitle, { color: colors.foreground }]}>SafeSearch</Text>
              <Text style={[s.statusSubtitle, { color: colors.mutedForeground }]}>
                {vpn.safeSearch ? 'Ligado — busca segura e DNS de família' : 'Desligado — DNS comum'}
              </Text>
            </View>
            <Switch
              value={vpn.safeSearch}
              onValueChange={handleSafeSearchToggle}
              disabled={!vpn.supported || pauseActive}
              trackColor={{ false: colors.muted, true: colors.primary + '80' }}
              thumbColor={vpn.safeSearch ? colors.primary : '#f4f3f4'}
            />
          </View>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            Ligado, as consultas usam DNS de família — Cloudflare 1.1.1.3 e OpenDNS
            FamilyShield, que bloqueiam sites adultos em todos os aparelhos da rede — e
            Google, Bing e DuckDuckGo são forçados para a busca segura. Desligado, volta
            para o DNS comum (Cloudflare 1.1.1.1 e Google 8.8.8.8). A mudança reinicia
            a VPN para valer na hora; a lista de bloqueio de sites continua valendo
            dos dois jeitos. No nível Hard, desligar o SafeSearch exige o desbloqueio
            do Hard (reflexão ou contato de confiança + 15 minutos).
          </Text>
        </View>

        <Text style={[s.section, { color: colors.foreground }]}>Palavras bloqueadas</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            Quando um site tiver uma dessas palavras no endereço, o aplicativo trava o
            acesso — o site aparece como se não existisse — e a tentativa conta no
            contador de bloqueios, igual ao bloqueio de sites adultos. Exemplo: ao
            cadastrar &ldquo;mulheres nuas&rdquo;, qualquer endereço com essas palavras
            é bloqueado.
          </Text>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            O que esta função NÃO faz: ela não lê o texto que você digita numa busca.
            A busca do Google, do Bing ou de outro site viaja criptografada (HTTPS) e
            o app não descriptografa nada — por isso a palavra trava o ENDEREÇO do
            site, não a palavra digitada na busca. Os resultados de busca em si são
            cobertos pelo SafeSearch, que deixa a busca em modo seguro.
          </Text>
          <View style={s.keywordRow}>
            <TextInput
              style={[s.keywordInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
              placeholder="Ex.: mulheres nuas"
              placeholderTextColor={colors.mutedForeground}
              value={newKeyword}
              onChangeText={setNewKeyword}
              onSubmitEditing={handleAddKeyword}
              returnKeyType="done"
              maxLength={50}
            />
            <TouchableOpacity
              style={[s.keywordAddButton, { backgroundColor: colors.primary }]}
              onPress={handleAddKeyword}
            >
              <Text style={[s.actionText, { color: colors.primaryForeground }]}>Adicionar</Text>
            </TouchableOpacity>
          </View>
          {vpn.blockedKeywords.length === 0 ? (
            <Text style={[s.hint, { color: colors.mutedForeground }]}>
              Nenhuma palavra cadastrada — nenhum endereço é travado por palavra-chave.
            </Text>
          ) : (
            <View style={s.chipsWrap}>
              {vpn.blockedKeywords.map((word) => (
                <View key={word} style={[s.chip, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <Text style={[s.chipText, { color: colors.foreground }]}>{word}</Text>
                  <TouchableOpacity
                    onPress={() => handleRemoveKeyword(word)}
                    disabled={pauseActive}
                    accessibilityLabel={`Remover palavra ${word}`}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons name="close" size={16} color={colors.mutedForeground} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            {vpn.blockedKeywords.length} palavra(s) bloqueada(s). Com a VPN ligada, a
            mudança vale na hora (o serviço reinicia sozinho para aplicar); com ela
            desligada, vale na próxima ativação. No nível Hard, tirar uma palavra
            da lista exige o desbloqueio do Hard (reflexão ou contato de confiança
            + 15 minutos).
          </Text>
        </View>

        {/* Durante a pausa de segurança, o desbloqueio do Hard some: nada
            pode ser desligado ou enfraquecido até a contagem acabar. */}
        {(vpn.running || vpn.enabled) && vpn.level === 'hard' && !vpn.pendingStopAt && !pauseActive && (
          <>
            <Text style={[s.section, { color: colors.foreground }]}>
              {vpn.pendingHardAction ? 'Para mudar no nível Hard' : 'Para desligar no nível Hard'}
            </Text>
            <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {vpn.pendingHardAction && (
                <>
                  <Text style={[s.hint, { color: colors.foreground }]}>
                    {vpn.pendingHardAction.kind === 'safesearch-off'
                      ? 'Você pediu para desligar o SafeSearch. Complete o desbloqueio abaixo para agendar — ele desliga depois dos 15 minutos.'
                      : `Você pediu para tirar “${vpn.pendingHardAction.keyword}” da lista de palavras bloqueadas. Complete o desbloqueio abaixo para agendar — a palavra continua bloqueando até a mudança valer, depois dos 15 minutos.`}
                  </Text>
                  <TouchableOpacity
                    style={[s.cancelButton, { backgroundColor: colors.muted }]}
                    onPress={vpn.cancelPendingHardAction}
                  >
                    <Text style={[s.cancelText, { color: colors.foreground }]}>Cancelar pedido de mudança</Text>
                  </TouchableOpacity>
                </>
              )}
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
                sentindo e o que vai fazer no lugar. Depois de enviar,{' '}
                {vpn.pendingHardAction
                  ? 'a mudança pedida vale em 15 minutos.'
                  : 'a VPN desliga em 15 minutos.'}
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
                  {vpn.pendingHardAction
                    ? 'Enviar reflexão e agendar a mudança'
                    : desiredLevel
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
                A aprovação do contato é por código de 6 dígitos: peça o código acima, na
                seção “Desativar antes do prazo”, e confirme aqui. O envio automático por
                e-mail depende de um serviço externo, ainda não configurado.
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
            A VPN é local: ela só intercepta consultas DNS neste aparelho e responde que o domínio
            bloqueado não existe. O tráfego dos sites não passa por um servidor VPN nosso e HTTPS não
            é descriptografado. As consultas permitidas, porém, são encaminhadas a resolvedores DNS
            externos; eles recebem o nome do domínio consultado, não a URL completa nem o conteúdo.
            Com o SafeSearch ligado, o serviço usa DNS de família e força Google, Bing e DuckDuckGo
            para a busca segura. Palavras-chave com 4 ou mais caracteres são procuradas dentro do
            domínio; palavras menores precisam corresponder a um rótulo inteiro. Isso bloqueia o
            endereço do site, não o texto digitado numa busca HTTPS. Você pode desligar a VPN nas
            Configurações do Android ou desinstalar o app —
            nenhum bloqueio é 100% à prova de desinstalação sem gerenciamento corporativo.
          </Text>
          <Text style={[s.hint, { color: colors.mutedForeground, marginTop: 8 }]}>
            Nos níveis Mid e Hard, se os resolvedores configurados falharem, o DNS não recebe resposta:
            a proteção prioriza não contornar o filtro. No Low, o DNS da operadora ou do Wi-Fi pode ser
            usado como reserva, mas pode não aplicar o filtro de família do SafeSearch. Esta versão não
            filtra IPv6 nem DoH/DoT por IP literal; DNS privado do Android ou DNS seguro do navegador
            também podem contornar o filtro em algumas configurações ou quando o IP já está em cache.
          </Text>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            Depois de reiniciar o celular, a proteção não volta sozinha: ative de novo na
            home, escolhendo por quanto tempo. O &ldquo;Always-on VPN&rdquo; é uma configuração que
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
      <VpnDurationPicker
        visible={showDurationPicker}
        onClose={() => setShowDurationPicker(false)}
        onSelect={handleActivate}
      />
    </>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16 },
  marechalBanner: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 16 },
  marechalBannerText: { flex: 1, gap: 4 },
  marechalBannerTitle: { fontSize: 15, fontFamily: 'Inter_700Bold' },
  marechalBannerSub: { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  notice: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, alignItems: 'flex-start', marginBottom: 16 },
  noticeText: { flex: 1, fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 21 },
  statusCard: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10, marginBottom: 8 },
  pauseCard: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10, marginBottom: 8 },
  pauseCountdown: { fontSize: 24, fontFamily: 'Inter_700Bold' },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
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
  codeBox: { borderWidth: 1.5, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  codeText: { fontSize: 32, fontFamily: 'Inter_700Bold', letterSpacing: 8 },
  codeInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontSize: 18, fontFamily: 'Inter_600SemiBold', textAlign: 'center', letterSpacing: 6 },
  counter: { fontSize: 11, fontFamily: 'Inter_500Medium', textAlign: 'right' },
  actionButton: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  actionText: { fontSize: 13, fontFamily: 'Inter_600SemiBold', textAlign: 'center', paddingHorizontal: 10 },
  whitelistRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 3 },
  whitelistText: { fontSize: 14, fontFamily: 'Inter_500Medium' },
  keywordRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  keywordInput: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, fontFamily: 'Inter_400Regular' },
  keywordAddButton: { borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingVertical: 6, paddingLeft: 12, paddingRight: 8 },
  chipText: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  linkButton: { paddingTop: 4 },
  linkText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
});
