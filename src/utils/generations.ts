import { FRENCH_SETS } from './frenchSets'
import { FRENCH_NAMES, searchKey } from './frenchNames'

/** Nom anglais normalisé du Pokémon, rangé par génération. */
export const GENERATION_OPTIONS = [
  { id: 1, label: 'Génération 1 — Kanto' },
  { id: 2, label: 'Génération 2 — Johto' },
  { id: 3, label: 'Génération 3 — Hoenn' },
  { id: 4, label: 'Génération 4 — Sinnoh' },
  { id: 5, label: 'Génération 5 — Unys' },
  { id: 6, label: 'Génération 6 — Kalos' },
  { id: 7, label: 'Génération 7 — Alola' },
  { id: 8, label: 'Génération 8 — Galar' },
  { id: 9, label: 'Génération 9 — Paldea' },
] as const

const NAMES_BY_GEN: Record<number, readonly string[]> = {
  1: ["aerodactyl","bellsprout","butterfree","charmander","charmeleon","electabuzz","farfetch d","hitmonchan","jigglypuff","kangaskhan","tentacruel","victreebel","weepinbell","wigglytuff","blastoise","bulbasaur","charizard","dragonair","dragonite","electrode","exeggcute","exeggutor","farfetchd","growlithe","hitmonlee","lickitung","magnemite","nidoqueen","nidoran f","nidoran m","ninetales","pidgeotto","poliwhirl","poliwrath","sandshrew","sandslash","tentacool","vileplume","wartortle","alakazam","arcanine","articuno","beedrill","caterpie","clefable","clefairy","cloyster","graveler","gyarados","kabutops","magikarp","magneton","nidoking","nidorina","nidorino","parasect","primeape","rapidash","raticate","shellder","slowpoke","squirtle","vaporeon","venomoth","venusaur","chansey","dewgong","diglett","dratini","drowzee","dugtrio","flareon","geodude","goldeen","golduck","haunter","ivysaur","jolteon","kadabra","kingler","koffing","machamp","machoke","marowak","metapod","moltres","mr mime","nidoran","omanyte","omastar","persian","pidgeot","pikachu","poliwag","porygon","psyduck","rattata","rhyhorn","scyther","seaking","slowbro","snorlax","spearow","starmie","tangela","venonat","voltorb","weezing","cubone","dodrio","fearow","gastly","gengar","golbat","grimer","horsea","kabuto","kakuna","krabby","lapras","machop","magmar","mankey","meowth","mewtwo","oddish","pidgey","pinsir","ponyta","raichu","rhydon","seadra","staryu","tauros","vulpix","weedle","zapdos","arbok","ditto","doduo","eevee","ekans","gloom","golem","hypno","paras","zubat","abra","jynx","onix","seel","mew","muk"],
  2: ["feraligatr","forretress","misdreavus","typhlosion","azumarill","bellossom","chikorita","cyndaquil","dunsparce","girafarig","heracross","hitmontop","igglybuff","octillery","piloswine","sudowoodo","teddiursa","tyranitar","wobbuffet","ampharos","chinchou","croconaw","delibird","granbull","hoothoot","houndoom","houndour","jumpluff","larvitar","magcargo","meganium","politoed","porygon2","quagsire","qwilfish","remoraid","skarmory","skiploom","slowking","smeargle","smoochum","snubbull","spinarak","stantler","sunflora","totodile","ursaring","ariados","bayleef","blissey","corsola","donphan","flaaffy","kingdra","lanturn","mantine","miltank","murkrow","noctowl","pupitar","quilava","sentret","shuckle","sneasel","steelix","suicune","sunkern","togetic","tyrogue","umbreon","celebi","cleffa","crobat","elekid","espeon","furret","gligar","hoppip","ledian","ledyba","mareep","marill","phanpy","pineco","raikou","scizor","slugma","swinub","togepi","wooper","aipom","entei","ho oh","lugia","magby","pichu","unown","yanma","natu","xatu"],
  3: ["masquerain","beautifly","combusken","crawdaunt","electrike","gardevoir","manectric","marshtomp","metagross","mightyena","poochyena","registeel","relicanth","salamence","shroomish","zigzagoon","barboach","blaziken","cacturne","camerupt","carvanha","castform","chimecho","clamperl","corphish","delcatty","dusclops","gorebyss","hariyama","illumise","ludicolo","lunatone","makuhita","medicham","meditite","nosepass","pelipper","rayquaza","regirock","sceptile","sharpedo","shedinja","swampert","trapinch","vigoroth","whiscash","zangoose","altaria","anorith","armaldo","azurill","banette","breloom","cascoon","claydol","cradily","duskull","exploud","groudon","grovyle","grumpig","huntail","jirachi","kecleon","linoone","loudred","luvdisc","milotic","nincada","ninjask","nuzleaf","roselia","sableye","seviper","shelgon","shiftry","shuppet","silcoon","slaking","slakoth","snorunt","solrock","surskit","swellow","taillow","torchic","torkoal","treecko","tropius","vibrava","volbeat","wailmer","wailord","walrein","whismur","wingull","wurmple","aggron","baltoy","beldum","cacnea","deoxys","dustox","feebas","flygon","glalie","gulpin","kirlia","kyogre","lairon","latias","latios","lileep","lombre","mawile","metang","mudkip","plusle","regice","sealeo","seedot","skitty","spheal","spinda","spoink","swablu","swalot","wynaut","absol","bagon","lotad","minun","numel","ralts","aron"],
  4: ["electivire","hippopotas","kricketune","lickilicky","abomasnow","bastiodon","carnivine","chingling","cresselia","gastrodon","hippowdon","honchkrow","infernape","kricketot","magmortar","magnezone","mamoswine","mismagius","pachirisu","porygon z","probopass","rampardos","regigigas","rhyperior","spiritomb","staraptor","tangrowth","toxicroak","vespiquen","bronzong","chimchar","cranidos","croagunk","drifblim","drifloon","dusknoir","empoleon","floatzel","froslass","garchomp","giratina","lumineon","monferno","munchlax","prinplup","roserade","shieldon","skuntank","staravia","togekiss","torterra","wormadam","ambipom","bibarel","bronzor","buneary","cherrim","cherubi","darkrai","drapion","finneon","gallade","glaceon","glameow","gliscor","happiny","heatran","leafeon","lopunny","lucario","manaphy","mantyke","mesprit","mime jr","purugly","shaymin","shellos","skorupi","turtwig","weavile","yanmega","arceus","bidoof","bonsly","buizel","chatot","combee","dialga","gabite","grotle","luxray","mothim","palkia","phione","piplup","snover","starly","stunky","azelf","budew","burmy","gible","luxio","riolu","rotom","shinx","uxie"],
  5: ["bouffalant","carracosta","chandelure","cofagrigus","conkeldurr","darmanitan","eelektross","escavalier","ferrothorn","galvantula","gothitelle","karrablast","krookodile","roggenrola","seismitoad","whimsicott","whirlipede","alomomola","amoonguss","cryogonal","druddigon","eelektrik","excadrill","ferroseed","gothorita","hydreigon","jellicent","klinklang","lilligant","mandibuzz","palpitoad","reuniclus","scolipede","serperior","stoutland","terrakion","thundurus","tranquill","vanillish","vanillite","vanilluxe","volcarona","zebstrika","accelgor","archeops","basculin","beheeyem","braviary","cinccino","cobalion","cottonee","darumaka","deerling","ducklett","frillish","garbodor","genesect","gigalith","krokorok","landorus","larvesta","leavanny","lillipup","maractus","meloetta","mienshao","minccino","musharna","oshawott","pawniard","purrloin","reshiram","samurott","sawsbuck","sewaddle","sigilyph","simipour","simisage","simisear","stunfisk","swadloon","tirtouga","tornadus","trubbish","unfezant","venipede","virizion","zweilous","beartic","bisharp","blitzle","boldore","crustle","cubchoo","drilbur","duosion","dwebble","foongus","fraxure","gothita","gurdurr","haxorus","heatmor","herdier","lampent","liepard","litwick","mienfoo","panpour","pansage","pansear","petilil","pignite","rufflet","sandile","scrafty","scraggy","servine","shelmet","solosis","swoobat","timburr","tympole","victini","vullaby","watchog","zoroark","archen","audino","dewott","durant","elgyem","emboar","emolga","golett","golurk","joltik","keldeo","kyurem","patrat","pidove","swanna","tynamo","woobat","yamask","zekrom","deino","klang","klink","munna","snivy","tepig","throh","zorua","axew","sawk"],
  6: ["fletchinder","aromatisse","barbaracle","chesnaught","fletchling","helioptile","scatterbug","talonflame","aegislash","clauncher","clawitzer","diggersby","frogadier","gourgeist","heliolisk","pumpkaboo","quilladin","trevenant","tyrantrum","volcanion","bergmite","bunnelby","doublade","dragalge","fennekin","greninja","hawlucha","meowstic","phantump","slurpuff","spritzee","vivillon","aurorus","avalugg","binacle","braixen","carbink","chespin","dedenne","delphox","diancie","flabebe","floette","florges","froakie","furfrou","honedge","malamar","noivern","pancham","pangoro","sliggoo","swirlix","sylveon","xerneas","yveltal","zygarde","amaura","espurr","gogoat","goodra","klefki","litleo","noibat","pyroar","skiddo","skrelp","spewpa","tyrunt","goomy","hoopa","inkay"],
  7: ["crabominable","blacephalon","celesteela","crabrawler","incineroar","togedemaru","turtonator","wishiwashi","araquanid","bounsweet","charjabug","decidueye","golisopod","marshadow","naganadel","palossand","passimian","pheromosa","primarina","pyukumuku","sandygast","shiinotic","stakataka","tapu bulu","tapu fini","tapu koko","tapu lele","toucannon","type null","xurkitree","buzzwole","cutiefly","dewpider","dhelmise","fomantis","gumshoos","guzzlord","hakamo o","jangmo o","lurantis","lycanroc","magearna","mareanie","melmetal","morelull","mudsdale","necrozma","nihilego","oranguru","oricorio","ribombee","rockruff","salandit","salazzle","silvally","solgaleo","torracat","trumbeak","tsareena","vikavolt","brionne","bruxish","cosmoem","dartrix","grubbin","kartana","kommo o","mimikyu","mudbray","pikipek","poipole","popplio","steenee","stufful","toxapex","yungoos","zeraora","bewear","comfey","cosmog","drampa","komala","litten","lunala","meltan","minior","rowlet","wimpod"],
  8: ["barraskewda","basculegion","centiskorch","corviknight","corvisquire","polteageist","stonjourner","copperajah","gossifleur","grimmsnarl","perrserker","pincurchin","sandaconda","sirfetch d","sizzlipede","toxtricity","arctovish","arctozolt","cinderace","clobbopus","coalossal","cramorant","dracovish","dracozolt","dragapult","duraludon","eternatus","glastrier","grapploct","hatterene","obstagoon","regidrago","regieleki","rillaboom","runerigus","scorbunny","silicobra","sirfetchd","spectrier","zamazenta","alcremie","appletun","arrokuda","drakloak","drizzile","eldegoss","enamorus","frosmoth","greedent","impidimp","indeedee","inteleon","orbeetle","overqwil","rolycoly","rookidee","sinistea","sneasler","thwackey","ursaluna","blipbug","boltund","calyrex","chewtle","cursola","dottler","drednaw","dubwool","falinks","flapple","grookey","hatenna","hattrem","kleavor","milcery","morgrem","morpeko","mr rime","skwovet","thievul","urshifu","wyrdeer","applin","carkol","cufant","dreepy","eiscue","nickit","raboot","sobble","wooloo","yamper","zacian","zarude","kubfu","toxel","snom"],
  9: ["brambleghast","brute bonnet","flutter mane","gouging fire","iron boulder","iron jugulis","iron valiant","poltchageist","roaring moon","sandy shocks","slither wing","squawkabilly","walking wake","dudunsparce","fezandipiti","iron bundle","iron leaves","iron thorns","iron treads","kilowattrel","meowscarada","raging bolt","scream tail","annihilape","archaludon","baxcalibur","bombirdier","gimmighoul","great tusk","houndstone","iron crown","iron hands","mabosstiff","oinkologne","scovillain","skeledirge","sprigatito","tarountula","toedscruel","armarouge","bellibolt","ceruledge","charcadet","chien pao","farigiraf","floragato","garganacl","gholdengo","hydrapple","iron moth","kingambit","munkidori","naclstack","pecharunt","quaquaval","revavroom","sinistcha","tandemaus","tatsugiri","terapagos","tinkatink","tinkatuff","toedscool","arboliva","arctibax","bramblin","capsakid","cetoddle","clodsire","crocalor","cyclizar","dachsbun","espathra","frigibax","glimmora","grafaiai","greavard","koraidon","maschiff","maushold","miraidon","orthworm","quaxwell","shroodle","tinkaton","wo chien","cetitan","dipplin","dondozo","fidough","finizen","flamigo","flittle","fuecoco","glimmet","lechonk","ogerpon","okidogi","palafin","spidops","tadbulb","ting lu","wattrel","wiglett","wugtrio","chi yu","dolliv","nymble","pawmot","quaxly","rabsca","rellor","smoliv","varoom","veluza","klawf","lokix","nacli","pawmi","pawmo"],
}

