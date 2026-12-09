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
  DEFAULT_BLOCKED_KEYWORDS,
  getNativeVpnModule,
  getVpnStatus,
  isGenericBlockedKeyword,
  isVpnSupported,
  setNativeBlockedKeywords,
  startNativeVpn,
  stopNativeVpn,
  type BlockSeverity,
  type PauseReason,
  type VpnLevel,
  type VpnStatus,
} from 'sr-marechal-vpn';
import { useApp } from './AppContext';

export type { BlockSeverity, PauseReason };

/** Uma pausa de segurança registrada no histórico (sem o domínio consultado). */
export interface BlockPauseEvent {
  at: number;
  severity: BlockSeverity;
  durationMs: number;
  reason: PauseReason;
}

export const PAUSE_MINUTES: Record<BlockSeverity, number> = {
  leve: 1,
  media: 3,
  grave: 5,
};

export const PAUSE_LABELS: Record<BlockSeverity, string> = {
  leve: 'Leve — 1 minuto',
  media: 'Média — 3 minutos',
  grave: 'Grave — 5 minutos',
};

/**
 * Estado global da VPN local do Sr.Marechal.
 *
 * FLUXO DE ATIVAÇÃO (definido pelo usuário):
 * - A VPN NUNCA liga sozinha ao abrir o app. Ela só liga quando o
 *   usuário ativa na home, escolhendo por quanto tempo: 1 hora, 3 horas,
 *   12 horas, 24 horas ou Indefinido. Ao acabar o prazo, desliga sozinha.
 * - Desativar ANTES do prazo acabar só com a aprovação do contato de
 *   confiança: o app gera um código de 6 dígitos para o contato aprovar.
 *   O envio do código por e-mail depende de um serviço externo (ainda
 *   não implementado) — por enquanto o código é mostrado na tela para o
 *   usuário passar ao contato, e NUNCA é dito que um e-mail foi enviado.
 * - Hard mantém a proteção extra que já existia: reflexão escrita
 *   (mínimo 500 caracteres) OU contato de confiança, mais 15 minutos de
 *   espera antes do desligamento valer. Baixar de Hard para Mid/Low exige
 *   o MESMO desbloqueio — trocar de nível não pode ser um atalho para
 *   enfraquecer a proteção.
 *
 * Limites honestos: o usuário pode desligar a VPN nas Configurações do
 * Android ou desinstalar o app. Isso não é um defeito escondido — é o
 * limite de qualquer app sem gerenciamento corporativo (MDM).
 *
 * Prazo da sessão: o prazo vive no JS (AsyncStorage + setTimeout) E no
 * nativo (o serviço agenda a própria parada quando recebe o prazo). Se
 * o app for fechado e nunca mais aberto, o serviço nativo desliga
 * sozinho quando o prazo vence; ao reabrir, o JS não religa a proteção.
 *
 * PAUSA DE SEGURANÇA POR GRAVIDADE: quando o nativo bloqueia uma
 * tentativa, ele calcula a gravidade (leve 1 min, média 3 min, grave
 * 5 min — ver Blocklist.severityFor) e envia a pausa pelo evento de
 * status. O JS só sincroniza e mostra a contagem regressiva na tela de
 * Proteção/VPN, e registra no histórico (gravidade, duração e tipo do
 * gatilho — nunca o domínio consultado). Durante a pausa o acesso
 * bloqueado continua travado, mas o resto do app funciona normalmente.
 * O navegador repete a consulta DNS bloqueada sozinho, então uma pausa
 * ativa de gravidade igual ou maior NÃO é estendida a cada repetição
 * (só uma tentativa mais grave eleva a pausa) — senão a tela travaria
 * sem fim.
 */

export const VPN_LEVELS: { key: VpnLevel; label: string; description: string }[] = [
  {
    key: 'low',
    label: 'Low — leve',
    description: 'VPN desligada até você ativar na home, escolhendo por quanto tempo. O bloqueio é só local, por DNS, sem filtro de IA neste build.',
  },
  {
    key: 'mid',
    label: 'Mid — equilibrado',
    description: 'Você ativa na home por 1h, 3h, 12h, 24h ou sem prazo. Desativar antes do prazo só com a aprovação do contato de confiança.',
  },
  {
    key: 'hard',
    label: 'Hard — rigoroso',
    description: 'Você ativa na home por 1h, 3h, 12h, 24h ou sem prazo. Desligar antes do prazo exige reflexão de 500 caracteres ou a aprovação do contato de confiança, mais 15 minutos de espera.',
  },
];

export const REFLECTION_MIN_CHARS = 500;
export const HARD_UNLOCK_DELAY_MS = 15 * 60 * 1000;
/** Validade do código de aprovação do contato de confiança. */
export const TRUSTED_STOP_CODE_TTL_MS = 30 * 60 * 1000;

export type VpnDurationKey = '1h' | '3h' | '12h' | '24h' | 'indefinite';

export const VPN_DURATIONS: { key: VpnDurationKey; label: string; ms: number | null }[] = [
  { key: '1h', label: '1 hora', ms: 60 * 60 * 1000 },
  { key: '3h', label: '3 horas', ms: 3 * 60 * 60 * 1000 },
  { key: '12h', label: '12 horas', ms: 12 * 60 * 60 * 1000 },
  { key: '24h', label: '24 horas', ms: 24 * 60 * 60 * 1000 },
  { key: 'indefinite', label: 'Indefinido', ms: null },
];

const STORAGE_KEY = '@srmarechal/vpn/settings';

interface PendingStopRequest {
  code: string;
  requestedAt: number;
  expiresAt: number;
}

/**
 * Ação que enfraquece a proteção, pedida no nível Hard e aguardando o
 * desbloqueio do Hard (reflexão de 500 caracteres ou código do contato
 * de confiança + 15 minutos de espera): desligar o SafeSearch ou tirar
 * uma palavra da lista de bloqueio. Enquanto o desbloqueio não
 * completa, nada muda — a ação só vale depois dos 15 minutos.
 */
export type PendingHardAction =
  | { kind: 'safesearch-off' }
  | { kind: 'remove-keyword'; keyword: string };

function isValidHardAction(value: unknown): value is PendingHardAction {
  if (typeof value !== 'object' || value === null) return false;
  const action = value as PendingHardAction;
  if (action.kind === 'safesearch-off') return true;
  return (
    action.kind === 'remove-keyword' &&
    typeof (action as { keyword?: unknown }).keyword === 'string' &&
    ((action as { keyword: string }).keyword.length > 0)
  );
}

