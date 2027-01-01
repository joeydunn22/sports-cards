import type { Flaw } from '../../lib/sharpness'

const list = (numbers: number[]) =>
  numbers.length === 1 ? `Card ${numbers[0]}` : `Cards ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`

/** "Card 4 looks blurry. Cards 2 and 5 have strong glare."; empty when every photo is fine. */
export function flawText(cards: { flaw?: Flaw; number: number }[], side?: 'front' | 'back'): string {
  const of = (flaw: Flaw) => cards.filter((c) => c.flaw === flaw).map((c) => c.number).sort((a, b) => a - b)
  const on = side ? ` on the ${side}` : ''
  const [blurry, glare] = [of('blurry'), of('glare')]
  return [
    blurry.length && `${list(blurry)} ${blurry.length === 1 ? 'looks' : 'look'} blurry${on}.`,
    glare.length && `${list(glare)} ${glare.length === 1 ? 'has' : 'have'} strong glare${on}.`,
  ]
    .filter(Boolean)
    .join(' ')
}