/** Tous les noms anglais d'espèces (minuscules), toutes générations. */
export const ALL_ENGLISH_SPECIES: readonly string[] = Object.values(NAMES_BY_GEN).flat()

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const SPECIES = Object.entries(NAMES_BY_GEN)
  .flatMap(([generation, names]) => names.map((phrase) => ({ phrase, generation: Number(generation) })))
  .sort((a, b) => b.phrase.length - a.phrase.length || a.phrase.localeCompare(b.phrase))

const GEN_BY_PHRASE = new Map(SPECIES.map((item) => [item.phrase, item.generation]))

const SPECIES_REGEX = new RegExp(
  `(?:^| )(?:${SPECIES.map((item) => escapeRegExp(item.phrase)).join('|')})(?= |$)`,
  'g',
)

export function normalizeCardName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function cardHasGeneration(name: string, generation: number): boolean {
  const text = normalizeCardName(name)
  SPECIES_REGEX.lastIndex = 0
  for (const match of text.matchAll(SPECIES_REGEX)) {
    if (GEN_BY_PHRASE.get(match[0].trim()) === generation) return true
  }
  return false
}

function titlePhrase(value: string): string {
  return value.replace(/(^| )([a-z0-9])/g, (_match, space: string, letter: string) => space + letter.toUpperCase())
}

