import { Link } from 'react-router'
import { buttonSecondary } from '../../components/ui'
import { NO_IMPORTS, useCardpediaImports, useImportFromCardpedia } from '../../hooks/useCardpedia'

/**
 * Says so when Baseball Cardpedia couldn't be read: without a set's checklist the AI checks less for free
 * and searches more for money. Shows nothing while all is well.
 */
export function SetListTrouble() {
  const { data: imports = NO_IMPORTS } = useCardpediaImports()
  const importer = useImportFromCardpedia()
  const failed = imports.filter((i) => i.status === 'failed')
  if (failed.length === 0) return null
  const sets = `${failed.length} ${failed.length === 1 ? 'set' : 'sets'}`
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-amber-950/60 px-3 py-3 text-sm text-amber-200">
      <p>
        <span className="font-semibold">Set checklists aren’t loading</span> for {sets}. Scanning still works, but the AI
        needs more paid searches.{' '}
        <Link to="/sets" className="underline">
          See sets
        </Link>
      </p>
      <p className="line-clamp-3 text-xs break-words text-amber-300/80">{importer.error?.message ?? failed[0].error}</p>
      <button
        type="button"
        disabled={importer.isPending}
        onClick={() => importer.mutate({ sets: failed.map(({ year, set_name }) => ({ year, set_name })), again: true })}
        className={`${buttonSecondary} min-h-11 self-start text-sm`}
      >
        {importer.isPending ? 'Trying…' : 'Try again (free)'}
      </button>
    </div>
  )
}
