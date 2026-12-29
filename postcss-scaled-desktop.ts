import type { AtRule as AtRuleNode, Container, Plugin } from 'postcss'

/**
 * Mode « ordinateur réduit » (téléphone en plein écran ou appli plein écran).
 *
 * En plein écran, Chrome Android impose la largeur réelle du téléphone et ignore la balise
 * viewport : les règles @media (max-width / min-width) passeraient en version téléphone.
 * Quand <html> porte la classe `fs`, le <body> prend une largeur fixe de 880 px, réduite avec
 * `zoom`. Ce plugin double chaque règle @media de largeur :
 *   - la version d'origine ne s'applique que hors de ce mode (`:where(html:not(.fs))`) ;
 *   - si la règle vaut pour 880 px, une copie sans condition de largeur s'applique dans ce
 *     mode (`:where(html.fs)`).
 * Les unités vw / vh passent par des variables (--vw, --vh) que ce mode redéfinit.
 * Hors de ce mode, le rendu est strictement identique à avant.
 */
/** Largeur de la page en mode ordinateur réduit (voir index.css). */
export const FS_WIDTH = 880

const WIDTH_FEATURE = /\((?:max|min)-width:\s*[\d.]+px\)/g

function prefixSelector(sel: string, scope: 'fs' | 'normal'): string {
  return sel
    .split(',')
    .map((part) => {
      const s = part.trim()
      if (!s) return s
      if (/^html\b/.test(s)) return s.replace(/^html/, scope === 'fs' ? 'html.fs' : 'html:not(.fs)')
      if (/^:root\b/.test(s)) return s.replace(/^:root/, scope === 'fs' ? ':root.fs' : ':root:not(.fs)')
      return `:where(html${scope === 'fs' ? '.fs' : ':not(.fs)'}) ${s}`
    })
    .join(', ')
}

function scopeRules(node: Container, scope: 'fs' | 'normal') {
  node.walkRules((rule) => {
    // Les étapes d'une animation (@keyframes) ne sont pas des sélecteurs.
    if (rule.parent && rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return
    rule.selector = prefixSelector(rule.selector, scope)
  })
}

function convertUnits(value: string): string {
  return value
    .replace(/(-?\d*\.?\d+)vw\b/g, (_: string, n: string) => `calc(${n} * var(--vw, 1vw))`)
    .replace(/(-?\d*\.?\d+)[dls]?vh\b/g, (m: string, n: string) => `calc(${n} * var(--vh, ${m.endsWith('dvh') ? '1dvh' : m.endsWith('lvh') ? '1lvh' : m.endsWith('svh') ? '1svh' : '1vh'}))`)
}

const scaledDesktop = (): Plugin => ({
  postcssPlugin: 'scaled-desktop',
  OnceExit(root, { AtRule }) {
    // 1. Unités vw / vh -> variables.
    root.walkDecls((decl) => {
      if (/\d(vw|vh|dvh|lvh|svh)\b/.test(decl.value)) decl.value = convertUnits(decl.value)
    })
    // 2. Règles @media de largeur dédoublées (les plus profondes d'abord).
    const medias: AtRuleNode[] = []
    root.walkAtRules('media', (at) => {
      if (WIDTH_FEATURE.test(at.params)) medias.push(at)
      WIDTH_FEATURE.lastIndex = 0
    })
    for (const at of medias.reverse()) {
      if (at.params.includes(',')) continue // pas de requêtes « ou » dans ce projet
      const widths = at.params.match(WIDTH_FEATURE) || []
      const others = (at.params.match(/\([^)]*\)/g) || []).filter((f) => !/^\((?:max|min)-width/.test(f))
      const rest = others.join(' and ')
      // La largeur est fixe dans ce mode : on sait d'avance si la règle s'applique.
      const applies = widths.every((f) => {
        const [, kind, px] = /\((max|min)-width:\s*([\d.]+)px\)/.exec(f) as RegExpExecArray
        return kind === 'max' ? FS_WIDTH <= Number(px) : FS_WIDTH >= Number(px)
      })
      const copy = applies ? at.clone() : null
      scopeRules(at, 'normal')
      if (!copy) continue
      scopeRules(copy, 'fs')
      if (rest) {
        const outer = new AtRule({ name: 'media', params: rest })
        outer.append(copy.nodes)
        at.after(outer)
      } else {
        at.after(copy.nodes)
      }
    }
  },
})
scaledDesktop.postcss = true

export default scaledDesktop
