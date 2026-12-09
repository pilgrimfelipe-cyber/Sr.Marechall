package expo.modules.srmarechalvpn

/**
 * Lista de bloqueio da VPN local do Sr.Marechal.
 *
 * Somente DOMÍNIOS (sem conteúdo, sem URLs). A lista é a referência de
 * runtime no Android; a cópia em `src/blocklist.ts` é a mesma lista para
 * exibição na interface e deve ser mantida em sincronia.
 *
 * Regra de casamento: exato ou sufixo — `x.pornhub.com` casa com
 * `pornhub.com`, mas `notpornhub.com` NÃO casa.
 */
object Blocklist {
  /** Domínios adultos bloqueados (lista inicial, atualizável por release). */
  val ADULT_DOMAINS: Set<String> = setOf(
    "pornhub.com", "pornhubpremium.com", "xvideos.com", "xvideos2.com",
    "xnxx.com", "xnxx2.com", "redtube.com", "youporn.com", "brazzers.com",
    "porn.com", "xhamster.com", "xhamster2.com", "chaturbate.com",
    "livejasmin.com", "stripchat.com", "cam4.com", "camsoda.com",
    "onlyfans.com", "fansly.com", "manyvids.com", "clips4sale.com",
    "tube8.com", "beeg.com", "spankbang.com", "eporner.com", "tnaflix.com",
    "empflix.com", "hclips.com", "drtuber.com", "faphouse.com",
    "motherless.com", "erome.com", "xgroovy.com", "gotporn.com",
    "porn300.com", "pornhat.com", "povaddict.com", "sex.com",
    "adultfriendfinder.com", "ashley-madison.com", "fetlife.com",
    "flirt4free.com", "imlive.com", "bongacams.com", "amateurtv.com",
    "myfreecams.com", "camster.com", "sexlikereal.com", "vrporn.com",
    "naughtyamerica.com", "realitykings.com", "mofos.com", "twistys.com",
    "digitalplayground.com", "penthouse.com", "playboy.com",
    "hustler.com", "xconfessions.com",
  )

  /**
   * Domínios essenciais espelhados de `src/whitelist.ts`. A lista branca
   * tem precedência sobre domínios adultos e palavras-chave personalizadas,
   * para que um termo cadastrado não interrompa bancos, e-mail, mapas,
   * WhatsApp ou Google Play.
   */
  val ESSENTIAL_DOMAINS: Set<String> = setOf(
    "190.gov.br", "192.gov.br", "193.gov.br", "sos.gov.br",
    "whatsapp.com", "whatsapp.net", "wa.me",
    "bradesco.com.br", "itau.com.br", "santander.com.br", "bb.com.br",
    "caixa.gov.br", "nubank.com.br", "inter.co", "picpay.com", "mercadopago.com.br",
    "gmail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "proton.me",
    "google.com", "google.com.br", "maps.google.com", "waze.com", "openstreetmap.org",
    "play.google.com", "play.googleapis.com", "android.clients.google.com",
  )

  fun isEssential(host: String): Boolean {
    val normalized = normalize(host)
    return normalized.isNotEmpty() && ESSENTIAL_DOMAINS.any {
      normalized == it || normalized.endsWith(".$it")
    }
  }

  /**
   * Hosts de DNS-over-HTTPS / DNS-over-TLS conhecidos. Bloqueá-los por nome
   * impede o uso dos endpoints conhecidos quando o cliente precisa resolver
   * o hostname. DoH/DoT por IP literal não passa pelo DNS e permanece fora
   * do alcance desta VPN DNS-only; não roteamos IPs públicos compartilhados,
   * pois isso bloquearia também outros serviços legítimos nesses endereços.
   */
  val DOH_HOSTS: Set<String> = setOf(
    "dns.google", "dns.google.com", "cloudflare-dns.com", "one.one.one.one",
    "dns.quad9.net", "doh.opendns.com", "dns.nextdns.io",
    "dns.adguard-dns.com", "doh.cleanbrowsing.org", "dns.safedns.com",
    "doh.dns.sb", "unfiltered.adguard-dns.com", "family.adguard-dns.com",
    "dns10.quad9.net", "dns11.quad9.net", "dns12.quad9.net",
    "dns.opendns.com", "doh.libredns.gr", "doh.ffmuc.net",
  )

  /**
   * Limite de proteção por DNS: hosts conhecidos de DoH/DoT são bloqueados
   * por nome. Conexões diretas a IP literal não são interceptadas, porque
   * uma rota por IP capturaria todas as portas e protocolos daquele endereço,
   * causando bloqueios colaterais em serviços legítimos compartilhados.
   */

