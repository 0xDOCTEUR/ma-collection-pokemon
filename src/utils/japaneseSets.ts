import { normalizeCardNum } from './frenchSets'

/**
 * Séries japonaises du catalogue CardPrice (`jp-…`) → identifiant de série TCGdex JA.
 * Sert uniquement à retrouver l’identifiant de carte TCGdex, puis la moyenne Cardmarket.
 */
export const JAPANESE_SETS: Record<string, string> = {
  'jp-23721': 'PMCG1',
  'jp-23722': 'PMCG2',
  'jp-23723': 'PMCG3',
  'jp-23724': 'PMCG4',
  'jp-23726': 'PMCG6',
  'jp-24180': 'VS1',
  'jp-24141': 'web1',
  'jp-23730': 'E1',
  'jp-23731': 'E2',
  'jp-23732': 'E3',
  'jp-23733': 'E4',
  'jp-23734': 'E5',
  'jp-24129': 'ADV1',
  'jp-24139': 'ADV2',
  'jp-24128': 'ADV3',
  'jp-24124': 'ADV4',
  'jp-24119': 'ADV5',
  'jp-24117': 'PCG1',
  'jp-24114': 'PCG2',
  'jp-24135': 'PCG3',
  'jp-24103': 'PCG4',
  'jp-24101': 'PCG5',
  'jp-24085': 'PCG6',
  'jp-24084': 'PCG7',
  'jp-24099': 'PCG8',
  'jp-24053': 'PCG10',
  'jp-24025': 'L1a',
  'jp-24026': 'L1b',
  'jp-24021': 'L2',
  'jp-24022': 'LL',
  'jp-24024': 'L3',
  'jp-23893': 'BW1a',
  'jp-23895': 'BW2',
  'jp-23896': 'BW3a',
  'jp-23897': 'BW3b',
  'jp-23898': 'BW4',
  'jp-23910': 'DS',
  'jp-23899': 'BW5a',
  'jp-23900': 'BW5b',
  'jp-23901': 'BW6a',
  'jp-23902': 'BW6b',
  'jp-23903': 'BW7',
  'jp-23904': 'BW8a',
  'jp-23905': 'BW8b',
  'jp-23911': 'SC',
  'jp-23906': 'BW9',
  'jp-23912': 'EBB',
  'jp-23914': 'XY1a',
  'jp-23918': 'XY2',
  'jp-23919': 'XY3',
  'jp-23920': 'XY4',
  'jp-23921': 'XY5a',
  'jp-23922': 'XY5b',
  'jp-23964': 'CP1',
  'jp-23923': 'XY6',
  'jp-23924': 'XY7',
  'jp-23981': 'CP2',
  'jp-23925': 'XY8a',
  'jp-23926': 'XY8b',
  'jp-23970': 'CP3',
  'jp-23913': 'XY10',
  'jp-23972': 'CP4',
  'jp-23916': 'XY11a',
  'jp-23917': 'XY11b',
  'jp-23982': 'CP6',
  'jp-23675': 'SM1S',
  'jp-23676': 'SM1M',
  'jp-23880': 'SM1+',
  'jp-23677': 'SM2K',
  'jp-23678': 'SM2L',
  'jp-23693': 'sm2+',
  'jp-23679': 'SM3H',
  'jp-23680': 'SM3N',
  'jp-23694': 'SM3p',
  'jp-23682': 'SM4A',
  'jp-23681': 'SM4S',
  'jp-23707': 'SM4+',
  'jp-23683': 'SM5S',
  'jp-23684': 'SM5M',
  'jp-23695': 'SM5+',
  'jp-23685': 'SM6',
  'jp-23696': 'SM6a',
  'jp-23697': 'SM6b',
  'jp-23686': 'SM7',
  'jp-23698': 'SM7a',
  'jp-23699': 'SM7b',
  'jp-23687': 'SM8',
  'jp-23700': 'SM8a',
  'jp-23708': 'SM8b',
  'jp-23688': 'SM9',
  'jp-23701': 'SM9a',
  'jp-23702': 'SM9b',
  'jp-23689': 'SM10',
  'jp-23703': 'SM10a',
  'jp-23704': 'SM10b',
  'jp-23869': 'SMP2',
  'jp-23690': 'SM11',
  'jp-23705': 'SM11a',
  'jp-23706': 'SM11b',
  'jp-23691': 'SM12',
  'jp-23709': 'SM12a',
  'jp-23616': 'S1W',
  'jp-23617': 'S1H',
  'jp-23633': 'S1a',
  'jp-23634': 'S2a',
  'jp-23619': 'S3',
  'jp-23635': 'S3a',
  'jp-23620': 'S4',
  'jp-23643': 'S4a',
  'jp-23621': 'S5I',
  'jp-23622': 'S5R',
  'jp-23636': 'S5a',
  'jp-23623': 'S6H',
  'jp-23624': 'S6K',
  'jp-23637': 'S6a',
  'jp-23625': 'S7D',
  'jp-23626': 'S7R',
  'jp-23627': 'S8',
  'jp-23638': 'S8a',
  'jp-23644': 'S8b',
  'jp-23628': 'S9',
  'jp-23639': 'S9a',
  'jp-23629': 'S10D',
  'jp-23630': 'S10P',
  'jp-23640': 'S10a',
  'jp-23641': 'S10b',
  'jp-23631': 'S11',
  'jp-23632': 'S12',
  'jp-23645': 'S12a',
  'jp-23605': 'SV1S',
  'jp-23606': 'SV1V',
  'jp-23598': 'SV1a',
  'jp-23607': 'SV2P',
  'jp-23608': 'SV2D',
  'jp-23599': 'SV2a',
  'jp-23609': 'SV3',
  'jp-23600': 'SV3a',
  'jp-23610': 'SV4K',
  'jp-23611': 'SV4M',
  'jp-23601': 'SV4a',
  'jp-23612': 'SV5K',
  'jp-23613': 'SV5M',
  'jp-23602': 'SV5a',
  'jp-23614': 'SV6',
  'jp-23603': 'SV6a',
  'jp-23615': 'SV7',
  'jp-23604': 'SV7a',
  'jp-23777': 'SV8',
  'jp-23909': 'SV8a',
  'jp-24173': 'SV9',
  'jp-24260': 'SV9a',
  'jp-24310': 'SV10',
  'jp-24349': 'SV11B',
  'jp-24350': 'SV11W',
  'jp-23779': 'SV-P',
  'jp-24399': 'M1L',
  'jp-24400': 'M1S',
  'jp-24499': 'M2a',
  'jp-24600': 'M3',
  'jp-24423': 'M-P',
  'jp-24721': 'M6a',
  'jp-24856': 'MF',
}

