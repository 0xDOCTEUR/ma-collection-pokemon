import { describe, expect, it } from 'vitest'
import { extractNumberHits, findSpeciesInText } from './cardScan'

describe('numéro mal lu', () => {
  it('ignore un total à 0 ou à un chiffre (« 7/0 »)', () => {
    const hits = extractNumberHits('7/0', new Set(['108']))
    expect(hits.every((h) => h.total == null)).toBe(true)
    expect(hits.every((h) => !h.trusted)).toBe(true)
  })
  it('garde un vrai numéro avec son total', () => {
    const hits = extractNumberHits('101/108', new Set(['108']))
    expect(hits[0]).toMatchObject({ number: '101', total: '108', trusted: true })
  })
})

describe('M-Florizarre EX 100/108 (full art dorée)', () => {
  it('lit le total coupé par un espace (« 100/1 08 »)', () => {
    const hits = extractNumberHits('RE ime\n100/1 08%', new Set(['108']))
    expect(hits[0]).toMatchObject({ number: '100', total: '108', trusted: true })
  })
  it('ne prend pas les PV pour un total (« 3/230 PV »)', () => {
    const hits = extractNumberHits('MFlorizarre EX 3/230 PV', new Set(['108', '230']))
    expect(hits.some((h) => h.total === '230')).toBe(false)
  })
  it('reconnaît un nom à moitié lu (« Fifloriza »)', () => {
    const hits = findSpeciesInText('> Fifloriza E> 23 08M')
    expect(hits.map((h) => h.species)).toContain('venusaur')
  })
})

describe('la bonne carte figure dans la liste', () => {
  it('propose M-Florizarre EX malgré un numéro fantôme', async () => {
    const { scoreMatches } = await import('./cardScan')
    const target = (id: string, name: string, number: string, printedTotal: number) => ({
      id, name, number, printedTotal, setId: id, setLabel: id, language: 'en',
      imageSmall: '', rarity: 'Rare Ultra',
    })
    const targets = [
      target('xy12', 'M Venusaur-EX', '100', 108),
      target('ex11', 'Dragonite δ', '3', 113),
    ]
    const ocr = '; Ney pitincon de Horizacres EX Pacer\n> Fifloriza E> 23 08M\nRE ime\n100/1 08%'
    const { matches } = scoreMatches(
      targets,
      extractNumberHits(ocr, new Set(['108', '113'])),
      findSpeciesInText(ocr),
      ocr,
    )
    expect(matches[0]?.target.name).toBe('M Venusaur-EX')
  })
})

describe('pas de faux nom sur le texte courant', () => {
  it.each([
    "Lorsqu'un de vos Pokémon devient un Pokémon Méga-Évolution, votre tour se termine.",
    'Faiblesse Résistance Coût de Retraite Illus. 5ban Graphics',
  ])('%s', (text) => {
    expect(findSpeciesInText(text)).toEqual([])
  })
})

describe('Évoli fantôme', () => {
  it('« Méga-Evolitions » ne donne pas Évoli', () => {
    expect(findSpeciesInText('', 'Règle des Méga-Evolitions')).toEqual([])
  })
  it('Évoli reste reconnu', () => {
    expect(findSpeciesInText('Évoli 60 PV').map((h) => h.species)).toContain('eevee')
  })
})

describe('noms identiques en français et en anglais', () => {
  it.each(['Mewtwo 130', 'Pikachu 60 PV', 'Rayquaza VMAX'])('%s', (text) => {
    expect(findSpeciesInText(text).length).toBeGreaterThan(0)
  })
})

describe('Méga-évolution', () => {
  it('fait passer M Charizard-EX devant les Charizard V', async () => {
    const { scoreMatches } = await import('./cardScan')
    const t = (id: string, name: string) => ({
      id, name, number: '1', printedTotal: 100, setId: id, setLabel: id, language: 'en', imageSmall: '', rarity: '',
    })
    const ocr = 'pM Dracaufeu #: ney as'
    const { matches } = scoreMatches([t('a', 'Charizard V'), t('b', 'M Charizard-EX')], [], findSpeciesInText(ocr), ocr)
    const sorted = [...matches].sort((x, y) => y.score - x.score)
    expect(sorted[0].target.name).toBe('M Charizard-EX')
  })
})