interface VpnSettings {
  level: VpnLevel;
  enabled: boolean;
  blockedCount: number;
  /**
   * SafeSearch (padrão ligado): resolvedores de família (Cloudflare
   * 1.1.1.3 / OpenDNS FamilyShield) + busca segura forçada no Google,
   * Bing e DuckDuckGo. Desligado, volta para 1.1.1.1 / 8.8.8.8.
   */
  safeSearch: boolean;
  /**
   * Palavras-chave bloqueadas (editáveis na tela de Proteção/VPN).
   * O que é travado é o DOMÍNIO que contém a palavra — a VPN é só DNS
   * e não lê o texto digitado dentro de uma busca HTTPS. Palavras com
   * 4+ letras casam como parte do domínio; palavras curtas só casam
   * com um rótulo inteiro (para não travar site inocente por acidente).
   */
  blockedKeywords: string[];
  /** Fim da sessão atual de proteção (null = indefinido / sem sessão). */
  sessionEndsAt: number | null;
  sessionDuration: VpnDurationKey | null;
  /** Pausa de segurança ativa (null = sem pausa). */
  pauseSeverity: BlockSeverity | null;
  pauseEndsAt: number | null;
  pauseDurationMs: number | null;
  pauseReason: PauseReason | null;
  /** Histórico de pausas (máx. 20, sem o domínio consultado). */
  blockHistory: BlockPauseEvent[];
  /** Pedido de desativação aguardando o código do contato de confiança. */
  pendingStopRequest: PendingStopRequest | null;
  pendingStopAt: number | null;
  pendingStopMethod: 'reflection' | 'trusted-contact' | null;
  pendingLevel: VpnLevel | null;
  pendingLevelAt: number | null;
  /** Ação de enfraquecimento pedida no Hard, aguardando o desbloqueio. */
  pendingHardAction: PendingHardAction | null;
  pendingHardActionAt: number | null;
}

const DEFAULT_SETTINGS: VpnSettings = {
  level: 'mid',
  enabled: false,
  blockedCount: 0,
  safeSearch: true,
  blockedKeywords: [...DEFAULT_BLOCKED_KEYWORDS],
  sessionEndsAt: null,
  sessionDuration: null,
  pauseSeverity: null,
  pauseEndsAt: null,
  pauseDurationMs: null,
  pauseReason: null,
  blockHistory: [],
  pendingStopRequest: null,
  pendingStopAt: null,
  pendingStopMethod: null,
  pendingLevel: null,
  pendingLevelAt: null,
  pendingHardAction: null,
  pendingHardActionAt: null,
};

/** Sessão ativa: proteção ligada e prazo ainda não vencido (ou indefinido). */
function isSessionActive(s: VpnSettings): boolean {
  return s.enabled && (s.sessionEndsAt === null || s.sessionEndsAt > Date.now());
}

/**
 * Pausa de segurança ativa: o acesso bloqueado continua travado e a
 * proteção não pode ser enfraquecida nem desligada até a contagem
 * acabar. Nenhum caminho de desligamento, troca de nível, SafeSearch
 * ou palavra bloqueada pode passar por cima dela — nem no JS, nem no
 * nativo (o `stopVpn` nativo também recusa parar durante a pausa).
 */
function isPauseActive(s: VpnSettings): boolean {
  return s.pauseEndsAt !== null && s.pauseEndsAt > Date.now();
}

export type StopRequestResult =
  | { ok: true; delayedUntil: number | null }
  | {
      ok: false;
      reason:
        | 'reflection-too-short'
        | 'no-trusted-contact'
        | 'vpn-not-supported'
        | 'trusted-code-required'
        | 'pause-active';
    };

export type SetLevelResult =
  | { ok: true; delayedUntil: null }
  | { ok: false; reason: 'hard-unlock-required' | 'trusted-code-required' };

export type LevelChangeResult =
  | { ok: true; delayedUntil: number | null }
  | {
      ok: false;
      reason:
        | 'reflection-too-short'
        | 'no-trusted-contact'
        | 'vpn-not-supported'
        | 'trusted-code-required'
        | 'code-invalid'
        | 'code-expired'
        | 'no-request'
        | 'pause-active';
    };

export type TrustedStopCodeResult =
  | { ok: true; code: string; contactEmail: string; expiresAt: number }
  | { ok: false; reason: 'no-trusted-contact' };

export type ConfirmTrustedCodeResult =
  | { ok: true; delayedUntil: number | null }
  | {
      ok: false;
      reason: 'code-invalid' | 'code-expired' | 'no-request' | 'vpn-not-supported' | 'pause-active';
    };

/**
 * Resultado de desligar o SafeSearch ou tirar uma palavra da lista: no
 * Hard com a proteção ligada, a ação não vale na hora — exige o
 * desbloqueio do Hard (`hard-unlock-required`) e, depois dele, os 15
 * minutos de espera. Durante uma pausa de segurança, nem o desbloqueio
 * começa (`pause-active`).
 */
export type SetSafeSearchResult =
  | { ok: true; delayedUntil: null }
  | { ok: false; reason: 'hard-unlock-required' | 'pause-active' };

export type RemoveKeywordResult =
  | { ok: true; delayedUntil: null }
  | { ok: false; reason: 'hard-unlock-required' | 'pause-active' };

export type HardActionResult =
  | { ok: true; delayedUntil: number | null }
  | {
      ok: false;
      reason:
        | 'reflection-too-short'
        | 'no-trusted-contact'
        | 'vpn-not-supported'
        | 'trusted-code-required'
        | 'code-invalid'
        | 'code-expired'
        | 'no-request'
        | 'pause-active';
    };

