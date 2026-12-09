import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addVpnStatusListener,
  getNativeVpnModule,
  getVpnStatus,
  isVpnSupported,
  startNativeVpn,
  stopNativeVpn,
  type VpnLevel,
  type VpnStatus,
} from 'sr-marechal-vpn';
import { useApp } from './AppContext';

/**
 * Estado global da VPN local do Sr.Marechal.
 *
 * Regras de fricção para desligar:
 * - Low: desliga na hora.
 * - Mid: desliga após confirmação na tela.
 * - Hard: exige reflexão escrita (mínimo 500 caracteres) OU contato de
 *   confiança cadastrado, e ainda há um atraso de 15 minutos antes do
 *   desligamento valer. O atraso existe para a vontade passar; a reflexão
 *   fica salva só neste aparelho.
 *
 * Baixar de Hard para Mid/Low exige o MESMO desbloqueio do desligamento
 * (reflexão ou contato de confiança + 15 min): trocar de nível não pode
 * ser um atalho para enfraquecer a proteção. Ver `requestLevelChange`.
 *
 * Limites honestos: o usuário pode desligar a VPN nas Configurações do
 * Android ou desinstalar o app. Isso não é um defeito escondido — é o
 * limite de qualquer app sem gerenciamento corporativo (MDM).
 *
 * Temporizador de desligamento (Hard): o prazo vive só no JS
 * (AsyncStorage + setTimeout) — o serviço nativo não o conhece. Se o app
 * for fechado e nunca mais aberto, a VPN continua rodando depois do
 * prazo; o lado nativo precisa receber o prazo para valer sozinho
 * (item 2.2 da auditoria, pendente no Kotlin). Ao reabrir o app o prazo
 * é rearmado; se já venceu com o app fechado, a proteção NÃO religa
 * sozinha — o pedido era desligar.
 *
 * Nível salvo x nível nativo (item 2.3): se o Android reiniciar o
 * serviço sozinho (intent nulo), o Kotlin volta no nível padrão (Mid)
 * em vez do nível salvo. O JS detecta a divergência pelo status nativo
 * e reinicia o serviço com o nível salvo; a correção definitiva é o
 * Kotlin ler o nível salvo quando o intent for nulo.
 */

export const VPN_LEVELS: { key: VpnLevel; label: string; description: string }[] = [
  {
    key: 'low',
    label: 'Low — leve',
    description: 'VPN desligada por padrão. Ligue quando quiser: o bloqueio é só local, por DNS, sem filtro de IA neste build.',
  },
  {
    key: 'mid',
    label: 'Mid — equilibrado',
    description: 'VPN ligada ao abrir o app. Desligar exige apenas confirmar na tela.',
  },
  {
    key: 'hard',
    label: 'Hard — rigoroso',
    description: 'A VPN liga ao abrir o app e só desliga com reflexão de 500 caracteres ou contato de confiança, mais 15 minutos de espera. Depois de reiniciar o celular, abra o app para a proteção voltar.',
  },
];

export const REFLECTION_MIN_CHARS = 500;
export const HARD_UNLOCK_DELAY_MS = 15 * 60 * 1000;

const STORAGE_KEY = '@srmarechal/vpn/settings';

interface VpnSettings {
  level: VpnLevel;
  enabled: boolean;
  blockedCount: number;
  pendingStopAt: number | null;
  pendingStopMethod: 'reflection' | 'trusted-contact' | null;
  pendingLevel: VpnLevel | null;
  pendingLevelAt: number | null;
}

const DEFAULT_SETTINGS: VpnSettings = {
  level: 'mid',
  enabled: true,
  blockedCount: 0,
  pendingStopAt: null,
  pendingStopMethod: null,
  pendingLevel: null,
  pendingLevelAt: null,
};

export type StopRequestResult =
  | { ok: true; delayedUntil: number | null }
  | { ok: false; reason: 'reflection-too-short' | 'no-trusted-contact' | 'vpn-not-supported' };

export type SetLevelResult =
  | { ok: true; delayedUntil: null }
  | { ok: false; reason: 'hard-unlock-required' };

export type LevelChangeResult =
  | { ok: true; delayedUntil: number | null }
  | { ok: false; reason: 'reflection-too-short' | 'no-trusted-contact' | 'vpn-not-supported' };

