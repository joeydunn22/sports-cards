import { panel } from '../../components/ui'
import { useCleanAccuracy, useScanAccuracy } from '../../hooks/useScanAccuracy'
import { accuracyByModel } from '../scan/accuracy'
import { modelLabel } from '../scan/aiModel'
import { fieldLabel } from '../scan/extraction'

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`

/** How often the AI's readings needed no correction, per model, from the scans reviewed so far. */
export function ScanAccuracy() {
  const { data: rows, error } = useScanAccuracy()
  const { data: clean } = useCleanAccuracy()
  const models = accuracyByModel(rows ?? [])
  return (
    <section className={`${panel} flex flex-col gap-3 p-4`}>
      <div>
        <h2 className="text-lg font-semibold">AI accuracy</h2>
        <p className="text-sm text-ink-400">How the AI’s readings compare with what you saved.</p>
      </div>
      {clean != null && clean.cards > 0 && (
        <p className="text-sm text-ink-300">
          Cards with nothing flagged (the review sheet’s): {clean.right} of {clean.cards} were right.
        </p>
      )}
      {error ? (
        <p className="text-sm text-red-300">Couldn’t load it: {error.message}</p>
      ) : models.length === 0 ? (
        <p className="text-sm text-ink-500">Nothing yet. Every scanned card you review from now on counts.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {models.map((m) => (
            <li key={m.model} className="border-t border-white/[0.05] pt-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{modelLabel(m.model)}</span>
                <span className="text-sm text-ink-400 tabular-nums">
                  {m.cards} {m.cards === 1 ? 'card' : 'cards'}
                </span>
              </div>
              <p className="text-sm text-ink-300">
                {percent(m.right, m.cards)} needed no correction ({percent(m.rightFirst, m.cards)} right on the first
                read)
              </p>
              {m.worst.length > 0 && (
                <p className="text-sm text-ink-500">
                  Corrected most: {m.worst.map((w) => `${fieldLabel(w.field)} (${w.count})`).join(', ')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
