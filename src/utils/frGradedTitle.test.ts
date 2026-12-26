import { describe, expect, it } from 'vitest'
import { gradedFrenchSale } from './frGradedTitle'

const read = (title: string, number = '199') => {
  const s = gradedFrenchSale(title, number)
  return s && `${s.company} ${s.grade}`
}

describe('annonces de cartes gradées', () => {
  it.each([
    ['Dracaufeu EX 199/165 151 EV3.5 FR PSA 9', 'PSA 9'],
    ['Dracaufeu 199/165 PSA10 FR', 'PSA 10'],
    ['Dracaufeu 199/165 PCA9,5 FR', 'PCA 9.5'],
    ['Dracaufeu 199/165 PCA 9.5', 'PCA 9.5'],
    ['Dracaufeu 199/165 - CCC 10 GOLD LABEL', 'CCC 10+'],
    ['Dracaufeu 199/165 FR Noté 10 ccc gold', 'CCC 10+'],
    ['Dracaufeu 199/165 CCC grading 10', 'CCC 10'],
    ['Carte gradée 10 Dracaufeu 199/165 Collect Aura 9.5', 'CA 9.5'],
    ['Dracaufeu 199/165 FR - Gradée 10 Collect Aura', 'CA 10'],
    ['Pikachu gold 199/165 CCC 10', 'CCC 10'],
  ])('« %s »', (title, expected) => expect(read(title)).toBe(expected))

  it.each([
    'Dracaufeu 199/165 FR neuf',
    'Vitrine de protection Dracaufeu 199/165 PSA Artwork',
    'Dracaufeu 199/165 PRÉ GRADE MINT CCC 10',
    'Dracaufeu 199/165 japonaise PSA 10',
    'Dracaufeu 199/165 PCA 9 ou PSA 9',
    'Tortank 200/165 PSA 9',
    'Dracaufeu PSA 199/165',
    'Dracaufeu 199/165 CGC 9.5',
  ])('écarte « %s »', (title) => expect(read(title)).toBeNull())
})
