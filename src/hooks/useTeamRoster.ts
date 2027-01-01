import { useQuery } from '@tanstack/react-query'
import { demoRoster, IS_DEMO } from '../dev/demo'
import type { Roster, RosterPlayer } from '../features/cards/rosters'
import { standardTeam } from '../features/cards/teams'

/**
 * MLB's public stats API: free, no key. Its notice allows individual, non-commercial, non-bulk use, so only the
 * one team's two rosters are asked for, when a team set is described.
 */
const API = 'https://statsapi.mlb.com/api/v1'

type RosterReply = {
  roster?: {
    person: { fullName: string; rosterEntries?: { team: { name: string }; startDate?: string; endDate?: string }[] }
  }[]
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`MLB’s rosters answered ${response.status}`)
  return (await response.json()) as T
}

async function loadRoster(team: string, year: number): Promise<Roster> {
  const { teams } = await get<{ teams: { id: number; name: string }[] }>(`/teams?sportId=1&season=${year}&fields=teams,id,name`)
  const spell = (name: string) => standardTeam(name, { year: String(year), sport: 'Baseball' })
  const club = teams.find((t) => spell(t.name) === spell(team))
  if (!club) throw new Error(`MLB has no ${team} in ${year}`)
  const query =
    'rosterType=fullSeason&hydrate=person(rosterEntries)&fields=roster,person,fullName,rosterEntries,team,name,startDate,endDate'
  const replies = await Promise.all(
    [year - 1, year].map((season) => get<RosterReply>(`/teams/${club.id}/roster?season=${season}&${query}`)),
  )
  // Other big league clubs only: a stint in the minors says nothing about the card.
  const clubs = new Map(teams.map((t) => [t.name, t.id === club.id ? team : spell(t.name)]))
  const players = new Map<string, RosterPlayer>()
  for (const { person } of replies.flatMap((r) => r.roster ?? [])) {
    const stints = (person.rosterEntries ?? []).flatMap((e) => {
      const name = clubs.get(e.team.name)
      return name && e.startDate ? [{ team: name, from: e.startDate, to: e.endDate ?? null }] : []
    })
    players.set(person.fullName, { name: person.fullName, stints })
  }
  if (players.size === 0) throw new Error(`MLB has no roster for the ${year} ${team}`)
  return { team, year, players: [...players.values()] }
}

/** Everyone on a baseball team that year or the year before. */
export function useTeamRoster(team: string, year: string, enabled: boolean) {
  const season = Number(/\d{4}/.exec(year)?.[0])
  return useQuery({
    queryKey: ['team-roster', team, season],
    enabled: enabled && Boolean(team && season),
    staleTime: Infinity,
    queryFn: () => (IS_DEMO ? demoRoster(team, season) : loadRoster(team, season)),
  })
}