interface VpnContextType {
  supported: boolean;
  level: VpnLevel;
  enabled: boolean;
  running: boolean;
  blockedCount: number;
  needsConsent: boolean;
  pendingStopAt: number | null;
  pendingStopMethod: VpnSettings['pendingStopMethod'];
  pendingLevel: VpnLevel | null;
  pendingLevelAt: number | null;
  trustedContactName: string;
  trustedContactEmail: string;
  /** Troca de nível imediata; recusa baixar de Hard sem desbloqueio. */
  setLevel: (level: VpnLevel) => SetLevelResult;
  start: () => void;
  /** Pede o desligamento respeitando a fricção do nível atual. */
  requestStop: (reflection: string, useTrustedContact?: boolean) => Promise<StopRequestResult>;
  /** Baixar de Hard com o desbloqueio do Hard (reflexão/contato + 15 min). */
  requestLevelChange: (level: VpnLevel, reflection: string, useTrustedContact?: boolean) => Promise<LevelChangeResult>;
  cancelPendingStop: () => void;
  cancelPendingLevelChange: () => void;
  refreshStatus: () => VpnStatus | null;
}

const VpnContext = createContext<VpnContextType | null>(null);

function isValidLevel(value: unknown): value is VpnLevel {
  return value === 'low' || value === 'mid' || value === 'hard';
}