interface VpnContextType {
  supported: boolean;
  level: VpnLevel;
  enabled: boolean;
  running: boolean;
  blockedCount: number;
  /** SafeSearch ligado: DNS de família + busca segura forçada. */
  safeSearch: boolean;
  /** Palavras-chave bloqueadas (editáveis na tela de Proteção/VPN). */
  blockedKeywords: string[];
  needsConsent: boolean;
  /** Fim da sessão atual (null = indefinido). */
  sessionEndsAt: number | null;
  sessionDuration: VpnDurationKey | null;
  /** Pausa de segurança ativa (null = sem pausa). */
  pauseSeverity: BlockSeverity | null;
  pauseEndsAt: number | null;
  pauseDurationMs: number | null;
  pauseReason: PauseReason | null;
  /** Histórico de pausas (gravidade, duração e motivo — sem o domínio). */
  blockHistory: BlockPauseEvent[];
  pendingStopRequest: PendingStopRequest | null;
  pendingStopAt: number | null;
  pendingStopMethod: VpnSettings['pendingStopMethod'];
  pendingLevel: VpnLevel | null;
  pendingLevelAt: number | null;
  /** Ação de enfraquecimento pedida no Hard, aguardando o desbloqueio. */
  pendingHardAction: PendingHardAction | null;
  pendingHardActionAt: number | null;
  trustedContactName: string;
  trustedContactEmail: string;
  /** Troca de nível imediata; recusa baixar de Hard sem desbloqueio. */
  setLevel: (level: VpnLevel) => SetLevelResult;
  /**
   * Liga/desliga o SafeSearch; com a VPN rodando, reinicia o serviço para aplicar.
   * Desligar no Hard com a proteção ligada exige o desbloqueio do Hard
   * (reflexão/contato + 15 min) — devolver `hard-unlock-required` e
   * guardar o pedido em `pendingHardAction`; ligar é sempre imediato.
   */
  setSafeSearch: (enabled: boolean) => SetSafeSearchResult;
  /** Adiciona uma palavra-chave bloqueada (normalizada, sem duplicar). */
  addBlockedKeyword: (word: string) => void;
  /**
   * Remove uma palavra-chave bloqueada. No Hard com a proteção ligada,
   * exige o desbloqueio do Hard — igual a desligar o SafeSearch.
   */
  removeBlockedKeyword: (word: string) => RemoveKeywordResult;
  /** Ativa a proteção na home, com a duração escolhida. */
  start: (duration: VpnDurationKey) => void;
  /** Pede o desligamento respeitando a fricção do nível atual. */
  requestStop: (reflection: string, useTrustedContact?: boolean) => Promise<StopRequestResult>;
  /** Baixar de Hard com o desbloqueio do Hard (reflexão/contato + 15 min). */
  requestLevelChange: (
    level: VpnLevel,
    reflection: string,
    useTrustedContact?: boolean,
    trustedCode?: string,
  ) => Promise<LevelChangeResult>;
  /**
   * Desbloqueio do Hard para uma ação de enfraquecimento (desligar o
   * SafeSearch ou tirar uma palavra da lista): reflexão de 500
   * caracteres OU código do contato de confiança, mais 15 minutos de
   * espera — a mesma fricção do desligamento e da troca de nível.
   */
  requestHardAction: (
    action: PendingHardAction,
    reflection: string,
    useTrustedContact?: boolean,
    trustedCode?: string,
  ) => Promise<HardActionResult>;
  /** Gera o código de 6 dígitos para o contato de confiança aprovar a desativação. */
  requestTrustedStopCode: () => TrustedStopCodeResult;
  /**
   * Confirma o código do contato de confiança. Desliga (ou agenda a
   * troca de nível / a ação de enfraquecimento) e só então vale: no Hard, agenda para daqui a 15
   * minutos; nos outros níveis, desliga na hora.
   */
  confirmTrustedStopCode: (
    code: string,
    purpose?: 'stop' | 'level-change' | 'hard-action',
    targetLevel?: VpnLevel,
  ) => Promise<ConfirmTrustedCodeResult>;
  cancelTrustedStopRequest: () => void;
  cancelPendingStop: () => void;
  cancelPendingLevelChange: () => void;
  cancelPendingHardAction: () => void;
  refreshStatus: () => VpnStatus | null;
}

const VpnContext = createContext<VpnContextType | null>(null);

function isValidLevel(value: unknown): value is VpnLevel {
  return value === 'low' || value === 'mid' || value === 'hard';
}

function isValidDuration(value: unknown): value is VpnDurationKey {
  return value === '1h' || value === '3h' || value === '12h' || value === '24h' || value === 'indefinite';
}

function isValidSeverity(value: unknown): value is BlockSeverity {
  return value === 'leve' || value === 'media' || value === 'grave';
}

function isValidPauseReason(value: unknown): value is PauseReason {
  return value === 'domain' || value === 'keyword' || value === 'doh';
}

/**
 * Sincroniza a pausa de segurança vinda do nativo. Quando uma pausa
 * NOVA começa (fim diferente da atual), registra no histórico com
 * gravidade, duração e motivo — sem o domínio consultado. Quando não
 * há pausa ativa, limpa os campos (o histórico fica).
 */
