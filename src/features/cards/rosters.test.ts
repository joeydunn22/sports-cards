import { describe, expect, it } from 'vitest'
import { onTeam, type Roster } from './rosters'

const NY = 'New York Yankees'
const roster: Roster = {
  team: NY,
  year: 2025,
  players: [
    { name: 'Gerrit Cole', stints: [{ team: NY, from: '2019-12-18', to: null }] },
    { name: 'Jazz Chisholm Jr.', stints: [{ team: 'Miami Marlins', from: '2020-09-01', to: '2024-07-27' }, { team: NY, from: '2024-07-28', to: null }] },
    { name: 'Max Fried', stints: [{ team: 'Atlanta Braves', from: '2016-11-18', to: '2024-10-31' }, { team: NY, from: '2024-12-17', to: null }] },
    { name: 'Juan Soto', stints: [{ team: NY, from: '2023-12-07', to: '2024-10-31' }, { team: 'New York Mets', from: '2024-12-11', to: null }] },
    { name: 'David Bednar', stints: [{ team: 'Pittsburgh Pirates', from: '2021-01-19', to: '2025-07-29' }, { team: NY, from: '2025-07-31', to: null }] },
  ],
}

describe('onTeam', () => {
  it.each([
    ['Gerrit Cole', { kind: 'sure' }],
    ['Jazz Chisholm, Jr.', { kind: 'sure' }],
    ['New York Yankees TC', { kind: 'sure' }],
    ['Max Fried', { kind: 'maybe', why: 'Atlanta Braves until Oct 2024' }],
    ['Juan Soto', { kind: 'maybe', why: 'New York Mets from Dec 2024' }],
    ['David Bednar', { kind: 'maybe', why: 'Pittsburgh Pirates until Jul 2025' }],
    ['Gerrit Cole / Zack Wheeler', { kind: 'maybe', why: 'Several players on the card' }],
    ['New York Yankees "Hi, Mom!"', { kind: 'maybe', why: 'A team picture, not the team card' }],
    ['Gerritt Cole', { kind: 'maybe', why: 'Spelled Gerrit Cole on the roster' }],
    ['Mike Trout', null],
  ])('%s', (player, expected) => {
    expect(onTeam(player, roster)).toEqual(expected)
  })
})
