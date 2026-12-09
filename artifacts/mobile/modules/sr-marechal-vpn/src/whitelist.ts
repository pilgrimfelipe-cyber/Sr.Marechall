/**
 * Lista branca da VPN do Sr.Marechal: serviços essenciais que NUNCA são
 * bloqueados, em nenhum nível. A VPN só bloqueia DNS de domínios adultos
 * e de DoH; estes domínios passam direto.
 *
 * Em Hard, remover um item essencial exige a mesma fricção do desligamento
 * (reflexão de 500 caracteres ou contato de confiança + 15 min).
 */
export interface WhitelistedService {
  id: string;
  label: string;
  /** Domínios liberados (casa exato ou subdomínio). */
  domains: readonly string[];
}

export const ESSENTIAL_WHITELIST: readonly WhitelistedService[] = [
  { id: 'emergency', label: 'Emergências e serviços públicos', domains: ['190.gov.br', '192.gov.br', '193.gov.br', 'sos.gov.br'] },
  { id: 'whatsapp', label: 'WhatsApp', domains: ['whatsapp.com', 'whatsapp.net', 'wa.me'] },
  { id: 'sms-calls', label: 'Ligações e SMS', domains: [] },
  { id: 'banks', label: 'Bancos', domains: ['bradesco.com.br', 'itau.com.br', 'santander.com.br', 'bb.com.br', 'caixa.gov.br', 'nubank.com.br', 'inter.co', 'picpay.com', 'mercadopago.com.br'] },
  { id: 'email', label: 'E-mail', domains: ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'proton.me'] },
  { id: 'maps', label: 'Mapas', domains: ['google.com', 'google.com.br', 'maps.google.com', 'waze.com', 'openstreetmap.org'] },
  { id: 'play-store', label: 'Google Play', domains: ['play.google.com', 'play.googleapis.com', 'android.clients.google.com'] },
  { id: 'srmarechal', label: 'API do Sr.Marechal', domains: [] },
];

export function isEssentialDomain(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/\.$/, '');
  return ESSENTIAL_WHITELIST.some((service) =>
    service.domains.some((domain) => normalized === domain || normalized.endsWith(`.${domain}`)),
  );
}