describe('cartes japonaises', () => {
  it('propose un Mimiqui japonais lu par numéro et total (341/190)', async () => {
    const { scoreMatches } = await import('./cardScan')
    const jp = {
      id: 'jp', name: 'Mimikyu', number: '341', printedTotal: 190, setId: 'jp-23601',
      setLabel: 'Shiny Treasure ex · JP', language: 'ja', imageSmall: '', rarity: 'Art Rare',
    }
    const ocr = 'SV4a 341/190 AR'
    const { matches } = scoreMatches([jp], extractNumberHits(ocr, new Set(['190'])), [], ocr)
    expect(matches.map((m) => m.target.id)).toContain('jp')
  })
  it('ne fait pas confiance à « 285/12 »', () => {
    const hits = extractNumberHits('285/12', new Set(['12', '122']))
    expect(hits[0]).toMatchObject({ number: '285', total: null, trusted: false })
  })
})

describe('propositions trop faibles', () => {
  const m = (id: string, visualPct: number) =>
    ({ target: { id }, number: '1', score: 100, why: '', visualPct }) as never
  it('retire celles sous 30 %', async () => {
    const { trimWeakMatches } = await import('./cardScan')
    const kept = trimWeakMatches([m('a', 64), m('b', 42), m('c', 28), m('d', 26)])
    expect(kept.map((x: { target: { id: string } }) => x.target.id)).toEqual(['a', 'b'])
  })
  it('garde la liste si aucune n’atteint 30 % (full art)', async () => {
    const { trimWeakMatches } = await import('./cardScan')
    expect(trimWeakMatches([m('a', 27), m('b', 14)])).toHaveLength(2)
  })
})

describe('nom fantôme au milieu du texte', () => {
  it('« que vo li » (texte d’attaque) ne donne pas Évoli', () => {
    expect(findSpeciesInText('', 'chaque fois que vo lit une pièce').map((h) => h.species)).not.toContain('eevee')
  })
  it('« Dracauf eu » reste reconnu', () => {
    expect(findSpeciesInText('Dracauf eu 180 PV').map((h) => h.species)).toContain('charizard')
  })
  it('« MDracaufeu » reste reconnu', () => {
    expect(findSpeciesInText('MDracaufeu EX').map((h) => h.species)).toContain('charizard')
  })
})

describe('illustrateur', () => {
  it('repère « Illus. 5ban Graphics » même collé', async () => {
    const { artistsInText } = await import('./cardScan')
    expect(artistsInText('Illus.5banGraphics ©2016', ['5ban Graphics', 'Mitsuhiro Arita'])).toEqual(['5ban Graphics'])
  })
})

describe('nom + numéro sans total', () => {
  it('« Dracaufeu » + « 101 » donne le 101, pas un autre M-Dracaufeu EX', async () => {
    const { scoreMatches } = await import('./cardScan')
    const t = (id: string, number: string) => ({
      id, name: 'M Charizard-EX', number, printedTotal: 108, setId: id, setLabel: id, language: 'en', imageSmall: '', rarity: '',
    })
    const ocr = 'MDracaufeu EX\n101/10'
    const targets = [t('gen', '12'), t('evo', '101'), ...Array.from({ length: 8 }, (_, i) => ({ ...t(`x${i}`, '101'), name: 'Pikachu' }))]
    const { matches } = scoreMatches(targets, extractNumberHits(ocr, new Set(['108'])), findSpeciesInText(ocr), ocr)
    const sorted = [...matches].sort((a, b) => b.score - a.score)
    expect(sorted[0].target.id).toBe('evo')
  })
})

describe('nom + numéro lus : une seule proposition', () => {
  it('ne garde que la carte au bon numéro', async () => {
    const { trimWeakMatches } = await import('./cardScan')
    const m = (id: string, why: string, visualPct: number) => ({ target: { id }, number: '1', score: 1, why, visualPct }) as never
    const kept = trimWeakMatches([
      m('ok', 'Numéro lu : 62/103 · Nom lu : sharpedo', 61),
      m('a', 'Nom lu : sharpedo', 63),
      m('b', 'Nom lu : sharpedo', 59),
    ])
    expect(kept.map((x: { target: { id: string } }) => x.target.id)).toEqual(['ok'])
  })
})

