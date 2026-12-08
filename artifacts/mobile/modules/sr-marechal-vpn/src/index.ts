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

export interface VpnStatus {
  running: boolean;
  level: VpnLevel;
  blockedCount: number;
}

export interface VpnStartResult {
  started: boolean;
  needsConsent: boolean;
  error: string | null;
}

export interface SrMarechalVpnNativeModule {
  isSupported(): boolean;
  getStatus(): VpnStatus;
  startVpn(level: VpnLevel): VpnStartResult;
  stopVpn(): Promise<void>;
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
  if (!nativeModule) return { running: false, level: 'mid', blockedCount: 0 };
  try {
    return nativeModule.getStatus();
  } catch {
    return { running: false, level: 'mid', blockedCount: 0 };
  }
}

export function startNativeVpn(level: VpnLevel): VpnStartResult {
  if (!nativeModule) {
    return { started: false, needsConsent: false, error: 'vpn-not-supported' };
  }
  return nativeModule.startVpn(level);
}

export async function stopNativeVpn(): Promise<void> {
  if (!nativeModule) return;
  await nativeModule.stopVpn();
}

export function addVpnStatusListener(listener: (status: VpnStatus) => void): { remove(): void } {
  if (!nativeModule) return { remove() {} };
  return nativeModule.addListener('onVpnStatusChanged', listener);
}

export { ADULT_DOMAINS, DOH_HOSTS, isBlockedDomain } from './blocklist';
export { ESSENTIAL_WHITELIST, isEssentialDomain } from './whitelist';