const FRENCH_LABEL = new Map<string, string>()
for (const [french, english] of Object.entries(FRENCH_NAMES)) {
  const key = normalizeCardName(english)
  const label = titlePhrase(french)
  const current = FRENCH_LABEL.get(key)
  if (!current || label.length < current.length) FRENCH_LABEL.set(key, label)
}

export function speciesLabel(phrase: string): string {
  return FRENCH_LABEL.get(phrase) ?? titlePhrase(phrase)
}

const TRAINER_EXACT_FR: Record<string, string> = {
  'fire energy': 'Énergie Feu',
  'water energy': 'Énergie Eau',
  'grass energy': 'Énergie Plante',
  'lightning energy': 'Énergie Électrique',
  'psychic energy': 'Énergie Psy',
  'fighting energy': 'Énergie Combat',
  'darkness energy': 'Énergie Obscurité',
  'metal energy': 'Énergie Métal',
  'fairy energy': 'Énergie Fée',
  'double colorless energy': 'Double Énergie Incolore',
  'professor oak': 'Professeur Chen',
  "professor's research": 'Recherches Professorales',
  "boss's orders": 'Ordres du Boss',
  'ultra ball': 'Hyper Ball',
  'great ball': 'Super Ball',
  'poke ball': 'Poké Ball',
  'rare candy': 'Super Bonbon',
  'energy retrieval': 'Récupération d’Énergie',
  'energy search': 'Recherche d’Énergie',
  'energy removal': 'Suppression d’Énergie',
  'super energy removal': 'Double Suppression d’Énergie',
  'computer search': 'Recherche Informatique',
  'item finder': 'Cherche VS',
  'bill': 'Léo',
  'switch': 'Échange',
  'gust of wind': 'Rafale de Vent',
  'pluspower': 'PlusPower',
  'defender': 'Défenseur',
  'full heal': 'Guérison Totale',
  'revive': 'Rappel',
  'super potion': 'Super Potion',
  'pokedex': 'Pokédex',
}