describe('cartes Dresseur, Stade, Objet, Énergie spéciale', () => {
  const target = (id: string, name: string, number: string, printedTotal: number) => ({
    id, name, number, printedTotal, setId: 'me06', setLabel: 'Règne Delta', language: 'fr',
    imageSmall: '', rarity: 'Uncommon',
  })
  const targets = [
    target('a', 'Sommet Légendaire', '96', 103),
    target('b', 'Fosse Légendaire', '98', 103),
    target('c', "Confiance d'Amaryllis", '103', 103),
    target('d', 'Kecleon', '83', 103),
    target('e', 'Énergie Fire Nitro', '134', 103),
  ]
  it('reconnaît un stade par son nom (même sans numéro lu)', async () => {
    const { scoreMatches, findTitlesInText } = await import('./cardScan')
    const ocr = 'Stade\nSommet Legendaire\nChaque fois que...'
    const titles = findTitlesInText(ocr, targets)
    expect(titles.map((t) => t.label)).toEqual(['Sommet Légendaire'])
    const { matches } = scoreMatches(targets, [], titles, ocr)
    expect(matches[0]?.target.name).toBe('Sommet Légendaire')
  })
  it('nom à une lettre près (« Legendaira »)', async () => {
    const { findTitlesInText } = await import('./cardScan')
    expect(findTitlesInText('Sommet Legendaira', targets).map((t) => t.label)).toContain('Sommet Légendaire')
  })
  it("ne prend pas un Pokémon ni un mot isolé pour un dresseur", async () => {
    const { findTitlesInText } = await import('./cardScan')
    expect(findTitlesInText('Kecleon 90 PV Fouet Coloré', targets)).toEqual([])
    expect(findTitlesInText('Sommet', targets)).toEqual([])
  })
})

import { looksFrench, frenchPrint } from './cardScan'
describe('carte française, catalogue anglais', () => {
  it('reconnaît un texte français', () => {
    expect(looksFrench('M Dracaufeu EX 220 PV Faiblesse Résistance Coût de retraite')).toBe(true)
    expect(looksFrench('M Charizard EX 220 HP Weakness Resistance Retreat Cost')).toBe(false)
  })
  it('marque la carte en français avec le total lu', () => {
    const target = { id: 'hunt:evo:101', name: 'M Charizard EX', number: '101', printedTotal: 82, setId: 'evo', setLabel: 'Évolutions · EN', language: 'en', imageSmall: '', rarity: 'Secret' }
    const out = frenchPrint(
      [{ target, number: '101', score: 100, why: '' }] as never,
      'M Dracaufeu 220 PV Faiblesse Résistance',
      [{ number: '101', total: '108', trusted: true }] as never,
    )
    expect(out[0]!.target.language).toBe('fr')
    expect(out[0]!.target.setLabel).toBe('Évolutions · FR')
    expect(out[0]!.target.printedTotal).toBe(108)
  })
})

import { scratchesInGray, confirmScratches } from './cardScan'
describe('rayures à plat', () => {
  it('trouve un trait clair fin sur un fond uni, ignore une tache ronde', () => {
    const W = 315
    const H = 440
    const g = new Float32Array(W * H).fill(80)
    for (let x = 100; x < 160; x += 1) g[200 * W + x] = 160 // rayure
    for (let y = 300; y < 308; y += 1) for (let x = 200; x < 208; x += 1) g[y * W + x] = 160 // tache
    const found = scratchesInGray(g, W, H)
    expect(found.length).toBe(1)
    expect(Math.abs(found[0]!.y - 200 / H)).toBeLessThan(0.01)
    const c = confirmScratches(found, [found])
    expect(c[0]!.confirmed).toBe(true)
    expect(confirmScratches(found, [[]])[0]!.confirmed).toBe(false)
  })
})
