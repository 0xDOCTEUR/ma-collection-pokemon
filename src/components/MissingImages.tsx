/** Contrôle : charge réellement les images des séries FR/EN et liste les cartes qui n'en ont aucune. */
import { useEffect, useRef, useState } from 'react'
import type { PokemonCard } from '../types'
import { cardImageChain } from '../utils/cardImages'
import type { CollectionSetInfo } from '../utils/collectionSets'
import { FRENCH_SETS, fetchTcgdexFrenchSet, normalizeCardNum } from '../utils/frenchSets'
import { siteCards } from './PriceCheck'
import { imageCandidates } from '../utils/imageFallback'
import type { PsaHuntData } from '../utils/psaHunt'

const loads = (url: string) =>
  new Promise<boolean>((resolve) => {
    const img = new Image()
    const done = (ok: boolean) => {
      clearTimeout(timer)
      resolve(ok)
    }
    const timer = setTimeout(() => done(false), 12000)
    // Une image de quelques pixels compte comme absente.
    img.onload = () => done(img.naturalWidth >= 40)
    img.onerror = () => done(false)
    img.src = url
  })

/** Première image qui se charge, ou null. */
async function firstImage(card: PokemonCard, official?: string): Promise<string | null> {
  const chain = [...cardImageChain(card), ...(official ? [official] : [])]
  for (const url of [...new Set([...chain, ...chain.flatMap(imageCandidates)])]) if (await loads(url)) return url
  return null
}

/** La série dans la table TCGdex française : même identifiant, sinon même nom. */
const frenchKey = (set: CollectionSetInfo) =>
  FRENCH_SETS[set.id] ? set.id : (Object.keys(FRENCH_SETS).find((id) => FRENCH_SETS[id].name === set.name) ?? set.id)

type Found = { set: CollectionSetInfo; card: PokemonCard; why: string }

export function MissingImages({
  cardsBySet,
  sets,
  hunt,
  onOpen,
}: {
  cardsBySet: Record<string, PokemonCard[] | undefined>
  sets: CollectionSetInfo[]
  hunt: PsaHuntData | null
  onOpen: (card: PokemonCard) => void
}) {
  const list = sets.filter((s) => s.language !== 'ja')
  const [scope, setScope] = useState(list[0]?.id ?? '')
  const [run, setRun] = useState<{ done: number; total: number; busy: boolean } | null>(null)
  const [found, setFound] = useState<Found[]>([])
  const turn = useRef(0)
  useEffect(() => () => void (turn.current += 1), [])

  const check = async () => {
    const mine = ++turn.current
    setRun({ done: 0, total: 0, busy: true })
    const todo = (
      await Promise.all(
        list
          .filter((s) => scope === 'all' || s.id === scope)
          .map(async (set) => (await siteCards(set, cardsBySet, hunt)).map((card) => ({ set, card }))),
      )
    ).flat()
    if (mine !== turn.current) return
    const out: Found[] = []
    setFound([])
    let next = 0
    let done = 0
    setRun({ done: 0, total: todo.length, busy: true })
    const worker = async () => {
      while (next < todo.length && mine === turn.current) {
        const item = todo[next++]
        // La série telle qu'elle s'ouvre sur le site a aussi les images TCGdex : on les essaie.
        const fr = await fetchTcgdexFrenchSet(frenchKey(item.set))
        const url = await firstImage(item.card, fr?.get(normalizeCardNum(item.card.number))?.imageSmall)
        if (mine !== turn.current) return
        if (!url) out.push({ ...item, why: 'aucune image' })
        else if (url.includes('api.cardprice.com')) out.push({ ...item, why: 'photo de secours, à vérifier' })
        done += 1
        if (done % 10 === 0 || done === todo.length) {
          setRun({ done, total: todo.length, busy: done < todo.length })
          setFound([...out])
        }
      }
    }
    await Promise.all(Array.from({ length: 8 }, worker))
    if (mine === turn.current) {
      setFound([...out])
      setRun({ done, total: todo.length, busy: false })
    }
  }

  const stop = () => {
    turn.current += 1
    setRun((r) => r && { ...r, busy: false })
  }

  return (
    <div className="missing-images">
      <div className="missing-images-bar">
        <select aria-label="Série à vérifier" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">Toutes les séries FR/EN (long)</option>
          {list.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.language === 'en' ? 'EN' : 'FR'})
            </option>
          ))}
        </select>
        <button type="button" className="btn search-gold" onClick={run?.busy ? stop : () => void check()}>
          {run?.busy ? 'Arrêter' : 'Vérifier'}
        </button>
      </div>
      {run ? (
        <p className="pop-note" role="status">
          {run.done}/{run.total} cartes vérifiées · <b>{found.filter((f) => f.why === 'aucune image').length}</b> sans image ·{' '}
          {found.filter((f) => f.why !== 'aucune image').length} à vérifier
        </p>
      ) : null}
      <div className="price-check-cards">
        {found.map(({ set, card, why }) => (
          <button type="button" key={`${set.id}-${card.id}`} className="link-btn" onClick={() => onOpen(card)}>
            {set.name} · {card.name} {card.number} · {why}
          </button>
        ))}
      </div>
    </div>
  )
}