function syncPauseFromStatus(status: VpnStatus, current: VpnSettings): VpnSettings {
  const endsAt = status.pauseEndsAt;
  const severity = status.pauseSeverity;
  const durationMs = status.pauseDurationMs;
  const reason = status.pauseReason;
  if (
    endsAt === null ||
    endsAt <= Date.now() ||
    severity === null ||
    durationMs === null ||
    reason === null
  ) {
    if (current.pauseEndsAt === null) return current;
    return {
      ...current,
      pauseSeverity: null,
      pauseEndsAt: null,
      pauseDurationMs: null,
      pauseReason: null,
    };
  }
  if (current.pauseEndsAt === endsAt) return current;
  const event: BlockPauseEvent = { at: Date.now(), severity, durationMs, reason };
  return {
    ...current,
    pauseSeverity: severity,
    pauseEndsAt: endsAt,
    pauseDurationMs: durationMs,
    pauseReason: reason,
    blockHistory: [event, ...current.blockHistory].slice(0, 20),
  };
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
    // Atualiza a referência imediatamente: callbacks assíncronos que
    // reiniciam a VPN precisam ler a configuração mais recente, sem esperar
    // o próximo render do React.
    settingsRef.current = next;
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
        // Ação de enfraquecimento pedida no Hard: só vale se o
        // desbloqueio ainda estiver dentro do prazo (igual ao
        // pendingLevel); sem prazo marcado, o pedido continua aguardando
        // o desbloqueio.
        const pendingHardActionAt =
          typeof parsed.pendingHardActionAt === 'number' && parsed.pendingHardActionAt > Date.now()
            ? parsed.pendingHardActionAt
            : null;
        const pendingHardAction =
          (pendingHardActionAt !== null || parsed.pendingHardActionAt == null) &&
          isValidHardAction(parsed.pendingHardAction)
            ? parsed.pendingHardAction
            : null;
        // Sessão vencida com o app fechado: o pedido era desligar — não
        // religa a proteção sozinha na próxima abertura.
        const sessionExpired =
          typeof parsed.sessionEndsAt === 'number' && parsed.sessionEndsAt <= Date.now();
        const stopExpired =
          typeof parsed.pendingStopAt === 'number' && parsed.pendingStopAt <= Date.now();
        const pendingStopRequest =
          parsed.pendingStopRequest &&
          typeof parsed.pendingStopRequest.expiresAt === 'number' &&
          parsed.pendingStopRequest.expiresAt > Date.now()
            ? parsed.pendingStopRequest
            : null;
        // Pausa de segurança: só vale se ainda não venceu.
        const pauseEndsAt =
          typeof parsed.pauseEndsAt === 'number' && parsed.pauseEndsAt > Date.now()
            ? parsed.pauseEndsAt
            : null;
        const blockHistory: BlockPauseEvent[] = Array.isArray(parsed.blockHistory)
          ? (parsed.blockHistory as unknown[])
              .filter(
                (item): item is BlockPauseEvent =>
                  typeof item === 'object' &&
                  item !== null &&
                  typeof (item as BlockPauseEvent).at === 'number' &&
                  isValidSeverity((item as BlockPauseEvent).severity) &&
                  typeof (item as BlockPauseEvent).durationMs === 'number' &&
                  (item as BlockPauseEvent).durationMs > 0 &&
                  isValidPauseReason((item as BlockPauseEvent).reason),
              )
              .slice(0, 20)
          : [];
        setSettings({
          ...DEFAULT_SETTINGS,
          ...parsed,
          level: isValidLevel(parsed.level) ? parsed.level : 'mid',
          // Migração: builds antigos salvavam enabled=true com a VPN
          // ligando sozinha ao abrir — sem sessão ativa, não vale mais.
          enabled:
            !sessionExpired && !stopExpired
              ? (parsed.enabled ?? DEFAULT_SETTINGS.enabled)
              : false,
          safeSearch: typeof parsed.safeSearch === 'boolean' ? parsed.safeSearch : true,
          blockedKeywords: Array.isArray(parsed.blockedKeywords)
            ? (parsed.blockedKeywords as unknown[])
                .filter((w): w is string => typeof w === 'string')
                .map((w) => w.trim().toLowerCase())
                .filter((w) => w.length > 0 && w.length <= 50)
                .filter((w, i, arr) => arr.indexOf(w) === i)
                .slice(0, 100)
            : [...DEFAULT_BLOCKED_KEYWORDS],
          sessionEndsAt: sessionExpired ? null : (parsed.sessionEndsAt ?? null),
          sessionDuration: sessionExpired
            ? null
            : isValidDuration(parsed.sessionDuration)
              ? parsed.sessionDuration
              : null,
          pendingStopRequest,
          pendingStopAt,
          pendingStopMethod: pendingStopAt ? (parsed.pendingStopMethod ?? null) : null,
          pendingLevel,
          pendingLevelAt,
          pendingHardAction,
          pendingHardActionAt,
          pauseSeverity: pauseEndsAt && isValidSeverity(parsed.pauseSeverity) ? parsed.pauseSeverity : null,
          pauseEndsAt,
          pauseDurationMs:
            pauseEndsAt && typeof parsed.pauseDurationMs === 'number' && parsed.pauseDurationMs > 0
              ? parsed.pauseDurationMs
              : null,
          pauseReason: pauseEndsAt && isValidPauseReason(parsed.pauseReason) ? parsed.pauseReason : null,
          blockHistory,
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

    const current = settingsRef.current;
    const withStatus = syncPauseFromStatus(
      status,
      status.blockedCount !== current.blockedCount
        ? { ...current, blockedCount: status.blockedCount }
        : current,
    );
    // Se o Android já não tem a TUN e não há pedido de consentimento,
    // parada ou troca em andamento, não deixamos o app indicar proteção ativa.
    if (
      !status.running &&
      current.enabled &&
      !needsConsent &&
      !stoppingRef.current &&
      !current.pendingStopAt
    ) {
      persist({ ...withStatus, enabled: false, sessionEndsAt: null, sessionDuration: null });
    } else {
      settingsRef.current = withStatus;
      setSettings(withStatus);
    }
    return status;
  }, [needsConsent, persist, setRunningState]);

  /**
   * 2.3 (lado JS): o serviço pode ter reiniciado sozinho com intent nulo
   * e voltado no nível padrão (Mid). Reenviar o nível com o serviço
   * rodando é ignorado pelo Kotlin, então para e reinicia com o nível
   * salvo. A correção definitiva é o Kotlin ler o nível salvo quando o
   * intent for nulo. Só ressincroniza com sessão ativa — sem sessão, a
   * proteção não deveria estar rodando.
   */
  const resyncLevel = useCallback(
    async () => {
      if (resyncingRef.current || !isVpnSupported || !getNativeVpnModule()) return;
      resyncingRef.current = true;
      stoppingRef.current = true;
      try {
        // Reinício interno (para e volta na hora, com a mesma proteção
        // ou mais forte): não é um desligamento pedido pelo usuário, por
        // isso passa force=true e não é barrado por uma pausa ativa.
        await stopNativeVpn(true);
        setRunningState(false);
        // Dá tempo do serviço antigo encerrar antes de subir o novo,
        // senão o start é ignorado pelo nativo.
        await new Promise((resolve) => setTimeout(resolve, 500));
        const current = settingsRef.current;
        const sessionEndsAt = current.sessionEndsAt ?? -1;
        const result = startNativeVpn(current.level, current.safeSearch, sessionEndsAt);
        if (result.needsConsent) {
          setNeedsConsent(true);
        } else if (result.started) {
          setNeedsConsent(false);
        } else {
          setNeedsConsent(false);
          persist({
            ...settingsRef.current,
            enabled: false,
            sessionEndsAt: null,
            sessionDuration: null,
          });
        }
      } finally {
        stoppingRef.current = false;
        resyncingRef.current = false;
      }
    },
    [persist, setRunningState],
  );

  // Sincroniza o estado com os eventos do serviço nativo (2.4).
  useEffect(() => {
    if (!isVpnSupported) return;
    const subscription = addVpnStatusListener((status) => {
      const wasRunning = runningRef.current;
      setRunningState(status.running);
      setSettings((current) => {
        const next =
          status.blockedCount !== current.blockedCount
            ? { ...current, blockedCount: status.blockedCount }
            : current;
        return syncPauseFromStatus(status, next);
      });
      if (status.running) {
        // Serviço funcionando: o consentimento já foi dado.
        setNeedsConsent(false);
        // Sem sessão ativa, o serviço não deveria estar rodando (ex.:
        // reinício do sistema): para — a VPN só liga quando o usuário
        // ativa na home.
        const saved = settingsRef.current;
        if (!isSessionActive(saved)) {
          stoppingRef.current = true;
          // Limpeza do sistema (serviço rodando sem sessão): force=true.
          void stopNativeVpn(true).finally(() => {
            stoppingRef.current = false;
            setRunningState(false);
          });
          return;
        }
        // 2.3: nível nativo divergente do salvo (reinício sozinho).
        if (
          !saved.pendingStopAt &&
          !saved.pendingLevelAt &&
          status.level !== saved.level
        ) {
          void resyncLevel();
        }
        return;
      }
      // Transição rodando -> parado sem ter sido o JS a pedir: parada
      // externa (revogação nas Configurações do Android, morte do
      // serviço). Não deixa `enabled` mentindo que a proteção está ligada.
      if (
        (wasRunning || status.startFailed === true) &&
        settingsRef.current.enabled &&
        (!stoppingRef.current || status.startFailed === true) &&
        !settingsRef.current.pendingStopAt
      ) {
        setNeedsConsent(false);
        persist({
          ...settingsRef.current,
          enabled: false,
          sessionEndsAt: null,
          sessionDuration: null,
        });
      }
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A VPN NÃO liga sozinha ao abrir o app: só sincroniza o status. Se o
  // serviço estiver rodando sem sessão ativa (ex.: reinício do sistema),
  // para — a proteção só começa quando o usuário ativa na home.
  useEffect(() => {
    if (!loaded || !isVpnSupported) return;
    const status = refreshStatus();
    if (status?.running && !isSessionActive(settingsRef.current)) {
      stoppingRef.current = true;
      // Limpeza do sistema (serviço rodando sem sessão): force=true.
      void stopNativeVpn(true).finally(() => {
        stoppingRef.current = false;
        setRunningState(false);
      });
    }
    const interval = setInterval(refreshStatus, 10000);
    return () => clearInterval(interval);
  }, [loaded, refreshStatus]);

  // Fim da sessão: quando o prazo escolhido na home chega, desliga sozinha.
  // O prazo é o próprio usuário que escolheu — não é uma tentativa de
  // escapar da pausa — e o serviço nativo também desliga sozinho aqui.
  useEffect(() => {
    if (!settings.sessionEndsAt || !settings.enabled) return;
    const fire = () => {
      stoppingRef.current = true;
      void stopNativeVpn(true).finally(() => {
        stoppingRef.current = false;
        setRunningState(false);
        persist({
          ...settingsRef.current,
          enabled: false,
          sessionEndsAt: null,
          sessionDuration: null,
          pendingStopRequest: null,
        });
      });
    };
    const delay = settings.sessionEndsAt - Date.now();
    if (delay <= 0) {
      fire();
      return;
    }
    const timer = setTimeout(fire, delay);
    return () => clearTimeout(timer);
  }, [settings.sessionEndsAt, settings.enabled, persist, setRunningState]);

  // Desligamento com atraso (Hard): quando o prazo chega, desliga de fato.
  // Se uma pausa de segurança começou durante a espera, o desligamento
  // espera a pausa acabar — desligar no meio da pausa seria escapar dela.
  useEffect(() => {
    if (!settings.pendingStopAt) return;
    let timer: ReturnType<typeof setTimeout>;
    const fire = () => {
      const pauseEndsAt = settingsRef.current.pauseEndsAt;
      if (pauseEndsAt !== null && pauseEndsAt > Date.now()) {
        timer = setTimeout(fire, pauseEndsAt - Date.now());
        return;
      }
      stoppingRef.current = true;
      void stopNativeVpn(true).finally(() => {
        stoppingRef.current = false;
        setRunningState(false);
        persist({
          ...settingsRef.current,
          enabled: false,
          sessionEndsAt: null,
          sessionDuration: null,
          pendingStopAt: null,
          pendingStopMethod: null,
          pendingStopRequest: null,
        });
      });
    };
    const delay = settings.pendingStopAt - Date.now();
    if (delay <= 0) {
      fire();
      return;
    }
    timer = setTimeout(fire, delay);
    return () => clearTimeout(timer);
  }, [settings.pendingStopAt, persist, setRunningState]);

  // Mudança de nível com atraso (Hard): quando o prazo chega, aplica.
  // Igual ao desligamento: se uma pausa começou durante a espera, a
  // mudança espera a pausa acabar, para não enfraquecer a proteção no
  // meio da pausa.
  useEffect(() => {
    if (!settings.pendingLevelAt || !settings.pendingLevel) return;
    const target = settings.pendingLevel;
    let timer: ReturnType<typeof setTimeout>;
    const fire = () => {
      const pauseEndsAt = settingsRef.current.pauseEndsAt;
      if (pauseEndsAt !== null && pauseEndsAt > Date.now()) {
        timer = setTimeout(fire, pauseEndsAt - Date.now());
        return;
      }
      applyLevel(target);
    };
    const delay = settings.pendingLevelAt - Date.now();
    if (delay <= 0) {
      fire();
      return;
    }
    timer = setTimeout(fire, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.pendingLevelAt, settings.pendingLevel]);

  // Ação de enfraquecimento do Hard com atraso: quando o prazo chega,
  // aplica (desliga o SafeSearch ou tira a palavra da lista). Igual aos
  // outros atrasos: espera uma pausa ativa acabar antes de valer.
  useEffect(() => {
    if (!settings.pendingHardActionAt || !settings.pendingHardAction) return;
    const action = settings.pendingHardAction;
    let timer: ReturnType<typeof setTimeout>;
    const fire = () => {
      const pauseEndsAt = settingsRef.current.pauseEndsAt;
      if (pauseEndsAt !== null && pauseEndsAt > Date.now()) {
        timer = setTimeout(fire, pauseEndsAt - Date.now());
        return;
      }
      applyHardAction(action);
    };
    const delay = settings.pendingHardActionAt - Date.now();
    if (delay <= 0) {
      fire();
      return;
    }
    timer = setTimeout(fire, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.pendingHardActionAt, settings.pendingHardAction]);

  /**
   * Ativa a proteção com a duração escolhida na home. O prazo vai junto
   * para o serviço nativo, que desliga sozinho quando ele vence — mesmo
   * com o app fechado.
   */
  const start = useCallback(
    (duration: VpnDurationKey) => {
      if (!isVpnSupported || !getNativeVpnModule()) return;
      const option = VPN_DURATIONS.find((item) => item.key === duration) ?? VPN_DURATIONS[4];
      const sessionEndsAt = option.ms === null ? null : Date.now() + option.ms;
      const current = settingsRef.current;
      persist({
        ...current,
        enabled: true,
        sessionEndsAt,
        sessionDuration: option.key,
        pendingStopAt: null,
        pendingStopMethod: null,
        pendingStopRequest: null,
      });
      const result = startNativeVpn(current.level, current.safeSearch, sessionEndsAt ?? -1);
      if (result.needsConsent) setNeedsConsent(true);
      if (result.started) {
        setNeedsConsent(false);
      } else if (!result.needsConsent) {
        persist({
          ...settingsRef.current,
          enabled: false,
          sessionEndsAt: null,
          sessionDuration: null,
        });
      }
    },
    [persist],
  );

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
          sessionEndsAt: null,
          sessionDuration: null,
          pendingLevel: null,
          pendingLevelAt: null,
        });
        stoppingRef.current = true;
        // Troca já autorizada (sem sessão ativa, ou após o desbloqueio
        // do Hard): force=true — não é um desligamento pedido na hora.
        void stopNativeVpn(true).finally(() => {
          stoppingRef.current = false;
          setRunningState(false);
        });
        return;
      }
      const next = { ...settingsRef.current, level, pendingLevel: null, pendingLevelAt: null };
      persist(next);
      if (next.enabled && isVpnSupported && getNativeVpnModule()) {
        // O serviço nativo ignora um novo ACTION_START enquanto já está
        // rodando. Para aplicar o nível, ele precisa ser parado e iniciado
        // novamente com os parâmetros novos.
        void resyncLevel();
      }
    },
    [persist, resyncLevel, setRunningState],
  );

  /**
   * Aplica a troca do SafeSearch de fato (sem checar a fricção do Hard).
   * O serviço nativo só lê a opção ao iniciar, então com a VPN rodando
   * o serviço é parado e reiniciado com a nova opção (mesmo padrão do
   * resyncLevel, com 500 ms entre parar e subir). Com a VPN parada, só
   * persiste — o próximo start já usa a opção nova.
   */
  const applySafeSearch = useCallback(
    (enabled: boolean) => {
      const current = settingsRef.current;
      if (current.safeSearch === enabled) return;
      persist({ ...current, safeSearch: enabled });
      if (current.enabled && isVpnSupported && getNativeVpnModule()) {
        void resyncLevel();
      }
    },
    [persist, resyncLevel],
  );

  /**
   * Liga/desliga o SafeSearch. Ligar é sempre imediato. DESLIGAR no
   * nível Hard com a proteção ligada é enfraquecer a proteção — exige
   * a mesma fricção do desligamento: reflexão de 500 caracteres OU
   * código do contato de confiança, mais 15 minutos de espera. Sem o
   * desbloqueio, o pedido fica guardado em `pendingHardAction` e nada
   * muda. Durante uma pausa de segurança, nem o pedido começa.
   */
  const setSafeSearch = useCallback(
    (enabled: boolean): SetSafeSearchResult => {
      const current = settingsRef.current;
      if (enabled) {
        applySafeSearch(true);
        return { ok: true, delayedUntil: null };
      }
      if (current.safeSearch === false) return { ok: true, delayedUntil: null };
      if (isPauseActive(current)) return { ok: false, reason: 'pause-active' };
      if (current.level === 'hard' && current.enabled) {
        persist({ ...current, pendingHardAction: { kind: 'safesearch-off' }, pendingHardActionAt: null });
        return { ok: false, reason: 'hard-unlock-required' };
      }
      applySafeSearch(false);
      return { ok: true, delayedUntil: null };
    },
    [applySafeSearch, persist],
  );

  /**
   * Aplica a lista de palavras no serviço nativo. O nativo só lê a
   * lista ao iniciar, então com a VPN rodando o serviço é parado e
   * reiniciado com a lista nova (mesmo padrão do setSafeSearch).
   */
  const applyBlockedKeywords = useCallback(
    (keywords: string[]) => {
      setNativeBlockedKeywords(keywords);
      const current = settingsRef.current;
      if (current.enabled && isVpnSupported && getNativeVpnModule()) {
        void resyncLevel();
      }
    },
    [resyncLevel],
  );

  /** Adiciona uma palavra-chave (até 100 palavras, até 50 caracteres cada). */
  const addBlockedKeyword = useCallback(
    (word: string) => {
      const clean = word.trim().toLowerCase();
      if (!clean || clean.length > 50) return;
      // Rótulo genérico (ex.: "com", "br", "www") travaria quase toda a
      // internet: palavra curta casa com um rótulo inteiro. O nativo
      // também ignora esses termos (Blocklist.GENERIC_KEYWORDS); aqui a
      // recusa é para a palavra nem entrar na lista exibida.
      if (isGenericBlockedKeyword(clean)) return;
      const current = settingsRef.current;
      if (current.blockedKeywords.includes(clean) || current.blockedKeywords.length >= 100) return;
      const next = [...current.blockedKeywords, clean];
      persist({ ...current, blockedKeywords: next });
      applyBlockedKeywords(next);
    },
    [applyBlockedKeywords, persist],
  );

  /** Remove uma palavra-chave bloqueada de fato (sem a fricção do Hard). */
  const applyRemoveKeyword = useCallback(
    (word: string) => {
      const current = settingsRef.current;
      const next = current.blockedKeywords.filter((w) => w !== word);
      if (next.length === current.blockedKeywords.length) return;
      persist({ ...current, blockedKeywords: next });
      applyBlockedKeywords(next);
    },
    [applyBlockedKeywords, persist],
  );

  /**
   * Remove uma palavra-chave bloqueada. No nível Hard com a proteção
   * ligada, tirar uma palavra da lista é enfraquecer a proteção — exige
   * a mesma fricção do desligamento (reflexão/contato + 15 min). Sem o
   * desbloqueio, o pedido fica guardado em `pendingHardAction` e a
   * palavra continua bloqueando. Durante uma pausa, nem o pedido começa.
   */
  const removeBlockedKeyword = useCallback(
    (word: string): RemoveKeywordResult => {
      const current = settingsRef.current;
      if (!current.blockedKeywords.includes(word)) return { ok: true, delayedUntil: null };
      if (isPauseActive(current)) return { ok: false, reason: 'pause-active' };
      if (current.level === 'hard' && current.enabled) {
        persist({
          ...current,
          pendingHardAction: { kind: 'remove-keyword', keyword: word },
          pendingHardActionAt: null,
        });
        return { ok: false, reason: 'hard-unlock-required' };
      }
      applyRemoveKeyword(word);
      return { ok: true, delayedUntil: null };
    },
    [applyRemoveKeyword, persist],
  );

  /**
   * Aplica uma ação de enfraquecimento do Hard depois do desbloqueio
   * (quando o temporizador de 15 minutos chega). Limpa o pedido para a
   * ação não se repetir.
   */
  const applyHardAction = useCallback(
    (action: PendingHardAction) => {
      const current = settingsRef.current;
      if (action.kind === 'safesearch-off') {
        persist({ ...current, safeSearch: false, pendingHardAction: null, pendingHardActionAt: null });
        if (current.enabled && isVpnSupported && getNativeVpnModule()) {
          void resyncLevel();
        }
        return;
      }
      persist({ ...current, pendingHardAction: null, pendingHardActionAt: null });
      applyRemoveKeyword(action.keyword);
    },
    [applyRemoveKeyword, persist, resyncLevel],
  );

  /** Cancela um pedido de enfraquecimento do Hard ainda não aplicado. */
  const cancelPendingHardAction = useCallback(() => {
    persist({ ...settingsRef.current, pendingHardAction: null, pendingHardActionAt: null });
  }, [persist]);

  const setLevel = useCallback(
    (level: VpnLevel): SetLevelResult => {
      const current = settingsRef.current;
      // Trocar para Low com a sessão ativa é desligar a proteção — e
      // desligar antes do prazo só com a aprovação do contato de
      // confiança (código). Sem sessão ativa, trocar de nível é livre.
      if (level === 'low' && isSessionActive(current)) {
        return { ok: false, reason: 'trusted-code-required' };
      }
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
   * Gera o código de 6 dígitos para o contato de confiança aprovar a
   * desativação antes do prazo. O código NÃO é enviado por e-mail
   * automaticamente — ainda não há serviço de e-mail configurado. Ele é
   * mostrado na tela para o usuário passar ao contato (mensagem, ligação)
   * e o contato confirma dizendo o código de volta. O código vale 30
   * minutos e só serve uma vez.
   */
  const requestTrustedStopCode = useCallback((): TrustedStopCodeResult => {
    const contactEmail = protectionSettings.trustedContactEmail.trim();
    if (!contactEmail) {
      return { ok: false, reason: 'no-trusted-contact' };
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = Date.now() + TRUSTED_STOP_CODE_TTL_MS;
    persist({
      ...settingsRef.current,
      pendingStopRequest: { code, requestedAt: Date.now(), expiresAt },
    });
    return { ok: true, code, contactEmail, expiresAt };
  }, [persist, protectionSettings.trustedContactEmail]);

  const cancelTrustedStopRequest = useCallback(() => {
    persist({ ...settingsRef.current, pendingStopRequest: null });
  }, [persist]);

  /**
   * Confirma o código do contato de confiança. No Hard, agenda o
   * desligamento (ou a troca de nível, ou a ação de enfraquecimento)
   * para daqui a 15 minutos; nos outros níveis, desliga (ou troca o
   * nível) na hora. Durante uma pausa de segurança, a confirmação é
   * recusada — o código não é gasto e a proteção continua ligada.
   */
  const confirmTrustedStopCode = useCallback(
    async (
      code: string,
      purpose: 'stop' | 'level-change' | 'hard-action' = 'stop',
      targetLevel?: VpnLevel,
    ): Promise<ConfirmTrustedCodeResult> => {
      if (!isVpnSupported || !getNativeVpnModule()) {
        return { ok: false, reason: 'vpn-not-supported' };
      }
      const current = settingsRef.current;
      // A trava do interruptor na tela é só interface: a pausa é
      // checada aqui, antes de gastar o código — e o nativo também
      // recusa parar durante a pausa (ver stopNativeVpn).
      if (isPauseActive(current)) {
        return { ok: false, reason: 'pause-active' };
      }
      const request = current.pendingStopRequest;
      if (!request) return { ok: false, reason: 'no-request' };
      if (request.expiresAt <= Date.now()) {
        persist({ ...current, pendingStopRequest: null });
        return { ok: false, reason: 'code-expired' };
      }
      if (request.code.trim() !== code.trim()) {
        return { ok: false, reason: 'code-invalid' };
      }
      persist({ ...current, pendingStopRequest: null });
      if (purpose === 'hard-action') {
        const action = settingsRef.current.pendingHardAction;
        if (!action) return { ok: false, reason: 'no-request' };
        if (current.level === 'hard') {
          const delayedUntil = Date.now() + HARD_UNLOCK_DELAY_MS;
          persist({
            ...settingsRef.current,
            pendingHardAction: action,
            pendingHardActionAt: delayedUntil,
          });
          return { ok: true, delayedUntil };
        }
        applyHardAction(action);
        return { ok: true, delayedUntil: null };
      }
      if (purpose === 'level-change' && targetLevel) {
        if (current.level === 'hard') {
          const delayedUntil = Date.now() + HARD_UNLOCK_DELAY_MS;
          persist({
            ...settingsRef.current,
            pendingLevel: targetLevel,
            pendingLevelAt: delayedUntil,
          });
          return { ok: true, delayedUntil };
        }
        applyLevel(targetLevel);
        return { ok: true, delayedUntil: null };
      }
      if (current.level === 'hard') {
        const delayedUntil = Date.now() + HARD_UNLOCK_DELAY_MS;
        persist({
          ...settingsRef.current,
          pendingStopAt: delayedUntil,
          pendingStopMethod: 'trusted-contact',
        });
        return { ok: true, delayedUntil };
      }
      stoppingRef.current = true;
      let stopResult: { stopped: boolean; reason: string | null };
      try {
        stopResult = await stopNativeVpn();
      } finally {
        stoppingRef.current = false;
      }
      // Barreira nativa: se uma pausa começou entre a checagem acima e
      // a parada, o nativo recusa — e a proteção não é marcada como
      // desligada. O código já foi gasto; é só pedir outro quando a
      // pausa acabar.
      if (!stopResult.stopped) {
        return { ok: false, reason: 'pause-active' };
      }
      setRunningState(false);
      persist({
        ...settingsRef.current,
        enabled: false,
        sessionEndsAt: null,
        sessionDuration: null,
        pendingStopAt: null,
        pendingStopMethod: null,
        pendingStopRequest: null,
      });
      return { ok: true, delayedUntil: null };
    },
    [applyHardAction, applyLevel, persist, setRunningState],
  );

  /**
   * Baixar de Hard com a mesma autorização do desligamento: reflexão de
   * 500 caracteres OU contato de confiança, mais 15 minutos de espera.
   * O caminho do contato de confiança agora é por código: primeiro
   * `requestTrustedStopCode()` gera o código; depois
   * `confirmTrustedStopCode(code, 'level-change', level)` agenda a
   * mudança. Fora do Hard, aplica na hora.
   */
  const requestLevelChange = useCallback(
    async (
      level: VpnLevel,
      reflection: string,
      useTrustedContact = false,
      trustedCode?: string,
    ): Promise<LevelChangeResult> => {
      if (!isVpnSupported || !getNativeVpnModule()) {
        return { ok: false, reason: 'vpn-not-supported' };
      }
      const current = settingsRef.current;
      // A trava do interruptor na tela é só interface: a pausa é
      // checada aqui — baixar de nível no meio da pausa não vale.
      if (isPauseActive(current)) {
        return { ok: false, reason: 'pause-active' };
      }
      if (current.level !== 'hard' || level === 'hard') {
        applyLevel(level);
        return { ok: true, delayedUntil: null };
      }
      const hasReflection = reflection.trim().length >= REFLECTION_MIN_CHARS;
      const hasContact = protectionSettings.trustedContactEmail.trim().length > 0;
      if (useTrustedContact && !hasContact) {
        return { ok: false, reason: 'no-trusted-contact' };
      }
      if (useTrustedContact && !trustedCode) {
        return { ok: false, reason: 'trusted-code-required' };
      }
      if (!hasReflection && !useTrustedContact) {
        return { ok: false, reason: 'reflection-too-short' };
      }
      if (useTrustedContact && trustedCode) {
        return confirmTrustedStopCode(trustedCode, 'level-change', level);
      }
      const delayedUntil = Date.now() + HARD_UNLOCK_DELAY_MS;
      persist({ ...current, pendingLevel: level, pendingLevelAt: delayedUntil });
      return { ok: true, delayedUntil };
    },
    [applyLevel, confirmTrustedStopCode, persist, protectionSettings.trustedContactEmail],
  );

  /**
   * Desbloqueio do Hard para uma ação de enfraquecimento (desligar o
   * SafeSearch ou tirar uma palavra da lista): reflexão de 500
   * caracteres OU código do contato de confiança, mais 15 minutos de
   * espera — a mesma fricção do desligamento e da troca de nível. O
   * caminho do contato de confiança é por código: primeiro
   * `requestTrustedStopCode()` gera o código; depois
   * `confirmTrustedStopCode(code, 'hard-action')` agenda a ação. Fora
   * do Hard, aplica na hora. Durante uma pausa, nem o desbloqueio
   * começa.
   */
  const requestHardAction = useCallback(
    async (
      action: PendingHardAction,
      reflection: string,
      useTrustedContact = false,
      trustedCode?: string,
    ): Promise<HardActionResult> => {
      if (!isVpnSupported || !getNativeVpnModule()) {
        return { ok: false, reason: 'vpn-not-supported' };
      }
      const current = settingsRef.current;
      if (isPauseActive(current)) {
        return { ok: false, reason: 'pause-active' };
      }
      if (current.level !== 'hard' || !current.enabled) {
        applyHardAction(action);
        return { ok: true, delayedUntil: null };
      }
      const hasReflection = reflection.trim().length >= REFLECTION_MIN_CHARS;
      const hasContact = protectionSettings.trustedContactEmail.trim().length > 0;
      if (useTrustedContact && !hasContact) {
        return { ok: false, reason: 'no-trusted-contact' };
      }
      if (useTrustedContact && !trustedCode) {
        return { ok: false, reason: 'trusted-code-required' };
      }
      if (!hasReflection && !useTrustedContact) {
        return { ok: false, reason: 'reflection-too-short' };
      }
      if (useTrustedContact && trustedCode) {
        return confirmTrustedStopCode(trustedCode, 'hard-action');
      }
      const delayedUntil = Date.now() + HARD_UNLOCK_DELAY_MS;
      persist({ ...current, pendingHardAction: action, pendingHardActionAt: delayedUntil });
      return { ok: true, delayedUntil };
    },
    [applyHardAction, confirmTrustedStopCode, persist, protectionSettings.trustedContactEmail],
  );

  /**
   * Desligar antes do prazo acabar: só com a aprovação do contato de
   * confiança (código) — em qualquer nível. No Hard, a reflexão de 500
   * caracteres continua sendo a alternativa, com 15 minutos de espera.
   * Quando o prazo da sessão acaba, a VPN desliga sozinha e não precisa
   * de aprovação nenhuma.
   */
  const requestStop = useCallback(
    async (reflection: string, useTrustedContact = false): Promise<StopRequestResult> => {
      if (!isVpnSupported || !getNativeVpnModule()) {
        return { ok: false, reason: 'vpn-not-supported' };
      }
      const current = settingsRef.current;
      // A trava do interruptor na tela é só interface: a pausa é
      // checada aqui — desligar no meio da pausa não vale, nem com
      // reflexão pronta nem com código do contato.
      if (isPauseActive(current)) {
        return { ok: false, reason: 'pause-active' };
      }
      if (current.level === 'hard') {
        const hasReflection = reflection.trim().length >= REFLECTION_MIN_CHARS;
        const hasContact = protectionSettings.trustedContactEmail.trim().length > 0;
        if (useTrustedContact && !hasContact) {
          return { ok: false, reason: 'no-trusted-contact' };
        }
        if (useTrustedContact && !hasReflection) {
          return { ok: false, reason: 'trusted-code-required' };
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
      // Mid/Low: desligar antes do prazo só com o código do contato.
      return { ok: false, reason: 'trusted-code-required' };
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
      safeSearch: settings.safeSearch,
      blockedKeywords: settings.blockedKeywords,
      needsConsent,
      sessionEndsAt: settings.sessionEndsAt,
      sessionDuration: settings.sessionDuration,
      pauseSeverity: settings.pauseSeverity,
      pauseEndsAt: settings.pauseEndsAt,
      pauseDurationMs: settings.pauseDurationMs,
      pauseReason: settings.pauseReason,
      blockHistory: settings.blockHistory,
      pendingStopRequest: settings.pendingStopRequest,
      pendingStopAt: settings.pendingStopAt,
      pendingStopMethod: settings.pendingStopMethod,
      pendingLevel: settings.pendingLevel,
      pendingLevelAt: settings.pendingLevelAt,
      pendingHardAction: settings.pendingHardAction,
      pendingHardActionAt: settings.pendingHardActionAt,
      trustedContactName: protectionSettings.trustedContactName,
      trustedContactEmail: protectionSettings.trustedContactEmail,
      setLevel,
      setSafeSearch,
      addBlockedKeyword,
      removeBlockedKeyword,
      start,
      requestStop,
      requestLevelChange,
      requestHardAction,
      requestTrustedStopCode,
      confirmTrustedStopCode,
      cancelTrustedStopRequest,
      cancelPendingStop,
      cancelPendingLevelChange,
      cancelPendingHardAction,
      refreshStatus,
    }),
    [
      settings,
      running,
      needsConsent,
      protectionSettings.trustedContactName,
      protectionSettings.trustedContactEmail,
      setLevel,
      setSafeSearch,
      addBlockedKeyword,
      removeBlockedKeyword,
      start,
      requestStop,
      requestLevelChange,
      requestHardAction,
      requestTrustedStopCode,
      confirmTrustedStopCode,
      cancelTrustedStopRequest,
      cancelPendingStop,
      cancelPendingLevelChange,
      cancelPendingHardAction,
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
