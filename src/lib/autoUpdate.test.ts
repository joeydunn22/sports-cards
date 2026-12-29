import { describe, expect, it } from 'vitest'
import { canUpdateNow, type UpdateState } from './autoUpdate'

const ready: UpdateState = { outdated: true, pathname: '/', saving: false, typing: false, dialogOpen: false, alreadyTried: false }

describe('canUpdateNow', () => {
  it('updates on the Collection and the scan inbox', () => {
    expect(canUpdateNow(ready)).toBe(true)
    expect(canUpdateNow({ ...ready, pathname: '/scan' })).toBe(true)
  })

  it('does nothing when the newest version is running', () => {
    expect(canUpdateNow({ ...ready, outdated: false })).toBe(false)
  })

  it.each(['/cards/new', '/cards/1', '/cards/1/edit', '/cards/1/photo/front', '/scan/new', '/scan/review', '/scan/1', '/photos/touch-up', '/more', '/sets'])(
    'waits on %s',
    (pathname) => expect(canUpdateNow({ ...ready, pathname })).toBe(false),
  )

  it.each(['saving', 'typing', 'dialogOpen'] as const)('waits while %s', (what) => {
    expect(canUpdateNow({ ...ready, [what]: true })).toBe(false)
  })

  it('reloads only once for a version, so a failed update can’t go round in circles', () => {
    expect(canUpdateNow({ ...ready, alreadyTried: true })).toBe(false)
  })
})
