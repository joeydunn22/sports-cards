import { buttonDanger } from '../../components/ui'
import { useUndoDescribed } from '../../hooks/useDescriptions'

/** Takes a description back, after asking. Cards with a photo stay. */
export function UndoDescribed({ id, waiting, onDone }: { id: string; waiting: number; onDone: () => void }) {
  const undo = useUndoDescribed()
  const count = `${waiting.toLocaleString()} ${waiting === 1 ? 'card' : 'cards'}`
  return (
    <>
      <button
        type="button"
        disabled={undo.isPending}
        onClick={() => {
          const question = waiting
            ? `Remove ${count} without a photo? Cards with a photo stay in your collection.`
            : 'Every card has a photo, so they all stay. Stop showing them as one set?'
          if (window.confirm(question)) undo.mutate(id, { onSuccess: onDone })
        }}
        className={buttonDanger}
      >
        {undo.isPending ? 'Undoing…' : 'Undo'}
      </button>
      {undo.error && <p className="w-full text-sm text-red-300">Couldn’t undo it: {undo.error.message}</p>}
    </>
  )
}
