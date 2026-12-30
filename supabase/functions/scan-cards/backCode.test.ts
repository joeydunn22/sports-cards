import { describe, expect, it } from 'vitest'
import { checkBackCode, codeSlugs, isVariation, parseCodePage, readDigits, variationName } from './backCode'

const page = (codes: [string, string][]) => [{ codes: codes.map(([code, label]) => ({ code, label })), source_url: 'https://example.com' }]
const chrome = page([
  ['104426', 'Base cards and base Refractor parallels'],
  ['104560', 'Base image variation Refractors (SP)'],
  ['104576', 'Super Short Print image variation Refractors (SSP)'],
  ['109103', 'Fanatical'],
])
const series2020 = page([
  ['037269', 'Base cards (Series 1, #1-350)'],
  ['037284', 'SP photo variations'],
  ['037285', 'SSP photo variations'],
])

describe('codeSlugs', () => {
  const card = { year: '2025', sport: 'Baseball', card_number: '12' }
  it('names the set’s page', () => {
    expect(codeSlugs({ ...card, set_name: 'Topps Chrome Update' })).toEqual(['topps-chrome-update'])
    expect(codeSlugs({ ...card, set_name: 'Topps Chrome Update Series' })).toEqual(['topps-chrome-update'])
    expect(codeSlugs({ ...card, set_name: 'Topps Allen & Ginter' })).toEqual(['topps-allen-ginter'])
    expect(codeSlugs({ ...card, set_name: 'Bowman’s Best' })).toEqual(['bowmans-best'])
    expect(codeSlugs({ ...card, set_name: 'Bowman Chrome' })).toEqual(['bowman-chrome', 'bowman-chrome-mega-box'])
  })
  it('tells plain Topps apart by card number', () => {
    expect(codeSlugs({ ...card, set_name: 'Topps' })).toEqual(['topps-series-1'])
    expect(codeSlugs({ ...card, set_name: 'Topps', card_number: '400' })).toEqual(['topps-series-2'])
    expect(codeSlugs({ ...card, set_name: 'Topps', card_number: 'US12' })).toEqual(['topps-update'])
  })
  it('skips what the lists don’t cover', () => {
    expect(codeSlugs({ ...card, set_name: 'Panini Prizm' })).toEqual([])
    expect(codeSlugs({ ...card, set_name: 'Topps Chrome', sport: 'Football' })).toEqual([])
    expect(codeSlugs({ ...card, set_name: 'Bowman', year: '2010' })).toEqual([])
  })
})

describe('parseCodePage', () => {
  it('reads codes and labels, leaving out the side notes', () => {
    const html =
      '<table><thead><tr><th>Code ends in</th></tr></thead><tbody>' +
      '<tr><td><a class="rz-cmp-code" href="x">426</a><br><small>CMP104426</small></td><td>Base cards &amp; Judge&#039;s <span class="rz-cmp-check" title="y">&#10003; 2 sources</span><br><small class="rz-cmp-also">Also printed on <a href="z">another</a></small></td><td>300</td></tr>' +
      '<tr><td><a class="rz-cmp-code" href="x">567</a></td><td>Throwback variations</td><td>-</td></tr></tbody></table>'
    expect(parseCodePage(html)).toEqual([
      { code: '104426', label: 'Base cards & Judge\'s' },
      { code: '567', label: 'Throwback variations' },
    ])
    expect(parseCodePage('<html>Not found</html>')).toEqual([])
  })
})

describe('labels', () => {
  it.each([
    ['Base image variation Refractors (SP)', 'SP Image Variation'],
    ['Super Short Print image variation Refractors (SSP)', 'SSP Image Variation'],
    ['SSP photo variations', 'SSP Image Variation'],
    ['Golden Mirror Image Variation', 'Golden Mirror'],
    ['True Photo Variation short prints', 'True Photo'],
    ['Team Color Border variations', 'Team Color Border Variation'],
    ['Base Etched in Glass variations', 'Etched In Glass Variation'],
    ['Base short prints (#301-320)', 'Short Print'],
  ])('%s is %s', (label, name) => {
    expect(isVariation(label)).toBe(true)
    expect(variationName(label)).toBe(name)
  })
  it.each(['Base cards (Series 1, #1-350)', 'Stars of MLB insert', 'Melt Mashers autograph variation', 'Chrome Prospects International Refractor variation'])('%s is no variation', (label) =>
    expect(isVariation(label)).toBe(false),
  )
})

describe('checkBackCode', () => {
  it('names the variation', () => {
    expect(checkBackCode('104560', chrome)).toMatchObject({ kind: 'variation', name: 'SP Image Variation' })
    expect(checkBackCode('CODE#CMP104576', chrome)).toMatchObject({ kind: 'variation', name: 'SSP Image Variation' })
  })
  it('knows the regular card, also with one digit misread', () => {
    expect(checkBackCode('104426', chrome)?.kind).toBe('regular')
    expect(checkBackCode('104428', chrome)?.kind).toBe('regular')
    expect(checkBackCode('10442?', chrome)?.kind).toBe('regular')
    expect(checkBackCode('1044??', chrome)?.kind).toBe('regular')
    expect(checkBackCode('426', chrome)?.kind).toBe('regular')
  })
  it('never calls a card a variation on a digit it had to assume', () => {
    expect(checkBackCode('104568', chrome)).toMatchObject({ kind: 'maybe' })
    expect(checkBackCode('104568', chrome)?.name).toBeUndefined()
  })
  it('leaves SP or SSP open when the digit that tells them apart is unclear', () => {
    const result = checkBackCode('03728?', series2020)
    expect(result).toMatchObject({ kind: 'variation', name: 'Image Variation' })
    expect(result?.note).toMatch(/SP Image Variation or SSP Image Variation/)
  })
  it('says so when it can’t check', () => {
    expect(checkBackCode('', chrome)?.kind).toBe('unchecked')
    expect(checkBackCode('10????', chrome)?.kind).toBe('unchecked')
    expect(checkBackCode('10456?', page([['104426', 'Base cards']]))?.kind).toBe('unchecked')
    expect(checkBackCode('999111', chrome)?.kind).toBe('unchecked')
    expect(checkBackCode('007287', page([['007287', 'Base cards (parallels and Postseason variations)']]))?.kind).toBe('unchecked')
  })
  it('is silent without a list for the set', () => expect(checkBackCode('104426', [])).toBeNull())
  it('needs four digits, or two of the last three', () => {
    expect(readDigits('10??2?')).toBe('')
    expect(readDigits('104?2?')).toBe('104?2?')
    expect(readDigits('1044?6')).toBe('1044?6')
  })
})
