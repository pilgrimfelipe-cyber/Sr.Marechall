/**
 * Administração local do Sr.Marechal (v1) — uso pessoal, sem servidor.
 *
 * O app hoje é só do Felipe e os dados ficam no celular dele, então o
 * histórico de acessos e o bloqueio de acesso são registrados localmente
 * (AsyncStorage), sem enviar nada para fora do aparelho.
 *
 * O que é registrado em cada entrada: conta (e-mail), data/hora e aparelho.
 * Localização (cidade) NÃO é registrada — o app não coleta localização.
 *
 * Quem pode bloquear/liberar: só a conta administradora. A confirmação de
 * "é administrador" vem do servidor (getAdminAccess, que confere o e-mail
 * SRMARECHAL_ADMIN_EMAIL). Como fallback local, o e-mail principal de
 * administrador configurado no build (EXPO_PUBLIC_SRMARECHAL_ADMIN_EMAIL,
 * hoje corretorfelipeke@gmail.com) também é reconhecido — isso faz o admin
 * funcionar no uso pessoal sem servidor. E quem bloqueou (e-mail
 * registrado no momento do bloqueio) também pode liberar — isso evita que
 * o admin fique trancado para fora do próprio app se o servidor estiver
 * indisponível no momento da liberação.
 *
 * Nenhuma senha fica neste arquivo nem em nenhum outro do projeto: a senha
 * da conta é criada pelo Felipe no cadastro/login do app (Clerk).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type AccessLogKind = 'login' | 'block' | 'unblock';

export interface AccessLogEntry {
  id: string;
  kind: AccessLogKind;
  email: string;
  /** ISO 8601 da entrada. */
  at: string;
  /** Rótulo do aparelho, ex.: "Android · Galaxy A54". Sem localização. */
  device: string;
}

export interface AccessBlockState {
  blocked: boolean;
  blockedAt: string | null;
  blockedBy: string | null;
}

const LOG_KEY = '@srmarechal/admin/access-log';
const BLOCK_KEY = '@srmarechal/admin/access-blocked';
const MAX_LOG_ENTRIES = 200;

/** E-mail principal de administrador (variável pública do build, eas.json). */
export function getPrimaryAdminEmail(): string {
  const fromEnv = typeof process.env.EXPO_PUBLIC_SRMARECHAL_ADMIN_EMAIL === 'string'
    ? process.env.EXPO_PUBLIC_SRMARECHAL_ADMIN_EMAIL.trim().toLowerCase()
    : '';
  return fromEnv || 'corretorfelipeke@gmail.com';
}

/** Verdadeiro quando o e-mail é o do administrador principal. */
export function isPrimaryAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === getPrimaryAdminEmail();
}

export function getDeviceLabel(): string {
  const system = Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS;
  const name = typeof Constants.deviceName === 'string' && Constants.deviceName.trim().length > 0
    ? Constants.deviceName.trim()
    : null;
  return name ? `${system} · ${name}` : system;
}

function isAccessLogEntry(value: unknown): value is AccessLogEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    (entry.kind === 'login' || entry.kind === 'block' || entry.kind === 'unblock') &&
    typeof entry.email === 'string' &&
    typeof entry.at === 'string' &&
    typeof entry.device === 'string'
  );
}

export async function loadAccessLog(): Promise<AccessLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(LOG_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isAccessLogEntry);
  } catch {
    return [];
  }
}

async function appendAccessLog(entry: AccessLogEntry): Promise<AccessLogEntry[]> {
  const current = await loadAccessLog();
  const next = [entry, ...current].slice(0, MAX_LOG_ENTRIES);
  try {
    await AsyncStorage.setItem(LOG_KEY, JSON.stringify(next));
  } catch {
    // Histórico é informativo; nunca deve travar a entrada no app.
  }
  return next;
}

export async function recordAccessEntry(
  kind: AccessLogKind,
  email: string,
): Promise<AccessLogEntry[]> {
  const entry: AccessLogEntry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
    kind,
    email,
    at: new Date().toISOString(),
    device: getDeviceLabel(),
  };
  return appendAccessLog(entry);
}

export async function clearAccessLog(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LOG_KEY);
  } catch {
    // Sem efeito: o histórico é só informativo.
  }
}

export async function loadAccessBlock(): Promise<AccessBlockState> {
  try {
    const raw = await AsyncStorage.getItem(BLOCK_KEY);
    if (!raw) return { blocked: false, blockedAt: null, blockedBy: null };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { blocked: false, blockedAt: null, blockedBy: null };
    }
    const state = parsed as Record<string, unknown>;
    return {
      blocked: state.blocked === true,
      blockedAt: typeof state.blockedAt === 'string' ? state.blockedAt : null,
      blockedBy: typeof state.blockedBy === 'string' ? state.blockedBy : null,
    };
  } catch {
    return { blocked: false, blockedAt: null, blockedBy: null };
  }
}

export async function setAccessBlocked(
  blocked: boolean,
  byEmail: string,
): Promise<AccessBlockState> {
  const next: AccessBlockState = {
    blocked,
    blockedAt: blocked ? new Date().toISOString() : null,
    blockedBy: blocked ? byEmail : null,
  };
  try {
    await AsyncStorage.setItem(BLOCK_KEY, JSON.stringify(next));
  } catch {
    // Se não persistir, o bloqueio não vale; quem chamou deve conferir o retorno.
  }
  await recordAccessEntry(blocked ? 'block' : 'unblock', byEmail);
  return next;
}
