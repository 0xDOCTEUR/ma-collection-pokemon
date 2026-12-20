import { describe, expect, it } from 'vitest'
import {
  BACKDROP_EDGES,
  BACKDROP_MIN_ABS_CHANGE,
  BACKDROP_MIN_RADIUS,
  BACKDROP_SPAWN_GAP_MS,
  BACKDROP_SPAWN_SPEED_MIN,
  backdropChangeVisible,
  backdropEaseVelocity,
  backdropFullyInside,
  backdropOffscreenPad,
  backdropRadiusForChange,
  backdropSpawnFromEdge,
  backdropSpawnSpeed,
} from './backdropBubbles'

describe('backdropBubbles', () => {
  it('masque une variation absente ou sous 2 % en valeur absolue', () => {
    expect(BACKDROP_MIN_ABS_CHANGE).toBe(2)
    expect(backdropChangeVisible(null)).toBe(false)
    expect(backdropChangeVisible(0)).toBe(false)
    expect(backdropChangeVisible(1.9)).toBe(false)
    expect(backdropChangeVisible(-1.9)).toBe(false)
    expect(backdropChangeVisible(2)).toBe(true)
    expect(backdropChangeVisible(-2)).toBe(true)
    expect(backdropChangeVisible(12.4)).toBe(true)
  })

  it('agrandit la bulle avec la variation, sans descendre sous 56 px de diamètre', () => {
    expect(BACKDROP_MIN_RADIUS * 2).toBe(56)
    expect(backdropRadiusForChange(2, 800)).toBe(BACKDROP_MIN_RADIUS)
    expect(backdropRadiusForChange(-2, 800)).toBe(BACKDROP_MIN_RADIUS)
    expect(backdropRadiusForChange(26, 800)).toBeGreaterThan(backdropRadiusForChange(8, 800))
    expect(backdropRadiusForChange(80, 800)).toBeGreaterThan(backdropRadiusForChange(26, 800))
    expect(backdropRadiusForChange(80, 800)).toBeLessThanOrEqual(72)
  })

  it('ne rend pas de bulle si l’écran est trop petit pour le diamètre minimal', () => {
    expect(backdropRadiusForChange(40, 200)).toBe(0)
  })

  it('fait naître chaque bulle hors écran, depuis un bord différent', () => {
    const width = 1200
    const height = 800
    const radius = BACKDROP_MIN_RADIUS
    const pad = backdropOffscreenPad(radius)
    const edges: string[] = []
    for (let i = 0; i < 8; i += 1) {
      const spawn = backdropSpawnFromEdge(i, radius, width, height)
      edges.push(spawn.edge)
      expect(BACKDROP_EDGES).toContain(spawn.edge)
      expect(backdropFullyInside(spawn.x, spawn.y, radius, width, height)).toBe(false)
      if (spawn.edge === 'top') {
        expect(spawn.y).toBe(-pad)
        expect(spawn.vx).toBe(0)
        expect(spawn.vy).toBeGreaterThan(0)
      } else if (spawn.edge === 'bottom') {
        expect(spawn.y).toBe(height + pad)
        expect(spawn.vx).toBe(0)
        expect(spawn.vy).toBeLessThan(0)
      } else if (spawn.edge === 'left') {
        expect(spawn.x).toBe(-pad)
        expect(spawn.vx).toBeGreaterThan(0)
        expect(spawn.vy).toBe(0)
      } else {
        expect(spawn.x).toBe(width + pad)
        expect(spawn.vx).toBeLessThan(0)
        expect(spawn.vy).toBe(0)
      }
    }
    expect(new Set(edges.slice(0, 4)).size).toBe(4)
    for (let i = 1; i < edges.length; i += 1) expect(edges[i]).not.toBe(edges[i - 1])
  })

  it('espace les naissances et fait entrer chaque bulle tout doucement', () => {
    expect(BACKDROP_SPAWN_GAP_MS).toBeGreaterThanOrEqual(700)
    expect(backdropSpawnSpeed(0)).toBe(BACKDROP_SPAWN_SPEED_MIN)
    expect(backdropSpawnSpeed(0)).toBeLessThan(0.7)
    expect(backdropSpawnSpeed(3)).toBeGreaterThan(backdropSpawnSpeed(0))
    const spawn = backdropSpawnFromEdge(0, BACKDROP_MIN_RADIUS, 1200, 800)
    expect(Math.hypot(spawn.vx, spawn.vy)).toBeLessThan(0.7)
  })

  it('rapproche la vitesse d’entrée de la dérive, sans saut', () => {
    const next = backdropEaseVelocity(0.5, 0.1)
    expect(next).toBeLessThan(0.5)
    expect(next).toBeGreaterThan(0.1)
    let speed = 0.5
    for (let i = 0; i < 240; i += 1) speed = backdropEaseVelocity(speed, 0.1)
    expect(speed).toBeCloseTo(0.1, 2)
  })
})
