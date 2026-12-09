/**
 * Ponte JS/TS para o módulo nativo `SrMarechalVpn` (Android).
 *
 * O módulo vive em `modules/sr-marechal-vpn/` e é autolinkado pelo Expo —
 * por isso ele NÃO é uma dependência `file:` do package.json (isso criaria
 * uma cópia duplicada do módulo nativo no build).
 *
 * No Expo Go ou na web o módulo nativo não existe: `isVpnSupported` é
 * false e as chamadas devolvem um erro claro, em vez de fingir que a
 * proteção está ativa. A VPN só funciona num dev build / APK.
 */
import { Platform } from 'react-native';
import { requireNativeModule, type NativeModule } from 'expo';

export type VpnLevel = 'low' | 'mid' | 'hard';

export type BlockSeverity = 'leve' | 'media' | 'grave';
export type PauseReason = 'domain' | 'keyword' | 'doh';

export interface VpnStatus {
  running: boolean;
  level: VpnLevel;
  blockedCount: number;
  /** Indica que uma tentativa de início falhou (não é uma parada solicitada pelo usuário). */
  startFailed?: boolean;
  /** SafeSearch ativo no serviço nativo (resolvedores de família + busca segura forçada). */
  safeSearch: boolean;
  /** Pausa de segurança ativa (null = sem pausa): gravidade, fim, duração e motivo genérico. */
  pauseSeverity: BlockSeverity | null;
  pauseEndsAt: number | null;
  pauseDurationMs: number | null;
  pauseReason: PauseReason | null;
}

export interface VpnStartResult {
  started: boolean;
  needsConsent: boolean;
  error: string | null;
}

export interface VpnStopResult {
  stopped: boolean;
  reason: string | null;
}

export interface SrMarechalVpnNativeModule {
  isSupported(): boolean;
  getStatus(): VpnStatus;
  startVpn(level: VpnLevel, safeSearch: boolean, sessionEndsAtMs?: number): VpnStartResult;
  /** Para a VPN; recusa (`stopped: false`) durante uma pausa de segurança, salvo `force`. */
  stopVpn(force?: boolean): Promise<VpnStopResult>;
  /** Salva as palavras-chave bloqueadas (uma por linha). */
  setBlockedKeywords(keywordsCsv: string): boolean;
  addListener(event: 'onVpnStatusChanged', listener: (status: VpnStatus) => void): { remove(): void };
}

export const isVpnSupported: boolean = Platform.OS === 'android';

let nativeModule: SrMarechalVpnNativeModule | null = null;

if (isVpnSupported) {
  try {
    nativeModule = requireNativeModule<SrMarechalVpnNativeModule>('SrMarechalVpn');
  } catch {
    // Expo Go / build sem o módulo: a VPN fica indisponível, sem fingir proteção.
    nativeModule = null;
  }
}

export function getNativeVpnModule(): SrMarechalVpnNativeModule | null {
  return nativeModule;
}

export function getVpnStatus(): VpnStatus {
  const empty: VpnStatus = {
    running: false,
    level: 'mid',
    blockedCount: 0,
    safeSearch: true,
    pauseSeverity: null,
    pauseEndsAt: null,
    pauseDurationMs: null,
    pauseReason: null,
  };
  if (!nativeModule) return empty;
  try {
    const status = nativeModule.getStatus();
    const pauseSeverity =
      status.pauseSeverity === 'leve' || status.pauseSeverity === 'media' || status.pauseSeverity === 'grave'
        ? status.pauseSeverity
        : null;
    const pauseReason =
      status.pauseReason === 'domain' || status.pauseReason === 'keyword' || status.pauseReason === 'doh'
        ? status.pauseReason
        : null;
    const pauseEndsAt =
      typeof status.pauseEndsAt === 'number' && status.pauseEndsAt > 0 ? status.pauseEndsAt : null;
    return {
      ...status,
      safeSearch: status.safeSearch ?? true,
      pauseSeverity: pauseEndsAt ? pauseSeverity : null,
      pauseEndsAt,
      pauseDurationMs:
        typeof status.pauseDurationMs === 'number' && status.pauseDurationMs > 0
          ? status.pauseDurationMs
          : null,
      pauseReason: pauseEndsAt ? pauseReason : null,
    };
  } catch {
    return empty;
  }
}

/**
 * Inicia a VPN. `sessionEndsAtMs` é o fim da sessão em ms (epoch) ou -1
 * para indefinido: o serviço nativo desliga sozinho quando o prazo vence,
 * mesmo com o app fechado. Sem sessão ativa o serviço não reinicia
 * sozinho — a VPN só liga quando o usuário ativa na home.
 */
export function startNativeVpn(level: VpnLevel, safeSearch = true, sessionEndsAtMs = -1): VpnStartResult {
  if (!nativeModule) {
    return { started: false, needsConsent: false, error: 'vpn-not-supported' };
  }
  return nativeModule.startVpn(level, safeSearch, sessionEndsAtMs);
}

/**
 * Para a VPN. Sem `force`, o nativo recusa a parada durante uma pausa
 * de segurança ativa (devolve `stopped: false`) — a proteção não pode
 * ser desligada até a contagem acabar. Paradas internas do app (fim da
 * sessão, desligamento já aprovado, reinício para aplicar uma mudança)
 * passam `force: true`. Sem o módulo nativo (Expo Go/web), não há nada
 * para parar e a parada conta como feita.
 */
export async function stopNativeVpn(force = false): Promise<VpnStopResult> {
  if (!nativeModule) return { stopped: true, reason: null };
  try {
    const result = await nativeModule.stopVpn(force);
    if (typeof result?.stopped === 'boolean') return result;
    return { stopped: true, reason: null };
  } catch {
    return { stopped: false, reason: 'stop-failed' };
  }
}

/**
 * Salva as palavras-chave bloqueadas no serviço nativo (uma por linha).
 * O serviço lê a lista ao iniciar; com a VPN rodando, o VpnContext
 * reinicia o serviço para aplicar. Sem módulo nativo, não faz nada.
 */
export function setNativeBlockedKeywords(keywords: string[]): void {
  if (!nativeModule) return;
  try {
    nativeModule.setBlockedKeywords(keywords.join('\n'));
  } catch {
    // Sem o módulo nativo (Expo Go/web), a lista só vive no JS.
  }
}

export function addVpnStatusListener(listener: (status: VpnStatus) => void): { remove(): void } {
  if (!nativeModule) return { remove() {} };
  return nativeModule.addListener('onVpnStatusChanged', listener);
}

export { ADULT_DOMAINS, DOH_HOSTS, DEFAULT_BLOCKED_KEYWORDS, isBlockedDomain, isKeywordBlocked, isGenericBlockedKeyword } from './blocklist';
export { ESSENTIAL_WHITELIST, isEssentialDomain } from './whitelist';