export interface TcgdexJapaneseCardInfo {
  id: string
  localId: string
}

const tcgdexJaSetCache = new Map<string, Promise<Map<string, TcgdexJapaneseCardInfo> | null>>()

export function japaneseTcgdexSetId(huntSetId: string): string | null {
  return JAPANESE_SETS[huntSetId] ?? null
}

/**
 * Charge les identifiants TCGdex japonais d’une série (mis en cache).
 * Les noms et images du catalogue restent inchangés : on ne prend que l’id.
 */
export function fetchTcgdexJapaneseSet(
  huntSetId: string,
): Promise<Map<string, TcgdexJapaneseCardInfo> | null> {
  const tcgdexSetId = JAPANESE_SETS[huntSetId]
  if (!tcgdexSetId) return Promise.resolve(null)
  const cached = tcgdexJaSetCache.get(huntSetId)
  if (cached) return cached

  const req = fetch(`https://api.tcgdex.net/v2/ja/sets/${encodeURIComponent(tcgdexSetId)}`)
    .then((res) => (res.ok ? res.json() : null))
    .then((json: { cards?: { id: string; localId: string }[] } | null) => {
      if (!json?.cards?.length) return null
      const map = new Map<string, TcgdexJapaneseCardInfo>()
      for (const card of json.cards) {
        if (!card?.id || !card.localId) continue
        map.set(normalizeCardNum(card.localId), { id: card.id, localId: card.localId })
      }
      return map.size > 0 ? map : null
    })
    .catch(() => null)

  tcgdexJaSetCache.set(huntSetId, req)
  return req
}
