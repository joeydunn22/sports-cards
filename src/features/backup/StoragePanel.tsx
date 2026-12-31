import { useState } from 'react'
import { buttonDanger, buttonGhost, buttonSecondary, panel } from '../../components/ui'
import { usePhotoUrl } from '../../hooks/usePhotos'
import { useRemoveLeftovers, useStorage } from '../../hooks/useStorage'
import { megabytes, totalBytes, type StoredFile } from './backupPlan'

/** Supabase's free plan. */
const FREE_BYTES = 1_000_000_000

/** The space photos take, and a way to clear out old versions nothing uses. Shows them all before deleting. */
export function StoragePanel() {
  const { data, error } = useStorage()
  const remove = useRemoveLeftovers()
  const [open, setOpen] = useState(false)
  const used = totalBytes(data?.files ?? [])
  const leftovers = data?.leftovers ?? []
  const photos = leftovers.filter((f) => !f.path.includes('-thumb'))
  const count = `${photos.length || leftovers.length} old ${(photos.length || leftovers.length) === 1 ? 'photo' : 'photos'}`

  return (
    <section className={`${panel} flex flex-col gap-3 p-4`}>
      <div>
        <h2 className="text-lg font-semibold">Photo storage</h2>
        <p className="text-sm text-ink-400">
          {error ? `Couldn’t check it: ${error.message}` : data ? `${megabytes(used)} of about 1,000 MB on the free plan.` : 'Checking…'}
        </p>
      </div>
      {data && (
        <div className="h-1.5 overflow-hidden rounded-full bg-ink-800">
          <div className="h-full rounded-full bg-accent-400" style={{ width: `${Math.max(1, Math.min(100, (used / FREE_BYTES) * 100))}%` }} />
        </div>
      )}
      {remove.isSuccess && <p className="text-sm text-accent-300">Removed {remove.data.toLocaleString()} files.</p>}
      {remove.error && <p className="text-sm text-red-300">Couldn’t remove them all: {remove.error.message}</p>}
      {leftovers.length > 0 && (
        <>
          <p className="text-sm text-ink-300">
            {count} ({megabytes(totalBytes(leftovers))}) that no card uses: versions from before a photo was fixed or
            replaced.
          </p>
          {!open ? (
            <button type="button" onClick={() => setOpen(true)} className={`${buttonSecondary} self-start`}>
              Look at them
            </button>
          ) : (
            <>
              <ul className="grid max-h-96 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
                {(photos.length ? photos : leftovers).map((f) => (
                  <Leftover key={f.path} file={f} />
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`Delete ${count} for good? Your cards keep the photos they show now.`)) {
                      remove.mutate(leftovers, { onSuccess: () => setOpen(false) })
                    }
                  }}
                  className={buttonDanger}
                >
                  {remove.isPending ? 'Removing…' : `Remove ${count}`}
                </button>
                <button type="button" onClick={() => setOpen(false)} className={buttonGhost}>
                  Keep them
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}

function Leftover({ file }: { file: StoredFile }) {
  const { data: url } = usePhotoUrl(file.path, { thumb: !file.path.includes('-thumb') })
  return (
    <li className="aspect-[5/7] overflow-hidden rounded-md bg-ink-800">
      {url && <img src={url} alt="" loading="lazy" className="size-full object-cover" />}
    </li>
  )
}
