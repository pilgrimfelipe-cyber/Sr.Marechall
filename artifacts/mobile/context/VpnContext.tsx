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
 * Limites honestos: o usuário pode desligar a VPN nas Configurações do
 * Android ou desinstalar o app. Isso não é um defeito escondido — é o
 * limite de qualquer app sem gerenciamento corporativo (MDM).
 */

export const VPN_LEVELS: { key: VpnLevel; label: string; description: string }[] = [
  {
    key: 'low',
    label: 'Low — leve',
    description: 'VPN desligada por padrão. Só o filtro de conteúdo da IA fica ativo. Você pode ligar a VPN quando quiser.',
  },
  {
    key: 'mid',
    label: 'Mid — equilibrado',
    description: 'VPN ligada ao abrir o app. Desligar exige apenas confirmar na tela.',
  },
  {
    key: 'hard',
    label: 'Hard — rigoroso',
    description: 'VPN sempre ligada. Desligar exige reflexão de 500 caracteres ou contato de confiança, mais 15 minutos de espera.',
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
}

const DEFAULT_SETTINGS: VpnSettings = {
  level: 'mid',
  enabled: true,
  blockedCount: 0,
  pendingStopAt: null,
  pendingStopMethod: null,
};

export type StopRequestResult =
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
  trustedContactName: string;
  trustedContactEmail: string;
  setLevel: (level: VpnLevel) => void;
  start: () => void;
  /** Pede o desligamento respeitando a fricção do nível atual. */
  requestStop: (reflection: string, useTrustedContact?: boolean) => Promise<StopRequestResult>;
  cancelPendingStop: () => void;
  refreshStatus: () => void;
}

const VpnContext = createContext<VpnContextType | null>(null);

export function VpnProvider({ children }: { children: React.ReactNode }) {
  const { protectionSettings } = useApp();
  const [settings, setSettings] = useState<VpnSettings>(DEFAULT_SETTINGS);
  const [running, setRunning] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const persist = useCallback((next: VpnSettings) => {
    setSettings(next);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<VpnSettings>;
        setSettings({
          ...DEFAULT_SETTINGS,
          ...parsed,
          level: parsed.level === 'low' || parsed.level === 'mid' || parsed.level === 'hard' ? parsed.level : 'mid',
          pendingStopAt:
            typeof parsed.pendingStopAt === 'number' && parsed.pendingStopAt > Date.now()
              ? parsed.pendingStopAt
              : null,
        });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const refreshStatus = useCallback(() => {
    if (!isVpnSupported || !getNativeVpnModule()) return;
    const status: VpnStatus = getVpnStatus();
    setRunning(status.running);
    setSettings((current) =>
      status.blockedCount !== current.blockedCount
        ? { ...current, blockedCount: status.blockedCount }
        : current,
    );
  }, []);

  useEffect(() => {
    if (!isVpnSupported) return;
    const subscription = addVpnStatusListener((status) => {
      setRunning(status.running);
      setSettings((current) =>
        status.blockedCount !== current.blockedCount
          ? { ...current, blockedCount: status.blockedCount }
          : current,
      );
    });
    return () => subscription.remove();
  }, []);

  // Liga a VPN quando o app abre (Mid/Hard) e sincroniza o status.
  useEffect(() => {
    if (!loaded || !isVpnSupported) return;
    refreshStatus();
    if (settings.enabled && settings.level !== 'low' && !running) {
      const result = startNativeVpn(settings.level);
      if (result.needsConsent) setNeedsConsent(true);
      if (result.started) setRunning(true);
    }
    const interval = setInterval(refreshStatus, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // Desligamento com atraso (Hard): quando o prazo chega, desliga de fato.
  useEffect(() => {
    if (!settings.pendingStopAt) return;
    const delay = settings.pendingStopAt - Date.now();
    if (delay <= 0) {
      void stopNativeVpn().finally(() => {
        setRunning(false);
        persist({ ...settingsRef.current, enabled: false, pendingStopAt: null, pendingStopMethod: null });
      });
      return;
    }
    const timer = setTimeout(() => {
      void stopNativeVpn().finally(() => {
        setRunning(false);
        persist({ ...settingsRef.current, enabled: false, pendingStopAt: null, pendingStopMethod: null });
      });
    }, delay);
    return () => clearTimeout(timer);
  }, [settings.pendingStopAt, persist]);

  const start = useCallback(() => {
    if (!isVpnSupported || !getNativeVpnModule()) return;
    persist({ ...settingsRef.current, enabled: true, pendingStopAt: null, pendingStopMethod: null });
    const result = startNativeVpn(settingsRef.current.level);
    if (result.needsConsent) setNeedsConsent(true);
    if (result.started) setRunning(true);
  }, [persist]);

  const setLevel = useCallback(
    (level: VpnLevel) => {
      const next = { ...settingsRef.current, level };
      persist(next);
      if (next.enabled && level !== 'low' && isVpnSupported) {
        const result = startNativeVpn(level);
        if (result.started) setRunning(true);
      }
      if (level === 'low') {
        void stopNativeVpn().finally(() => setRunning(false));
        persist({ ...next, enabled: false });
      }
    },
    [persist],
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
      await stopNativeVpn();
      setRunning(false);
      persist({ ...current, enabled: false, pendingStopAt: null, pendingStopMethod: null });
      return { ok: true, delayedUntil: null };
    },
    [persist, protectionSettings.trustedContactEmail],
  );

  const cancelPendingStop = useCallback(() => {
    persist({ ...settingsRef.current, pendingStopAt: null, pendingStopMethod: null });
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
      trustedContactName: protectionSettings.trustedContactName,
      trustedContactEmail: protectionSettings.trustedContactEmail,
      setLevel,
      start,
      requestStop,
      cancelPendingStop,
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
      cancelPendingStop,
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
