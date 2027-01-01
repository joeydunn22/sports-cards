import { nameKey, samePlayer } from './nameMatch'

/**
 * Who belongs in a team set. Checklists don't say which team a player is on, so it comes from MLB's public
 * rosters (hooks/useTeamRoster.ts): every stint of each player with a big league club. Cards are made from the
 * winter on, so a player who changed teams around then can be on either team's card, and is left to the collector.
 */
export type Stint = { team: string; from: string; to: string | null }
export type RosterPlayer = { name: string; stints: Stint[] }
export type Roster = { team: string; year: number; players: RosterPlayer[] }

export type Membership =
  /** On this team all along. */
  | { kind: 'sure' }
  /** Maybe: why it isn't certain. */
  | { kind: 'maybe'; why: string }

const month = (date: string) =>
  new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })

/** One player's place on the team for that year's cards, by what else they did from the end of the last season on. */
function membership(player: RosterPlayer, roster: Roster): Membership {
  const [start, end] = [`${roster.year - 1}-09-30`, `${roster.year}-10-31`]
  const during = player.stints.filter((s) => s.from <= end && (s.to == null || s.to >= start))
  const other = during.filter((s) => s.team !== roster.team).sort((a, b) => a.from.localeCompare(b.from))[0]
  if (!other) return { kind: 'sure' }
  const here = during.find((s) => s.team === roster.team)
  if (here && other.from < here.from) return { kind: 'maybe', why: `${other.team} until ${month(other.to ?? here.from)}` }
  return { kind: 'maybe', why: `${other.team} from ${month(other.from)}` }
}

/** The people on a card, without its caption ("Hi, Mom!"). */
const people = (player: string) =>
  player
    .replace(/["“][^"”]*["”]/g, ' ')
    .split(/\s*\/\s*/)
    .map((p) => p.trim())
    .filter(Boolean)

/** Whether a checklist's card is one of the team's; null when it isn't. */
export function onTeam(player: string, roster: Roster): Membership | null {
  const names = people(player)
  const team = nameKey(roster.team)
  if (names.some((n) => nameKey(n.replace(/\s+(TC|Team Card|Checklist)$/i, '')) === team)) {
    return /["“]/.test(player) ? { kind: 'maybe', why: 'A team picture, not the team card' } : { kind: 'sure' }
  }
  const find = (name: string) => {
    const exact = roster.players.find((p) => nameKey(p.name) === nameKey(name))
    return { exact, near: exact ?? roster.players.find((p) => samePlayer(p.name, name)) }
  }
  const found = names.map(find).filter((f) => f.near)
  if (!found.length) return null
  if (names.length > 1) return { kind: 'maybe', why: 'Several players on the card' }
  if (!found[0].exact) return { kind: 'maybe', why: `Spelled ${found[0].near!.name} on the roster` }
  return membership(found[0].exact, roster)
}