export function VpnProvider({ children }: { children: React.ReactNode }) {
  const { protectionSettings } = useApp();
  const [settings, setSettings] = useState<VpnSettings>(DEFAULT_SETTINGS);
  const [running, setRunning] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const runningRef = useRef(false);
  /** Uma parada iniciada pelo próprio JS (não confundir com revogação). */
  const stoppingRef = useRef(false);
  /** Evita ciclos de parar/reiniciar ao corrigir o nível nativo (2.3). */
  const resyncingRef = useRef(false);

  const setRunningState = useCallback((value: boolean) => {
    runningRef.current = value;
    setRunning(value);
  }, []);

  const persist = useCallback((next: VpnSettings) => {
    setSettings(next);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<VpnSettings>;
        const pendingStopAt =
          typeof parsed.pendingStopAt === 'number' && parsed.pendingStopAt > Date.now()
            ? parsed.pendingStopAt
            : null;
        const pendingLevelAt =
          typeof parsed.pendingLevelAt === 'number' && parsed.pendingLevelAt > Date.now()
            ? parsed.pendingLevelAt
            : null;
        const pendingLevel =
          pendingLevelAt !== null && isValidLevel(parsed.pendingLevel) ? parsed.pendingLevel : null;
        // Prazo de desligamento vencido com o app fechado: o pedido era
        // desligar — não religa a proteção sozinha na próxima abertura.
        const stopExpired =
          typeof parsed.pendingStopAt === 'number' && parsed.pendingStopAt <= Date.now();
        setSettings({
          ...DEFAULT_SETTINGS,
          ...parsed,
          level: isValidLevel(parsed.level) ? parsed.level : 'mid',
          enabled: stopExpired ? false : (parsed.enabled ?? DEFAULT_SETTINGS.enabled),
          pendingStopAt,
          pendingStopMethod: pendingStopAt ? (parsed.pendingStopMethod ?? null) : null,
          pendingLevel,
          pendingLevelAt,
        });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const refreshStatus = useCallback((): VpnStatus | null => {
    if (!isVpnSupported || !getNativeVpnModule()) return null;
    const status: VpnStatus = getVpnStatus();
    setRunningState(status.running);
    // Serviço funcionando: o consentimento já foi dado.
    if (status.running) setNeedsConsent(false);
    setSettings((current) =>
      status.blockedCount !== current.blockedCount
        ? { ...current, blockedCount: status.blockedCount }
        : current,
    );
    return status;
  }, [setRunningState]);

  /**
   * 2.3 (lado JS): o serviço pode ter reiniciado sozinho com intent nulo
   * e voltado no nível padrão (Mid). Reenviar o nível com o serviço
   * rodando é ignorado pelo Kotlin, então para e reinicia com o nível
   * salvo. A correção definitiva é o Kotlin ler o nível salvo quando o
   * intent for nulo.
   */
  const resyncLevel = useCallback(
    async (level: VpnLevel) => {
      if (resyncingRef.current || !isVpnSupported || !getNativeVpnModule()) return;
      resyncingRef.current = true;
      stoppingRef.current = true;
      try {
        await stopNativeVpn();
        // Dá tempo do serviço antigo encerrar antes de subir o novo,
        // senão o start é ignorado pelo nativo.
        await new Promise((resolve) => setTimeout(resolve, 500));
        const result = startNativeVpn(level);
        if (result.needsConsent) setNeedsConsent(true);
        if (result.started) {
          setRunningState(true);
          setNeedsConsent(false);
        }
      } finally {
        stoppingRef.current = false;
        resyncingRef.current = false;
      }
    },
    [setRunningState],
  );

  // Sincroniza o estado com os eventos do serviço nativo (2.4).
  useEffect(() => {
    if (!isVpnSupported) return;
    const subscription = addVpnStatusListener((status) => {
      const wasRunning = runningRef.current;
      setRunningState(status.running);
      setSettings((current) =>
        status.blockedCount !== current.blockedCount
          ? { ...current, blockedCount: status.blockedCount }
          : current,
      );
      if (status.running) {
        // Serviço funcionando: o consentimento já foi dado.
        setNeedsConsent(false);
        // 2.3: nível nativo divergente do salvo (reinício sozinho).
        const saved = settingsRef.current;
        if (
          saved.enabled &&
          !saved.pendingStopAt &&
          !saved.pendingLevelAt &&
          status.level !== saved.level
        ) {
          void resyncLevel(saved.level);
        }
        return;
      }
      // Transição rodando -> parado sem ter sido o JS a pedir: parada
      // externa (revogação nas Configurações do Android, morte do
      // serviço). Não deixa `enabled` mentindo que a proteção está ligada.
      if (
        wasRunning &&
        settingsRef.current.enabled &&
        !stoppingRef.current &&
        !settingsRef.current.pendingStopAt
      ) {
        setNeedsConsent(false);
        persist({ ...settingsRef.current, enabled: false });
      }
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Liga a VPN quando o app abre (Mid/Hard) e sincroniza o status.
  useEffect(() => {
    if (!loaded || !isVpnSupported) return;
    const status = refreshStatus();
    if (status?.running) {
      setNeedsConsent(false);
      if (settings.enabled && status.level !== settings.level) {
        void resyncLevel(settings.level);
      }
    } else if (settings.enabled && settings.level !== 'low') {
      const result = startNativeVpn(settings.level);
      if (result.needsConsent) setNeedsConsent(true);
      if (result.started) {
        setRunningState(true);
        setNeedsConsent(false);
      }
    }
    const interval = setInterval(refreshStatus, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // Desligamento com atraso (Hard): quando o prazo chega, desliga de fato.
  useEffect(() => {
    if (!settings.pendingStopAt) return;
    const fire = () => {
      stoppingRef.current = true;
      void stopNativeVpn().finally(() => {
        stoppingRef.current = false;
        setRunningState(false);
        persist({ ...settingsRef.current, enabled: false, pendingStopAt: null, pendingStopMethod: null });
      });
    };
    const delay = settings.pendingStopAt - Date.now();
    if (delay <= 0) {
      fire();
      return;
    }
    const timer = setTimeout(fire, delay);
    return () => clearTimeout(timer);
  }, [settings.pendingStopAt, persist, setRunningState]);

  // Mudança de nível com atraso (Hard): quando o prazo chega, aplica.
  useEffect(() => {
    if (!settings.pendingLevelAt || !settings.pendingLevel) return;
    const target = settings.pendingLevel;
    const fire = () => {
      applyLevel(target);
    };
    const delay = settings.pendingLevelAt - Date.now();
    if (delay <= 0) {
      fire();
      return;
    }
    const timer = setTimeout(fire, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.pendingLevelAt, settings.pendingLevel]);

  const start = useCallback(() => {
    if (!isVpnSupported || !getNativeVpnModule()) return;
    persist({ ...settingsRef.current, enabled: true, pendingStopAt: null, pendingStopMethod: null });
    const result = startNativeVpn(settingsRef.current.level);
    if (result.needsConsent) setNeedsConsent(true);
    if (result.started) {
      setRunningState(true);
      setNeedsConsent(false);
    }
  }, [persist, setRunningState]);

  /**
   * Aplica a troca de nível de fato (sem checar a fricção do Hard).
   * Usado por `setLevel` (caminhos permitidos) e pelo temporizador de
   * `requestLevelChange` (após o desbloqueio). Trata o retorno
   * `needsConsent` do nativo (2.4).
   */
  const applyLevel = useCallback(
    (level: VpnLevel) => {
      if (level === 'low') {
        persist({
          ...settingsRef.current,
          level,
          enabled: false,
          pendingLevel: null,
          pendingLevelAt: null,
        });
        stoppingRef.current = true;
        void stopNativeVpn().finally(() => {
          stoppingRef.current = false;
          setRunningState(false);
        });
        return;
      }
      const next = { ...settingsRef.current, level, pendingLevel: null, pendingLevelAt: null };
      persist(next);
      if (next.enabled && isVpnSupported) {
        const result = startNativeVpn(level);
        if (result.needsConsent) setNeedsConsent(true);
        if (result.started) {
          setRunningState(true);
          setNeedsConsent(false);
        }
      }
    },
    [persist, setRunningState],
  );

  const setLevel = useCallback(
    (level: VpnLevel): SetLevelResult => {
      const current = settingsRef.current;
      // 2.1: baixar de Hard para Mid/Low com a proteção ligada é
      // enfraquecer a proteção — exige o desbloqueio do Hard
      // (requestLevelChange), não basta tocar no cartão do nível.
      if (current.level === 'hard' && level !== 'hard' && current.enabled) {
        return { ok: false, reason: 'hard-unlock-required' };
      }
      applyLevel(level);
      return { ok: true, delayedUntil: null };
    },
    [applyLevel],
  );

  /**
   * Baixar de Hard com a mesma autorização do desligamento: reflexão de
   * 500 caracteres OU contato de confiança, mais 15 minutos de espera.
   * Fora do Hard, aplica na hora.
   */
  const requestLevelChange = useCallback(
    async (
      level: VpnLevel,
      reflection: string,
      useTrustedContact = false,
    ): Promise<LevelChangeResult> => {
      if (!isVpnSupported || !getNativeVpnModule()) {
        return { ok: false, reason: 'vpn-not-supported' };
      }
      const current = settingsRef.current;
      if (current.level !== 'hard' || level === 'hard') {
        applyLevel(level);
        return { ok: true, delayedUntil: null };
      }
      const hasReflection = reflection.trim().length >= REFLECTION_MIN_CHARS;
      const hasContact = protectionSettings.trustedContactEmail.trim().length > 0;
      if (useTrustedContact && !hasContact) {
        return { ok: false, reason: 'no-trusted-contact' };
      }
      if (!hasReflection && !useTrustedContact) {
        return { ok: false, reason: 'reflection-too-short' };
      }
      const delayedUntil = Date.now() + HARD_UNLOCK_DELAY_MS;
      persist({ ...current, pendingLevel: level, pendingLevelAt: delayedUntil });
      return { ok: true, delayedUntil };
    },
    [applyLevel, persist, protectionSettings.trustedContactEmail],
  );

  const requestStop = useCallback(
    async (reflection: string, useTrustedContact = false): Promise<StopRequestResult> => {
      if (!isVpnSupported || !getNativeVpnModule()) {
        return { ok: false, reason: 'vpn-not-supported' };
      }
      const current = settingsRef.current;
      if (current.level === 'hard') {
        const hasReflection = reflection.trim().length >= REFLECTION_MIN_CHARS;
        const hasContact = protectionSettings.trustedContactEmail.trim().length > 0;
        if (useTrustedContact && !hasContact) {
          return { ok: false, reason: 'no-trusted-contact' };
        }
        if (!hasReflection && !useTrustedContact) {
          return { ok: false, reason: 'reflection-too-short' };
        }
        const delayedUntil = Date.now() + HARD_UNLOCK_DELAY_MS;
        persist({
          ...current,
          pendingStopAt: delayedUntil,
          pendingStopMethod: hasReflection ? 'reflection' : 'trusted-contact',
        });
        return { ok: true, delayedUntil };
      }
      stoppingRef.current = true;
      try {
        await stopNativeVpn();
      } finally {
        stoppingRef.current = false;
      }
      setRunningState(false);
      persist({ ...current, enabled: false, pendingStopAt: null, pendingStopMethod: null });
      return { ok: true, delayedUntil: null };
    },
    [persist, protectionSettings.trustedContactEmail, setRunningState],
  );

  const cancelPendingStop = useCallback(() => {
    persist({ ...settingsRef.current, pendingStopAt: null, pendingStopMethod: null });
  }, [persist]);

  const cancelPendingLevelChange = useCallback(() => {
    persist({ ...settingsRef.current, pendingLevel: null, pendingLevelAt: null });
  }, [persist]);

  const value = useMemo<VpnContextType>(
    () => ({
      supported: isVpnSupported && getNativeVpnModule() !== null,
      level: settings.level,
      enabled: settings.enabled,
      running,
      blockedCount: settings.blockedCount,
      needsConsent,
      pendingStopAt: settings.pendingStopAt,
      pendingStopMethod: settings.pendingStopMethod,
      pendingLevel: settings.pendingLevel,
      pendingLevelAt: settings.pendingLevelAt,
      trustedContactName: protectionSettings.trustedContactName,
      trustedContactEmail: protectionSettings.trustedContactEmail,
      setLevel,
      start,
      requestStop,
      requestLevelChange,
      cancelPendingStop,
      cancelPendingLevelChange,
      refreshStatus,
    }),
    [
      settings,
      running,
      needsConsent,
      protectionSettings.trustedContactName,
      protectionSettings.trustedContactEmail,
      setLevel,
      start,
      requestStop,
      requestLevelChange,
      cancelPendingStop,
      cancelPendingLevelChange,
      refreshStatus,
    ],
  );

  return <VpnContext.Provider value={value}>{children}</VpnContext.Provider>;
}

export function useVpn(): VpnContextType {
  const context = useContext(VpnContext);
  if (!context) throw new Error('useVpn deve ser usado dentro de <VpnProvider>.');
  return context;
}