const PREFIX_TO_SUFFIX_FR: [RegExp, string][] = [
  [/^Team Rocket[’']s\s+/i, ' de la Team Rocket'],
  [/^Rocket[’']s\s+/i, ' de Rocket'],
  [/^Misty[’']s\s+/i, ' d’Ondine'],
  [/^Brock[’']s\s+/i, ' de Pierre'],
  [/^Erika[’']s\s+/i, ' d’Erika'],
  [/^Giovanni[’']s\s+/i, ' de Giovanni'],
  [/^Sabrina[’']s\s+/i, ' de Morgane'],
  [/^Blaine[’']s\s+/i, ' d’Auguste'],
  [/^Lt\.?\s*Surge[’']s\s+/i, ' du Major Bob'],
  [/^Koga[’']s\s+/i, ' de Koga'],
  [/^Cynthia[’']s\s+/i, ' de Cynthia'],
  [/^Lillie[’']s\s+/i, ' de Lilie'],
  [/^Iono[’']s\s+/i, ' de Mashynn'],
  [/^Marnie[’']s\s+/i, ' de Rosemary'],
  [/^Hop[’']s\s+/i, ' de Nabil'],
  [/^N[’']s\s+/i, ' de N'],
  [/^Alolan\s+/i, ' d’Alola'],
  [/^Galarian\s+/i, ' de Galar'],
  [/^Hisuian\s+/i, ' de Hisui'],
  [/^Paldean\s+/i, ' de Paldea'],
  [/^Dark\s+/i, ' Obscur'],
  [/^Light\s+/i, ' Lumineux'],
  [/^Shining\s+/i, ' Brillant'],
  [/^Radiant\s+/i, ' Radieux'],
]

const FRENCH_NAME_CACHE = new Map<string, string>()

/** Nom de carte du catalogue (souvent anglais) → affichage français (mis en cache). */
export function frenchCardName(name: string): string {
  const cached = FRENCH_NAME_CACHE.get(name)
  if (cached !== undefined) return cached
  const out = computeFrenchCardName(name)
  if (FRENCH_NAME_CACHE.size > 80_000) FRENCH_NAME_CACHE.clear()
  FRENCH_NAME_CACHE.set(name, out)
  return out
}

function computeFrenchCardName(name: string): string {
  const trimmed = name.trim()
  const exactTrainer = TRAINER_EXACT_FR[trimmed.toLowerCase()]
  if (exactTrainer) return exactTrainer

  let out = trimmed
  let movedSuffix = ''
  for (const [re, suffix] of PREFIX_TO_SUFFIX_FR) {
    if (re.test(out)) {
      out = out.replace(re, '')
      movedSuffix = suffix
      break
    }
  }

  // Remplace tous les noms de Pokémon trouvés (y compris les cartes Escouade « A & B »).
  const norm = normalizeCardName(out)
  SPECIES_REGEX.lastIndex = 0
  const found: string[] = []
  for (const match of norm.matchAll(SPECIES_REGEX)) {
    const phrase = match[0].trim()
    if (phrase && !found.includes(phrase)) found.push(phrase)
  }

  if (found.length > 0) {
    for (const species of found) {
      const french = speciesLabel(species)
      const flexible = species
        .split(' ')
        .map((part) => escapeRegExp(part))
        .join('[.\\s’\'-]+')
      const regex = new RegExp(`\\b${flexible}\\b`, 'i')
      if (regex.test(out)) out = out.replace(regex, french)
    }
  } else if (!movedSuffix) {
    return trimmed
  }

  if (movedSuffix) {
    // Insère le suffixe français avant -EX / -GX / V / VMAX / VSTAR / ex / δ s’il y en a un.
    const tagMatch = out.match(/(\s*-?(?:ex|gx|vmax|vstar|v-union|v|δ|★|lv\.?\s*x)\b.*)$/i)
    if (tagMatch && tagMatch.index != null) {
      out = `${out.slice(0, tagMatch.index)}${movedSuffix}${tagMatch[1]}`
    } else {
      out = `${out}${movedSuffix}`
    }
  }

  return out
}

const SPECIES_TEST = new Map<string, RegExp>()

export function cardHasSpecies(name: string, phrase: string): boolean {
  let regex = SPECIES_TEST.get(phrase)
  if (!regex) {
    regex = new RegExp(`(?:^| )${escapeRegExp(phrase)}(?= |$)`)
    SPECIES_TEST.set(phrase, regex)
  }
  return regex.test(normalizeCardName(name))
}

const MAIN_SPECIES_CACHE = new Map<string, string | null>()

export function mainSpecies(name: string): string | null {
  const cached = MAIN_SPECIES_CACHE.get(name)
  if (cached !== undefined) return cached
  const text = normalizeCardName(name)
  SPECIES_REGEX.lastIndex = 0
  let best: string | null = null
  for (const match of text.matchAll(SPECIES_REGEX)) {
    const phrase = match[0].trim()
    if (!best || phrase.length > best.length) best = phrase
  }
  const found = best ? canonicalSpecies(best) : null
  if (MAIN_SPECIES_CACHE.size > 80_000) MAIN_SPECIES_CACHE.clear()
  MAIN_SPECIES_CACHE.set(name, found)
  return found
}

export interface PokemonOption {
  phrase: string
  label: string
}

let allPokemon: PokemonOption[] | null = null

function allPokemonOptions(): PokemonOption[] {
  if (allPokemon) return allPokemon
  const best = new Map<string, PokemonOption>()
  for (const names of Object.values(NAMES_BY_GEN)) {
    for (const phrase of names) {
      const key = phrase.replace(/ /g, '')
      const label = speciesLabel(phrase)
      const current = best.get(key)
      if (!current) {
        best.set(key, { phrase, label })
        continue
      }
      const currentFrench = current.label.toLowerCase() !== titlePhrase(current.phrase).toLowerCase()
      const nextFrench = label.toLowerCase() !== titlePhrase(phrase).toLowerCase()
      if ((nextFrench && !currentFrench) || (phrase.includes(' ') && !current.phrase.includes(' '))) {
        best.set(key, { phrase, label: nextFrench ? label : current.label })
      }
    }
  }
  allPokemon = [...best.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  return allPokemon
}

const CANONICAL = new Map<string, string>()

function canonicalSpecies(phrase: string): string {
  if (CANONICAL.size === 0) {
    for (const option of allPokemonOptions()) CANONICAL.set(option.phrase.replace(/ /g, ''), option.phrase)
  }
  return CANONICAL.get(phrase.replace(/ /g, '')) ?? phrase
}

export function pokemonOptions(generation: number | null): PokemonOption[] {
  const all = allPokemonOptions()
  if (generation == null) return all
  const allowed = new Set((NAMES_BY_GEN[generation] ?? []).map((name) => name.replace(/ /g, '')))
  return all.filter((option) => allowed.has(option.phrase.replace(/ /g, '')))
}

/** Nom de carte français → anglais. La table FR → EN est préparée une seule fois. */

const FRENCH_TO_ENGLISH_ENTRIES: Array<readonly [string, string]> = Object.entries(FRENCH_NAMES)
  .map(([fr, en]) => [normalizeCardName(fr), normalizeCardName(en)] as const)
  .filter(([fr]) => fr.length > 0)
  .sort((a, b) => b[0].length - a[0].length)

const ENGLISH_NAME_CACHE = new Map<string, string>()

export function englishCardName(name: string): string {
  const cached = ENGLISH_NAME_CACHE.get(name)
  if (cached !== undefined) return cached
  let out = ` ${normalizeCardName(name)} `
  for (const [fr, en] of FRENCH_TO_ENGLISH_ENTRIES) {
    if (out.includes(` ${fr} `)) out = out.split(` ${fr} `).join(` ${en} `)
  }
  const result = out.trim()
  if (ENGLISH_NAME_CACHE.size > 80_000) ENGLISH_NAME_CACHE.clear()
  ENGLISH_NAME_CACHE.set(name, result)
  return result
}

/** Lien vers Better Pop (populations détaillées), recherche pré-remplie. */
export function betterPopUrl(englishName: string): string {
  const q = normalizeCardName(englishName)
    .replace(/\bex\b/g, 'ex')
    .split(' ')
    .filter(Boolean)
    .join('+')
  return `https://better-pop.com/app/?q=${encodeURIComponent(q).replace(/%2B/g, '+')}&lang=all&sort=g10&dir=desc&view=table`
}

/** Ventes terminées et réussies sur eBay pour une recherche donnée. */
export function ebaySoldUrl(query: string, site: 'fr' | 'com' = 'fr'): string {
  // Symboles (◇, ★, δ…) retirés : eBay les ignore ou ne trouve plus rien.
  const clean = query.replace(/[^\p{L}\p{N}\s'&-]/gu, ' ').trim().replace(/\s+/g, ' ')
  const q = encodeURIComponent(clean).replace(/%20/g, '+')
  return `https://www.ebay.${site}/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1&_sop=13`
}

/** Distance d'édition (avec inversion de deux lettres) bornée : arrête dès que > max. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const prev2 = new Array<number>(b.length + 1).fill(0)
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i += 1) {
    const cur = new Array<number>(b.length + 1)
    cur[0] = i
    let rowMin = cur[0]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2]! + 1)
      }
      cur[j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > max) return max + 1
    for (let j = 0; j <= b.length; j += 1) prev2[j] = prev[j]!
    prev = cur
  }
  return prev[b.length]!
}

let VOCAB: Set<string> | null = null
/** Noms reçus du catalogue, découpés seulement quand une correction est nécessaire. */
const PENDING: string[][] = []

/** Ajoute des noms (séries, dresseurs, cartes) aux mots que la correction sait retrouver. */
export function addSearchVocabulary(names: string[]): void {
  if (names.length) PENDING.push(names)
}

function addWords(words: Set<string>, text: string) {
  for (const word of searchKey(text).split(' ')) {
    if (word.length >= 4 && !/\d/.test(word)) words.add(word)
  }
}

/** Les noms de Pokémon d'abord (préférés à égalité), puis séries, dresseurs et cartes. */
function vocabulary(): Set<string> {
  if (!VOCAB) {
    const words = new Set<string>()
    for (const [fr, en] of Object.entries(FRENCH_NAMES)) {
      addWords(words, fr)
      addWords(words, en)
    }
    // Noms identiques en français et en anglais (Pikachu, Mewtwo…).
    for (const item of SPECIES) addWords(words, item.phrase)
    for (const name of Object.values(TRAINER_EXACT_FR)) addWords(words, name)
    for (const set of Object.values(FRENCH_SETS)) addWords(words, set.name)
    VOCAB = words
  }
  for (const names of PENDING.splice(0)) for (const name of names) addWords(VOCAB, name)
  return VOCAB
}

/**
 * Recherche avec une faute de frappe : « draucafeu » → « dracaufeu ».
 * Renvoie la requête corrigée, ou null si rien à corriger.
 */
export function correctSearchQuery(query: string): string | null {
  const tokens = searchKey(query).split(' ').filter(Boolean)
  if (tokens.length === 0) return null
  const vocab = vocabulary()
  let changed = false
  const out = tokens.map((token) => {
    if (token.length < 4 || /\d/.test(token)) return token
    if (vocab.has(token)) return token
    const max = token.length >= 7 ? 2 : 1
    let best: string | null = null
    let bestScore = Infinity
    for (const word of vocab) {
      // Début d'un nom connu (« dracau ») : rien à corriger.
      if (word.startsWith(token)) return token
      // Un nom entier l'emporte, à distance égale, sur le début d'un nom plus long.
      const partial = word.length > token.length + max
      const target = partial ? word.slice(0, token.length) : word
      const d = editDistance(token, target, max)
      if (d > max) continue
      const score = d * 2 + (partial ? 1 : 0)
      if (score < bestScore) {
        best = word
        bestScore = score
      }
    }
    if (best) {
      changed = true
      return best
    }
    return token
  })
  return changed ? out.join(' ') : null
}