  /**
   * SafeSearch por DNS: buscadores mapeados para o seu endereço de busca
   * segura (o padrão que Google, Bing e DuckDuckGo documentam para redes
   * com filtro de família) e o YouTube mapeado para o modo restrito. A
   * resposta é um CNAME local (ver `Dns.buildCnameResponse`): o buscador
   * é consultado no endereço seguro e responde já em modo seguro, sem o
   * app tocar em conteúdo. Só os nomes exatos abaixo são forçados —
   * subdomínios como mail.google.com NÃO entram, para não quebrar os
   * outros serviços. Inclui o Google Brasil (google.com.br) e o YouTube
   * (youtube.com, m.youtube.com e a API youtubei.googleapis.com, usada
   * pelo app do YouTube) — sem eles, a busca brasileira e os vídeos
   * ficavam fora do modo seguro.
   */
  val SAFESEARCH_TARGETS: Map<String, String> = mapOf(
    "google.com" to "forcesafesearch.google.com",
    "www.google.com" to "forcesafesearch.google.com",
    "google.com.br" to "forcesafesearch.google.com",
    "www.google.com.br" to "forcesafesearch.google.com",
    "bing.com" to "strict.bing.com",
    "www.bing.com" to "strict.bing.com",
    "duckduckgo.com" to "safe.duckduckgo.com",
    "www.duckduckgo.com" to "safe.duckduckgo.com",
    "youtube.com" to "restrict.youtube.com",
    "www.youtube.com" to "restrict.youtube.com",
    "m.youtube.com" to "restrict.youtube.com",
    "youtubei.googleapis.com" to "restrict.youtube.com",
  )

  /** Destino de SafeSearch para [host], ou null se ele não é um buscador forçado. */
  fun safeSearchTarget(host: String): String? = SAFESEARCH_TARGETS[normalize(host)]

  fun normalize(host: String): String =
    host.trim().lowercase().removeSuffix(".")

  /**
   * Palavras-chave bloqueadas (padrão inicial, editável pelo usuário na
   * tela de Proteção/VPN). Termos genéricos relacionados a conteúdo
   * adulto — sem detalhar conteúdo explícito.
   *
   * Como a VPN é só DNS, a palavra NÃO é lida dentro de uma busca
   * digitada (o texto da busca viaja criptografado por HTTPS e o app
   * não descriptografa nada): o que é travado é o DOMÍNIO que contém
   * a palavra. Ex.: "mulheres nuas" trava `mulheresnuas.com`. A busca
   * em si é coberta pelo SafeSearch forçado (Google/Bing/DuckDuckGo).
   */
  val DEFAULT_BLOCKED_KEYWORDS: Set<String> = setOf(
    "porn", "porno", "pornografia", "sexo", "sex", "xxx", "hentai",
    "nua", "nuas", "nu", "pelada", "pelado", "peladas",
    "erotico", "erotica", "adulto", "adulta", "adult",
    "camgirl", "sexcam", "transar", "putaria",
  )

  /** Normaliza uma palavra-chave: minúsculas, sem espaços nem hífens. */
  fun normalizeKeyword(word: String): String =
    word.trim().lowercase().filter { it.isLetterOrDigit() }

  /**
   * Rótulos genéricos que NUNCA podem virar palavra bloqueada: são TLDs
   * (`com`, `br`, `net`...) ou `www`. Sem esta guarda, cadastrar "com"
   * travaria praticamente toda a internet — palavra curta casa com um
   * rótulo inteiro, e quase todo domínio tem o rótulo `com`
   * (ex.: `exemplo.com`, `uol.com.br`). [isKeywordBlocked] ignora esses
   * termos mesmo que já estejam salvos; a interface também recusa
   * cadastrá-los (ver `VpnContext.addBlockedKeyword`).
   */
  val GENERIC_KEYWORDS: Set<String> = setOf(
    "com", "net", "org", "io", "co", "me", "app", "dev", "gov", "edu",
    "info", "br", "uk", "us", "xyz", "online", "site", "top", "club",
    "link", "pro", "biz", "tv", "cc", "ai", "www",
  )

  fun isGenericKeyword(word: String): Boolean =
    normalizeKeyword(word) in GENERIC_KEYWORDS

  /**
   * Verdadeiro se o domínio contém alguma palavra-chave bloqueada.
   * Regra anti-falso-positivo: palavras com 4+ letras casam como
   * substring do domínio achatado (sem pontos/hífens) — ex.: "porn"
   * trava `pornhub.com`; palavras curtas (ex.: "sex", "nu") só casam
   * com um rótulo inteiro — ex.: `sex.com` trava, mas `essex.com`
   * não trava.
   */
  fun isKeywordBlocked(host: String, keywords: Set<String>): Boolean {
    val normalized = normalize(host)
    if (normalized.isEmpty() || isEssential(normalized)) return false
    val cleanKeywords = keywords.map(::normalizeKeyword)
      .filter { it.isNotEmpty() && it !in GENERIC_KEYWORDS }
    if (cleanKeywords.isEmpty()) return false
    val squashed = normalized.filter { it.isLetterOrDigit() }
    val labels = normalized.split(".", "-")
    return cleanKeywords.any { kw ->
      if (kw.length >= 4) squashed.contains(kw) else labels.any { it == kw }
    }
  }

  /**
   * Gravidade da tentativa bloqueada — define a "pausa de segurança":
   * LEVE = 1 minuto, MÉDIA = 3 minutos, GRAVE = 5 minutos.
   *
   * Classificação (documentada, sem detalhar conteúdo):
   * - Domínios: portais de vídeo explícito e cams ao vivo = GRAVE;
   *   plataformas de criadores e namoro adulto = MÉDIA; revistas
   *   eróticas editoriais = LEVE. Domínio adulto fora dessas listas
   *   cai em GRAVE por padrão. Hosts de DoH/DoT (tentativa de
   *   contornar o DNS local) = MÉDIA.
   * - Palavras-chave: termos explícitos (porn, xxx, hentai, sexcam,
   *   camgirl, putaria, transar...) = GRAVE; termos de nudez/sexo
   *   (sexo, erótico, pelada, nua...) = MÉDIA; termos genéricos
   *   (adulto, nu) = LEVE. Palavra cadastrada pelo usuário sem
   *   classificação própria = MÉDIA. Quando domínio e palavra casam
   *   juntos, vale a maior gravidade.
   */
  enum class BlockSeverity(val label: String, val minutes: Int) {
    LEVE("Leve", 1),
    MEDIA("Média", 3),
    GRAVE("Grave", 5),
  }

  private val GRAVE_KEYWORDS: Set<String> = setOf(
    "porn", "porno", "pornografia", "xxx", "hentai", "putaria",
    "sexcam", "camgirl", "transar",
  )
  private val MEDIA_KEYWORDS: Set<String> = setOf(
    "sexo", "sex", "erotico", "erotica", "pelada", "pelado",
    "peladas", "nua", "nuas",
  )
  private val LEVE_KEYWORDS: Set<String> = setOf("nu", "adulto", "adulta", "adult")

  private val MEDIA_DOMAINS: Set<String> = setOf(
    "onlyfans.com", "fansly.com", "manyvids.com", "clips4sale.com",
    "adultfriendfinder.com", "ashley-madison.com", "fetlife.com",
  )
  private val LEVE_DOMAINS: Set<String> = setOf(
    "playboy.com", "penthouse.com", "hustler.com",
  )

  /**
   * Gravidade de uma tentativa bloqueada + motivo genérico ("domain",
   * "keyword" ou "doh"). O motivo NÃO inclui o domínio consultado:
   * nenhum histórico de navegação é registrado, só a gravidade, a
   * duração e o tipo do gatilho.
   */
  fun severityFor(host: String, keywords: Set<String>): Pair<BlockSeverity, String> {
    val normalized = normalize(host)
    if (normalized.isEmpty()) return BlockSeverity.LEVE to "domain"
    if (DOH_HOSTS.any { normalized == it || normalized.endsWith(".$it") }) {
      return BlockSeverity.MEDIA to "doh"
    }
    var severity: BlockSeverity? = null
    var reason = "domain"
    if (ADULT_DOMAINS.any { normalized == it || normalized.endsWith(".$it") }) {
      severity = when {
        MEDIA_DOMAINS.any { normalized == it || normalized.endsWith(".$it") } -> BlockSeverity.MEDIA
        LEVE_DOMAINS.any { normalized == it || normalized.endsWith(".$it") } -> BlockSeverity.LEVE
        else -> BlockSeverity.GRAVE
      }
      reason = "domain"
    }
    // Palavra-chave: vale a maior gravidade entre as que casaram.
    val cleanKeywords = keywords.map(::normalizeKeyword).filter { it.isNotEmpty() }
    for (kw in cleanKeywords) {
      if (!isKeywordBlocked(normalized, setOf(kw))) continue
      val kwSeverity = when (kw) {
        in GRAVE_KEYWORDS -> BlockSeverity.GRAVE
        in MEDIA_KEYWORDS -> BlockSeverity.MEDIA
        in LEVE_KEYWORDS -> BlockSeverity.LEVE
        else -> BlockSeverity.MEDIA // palavra do usuário sem classificação: média
      }
      if (severity == null || kwSeverity.minutes > severity.minutes) {
        severity = kwSeverity
        reason = "keyword"
      }
    }
    return (severity ?: BlockSeverity.LEVE) to reason
  }

  fun isBlocked(host: String): Boolean = isBlocked(host, DEFAULT_BLOCKED_KEYWORDS)

  fun isBlocked(host: String, keywords: Set<String>): Boolean {
    val normalized = normalize(host)
    if (normalized.isEmpty()) return false
    // Endpoints DoH/DoT são sempre bloqueados, mesmo se forem subdomínios
    // de um domínio amplo da lista essencial (ex.: dns.google.com).
    if (DOH_HOSTS.any { normalized == it || normalized.endsWith(".$it") }) return true
    if (isEssential(normalized)) return false
    return ADULT_DOMAINS.any { domain -> normalized == domain || normalized.endsWith(".$domain") } ||
      isKeywordBlocked(normalized, keywords)
  }
}
