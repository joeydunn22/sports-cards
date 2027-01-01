import { Link, useParams, useSearchParams } from 'react-router'
import { buttonSecondary } from '../../components/ui'
import { useReplaceScanPhoto, useScans } from '../../hooks/useScans'
import { cropScanSide } from '../../lib/sidePhoto'
import { NewPhoto } from '../cards/NewPhoto'

/** Takes a new photo of one side of a card in the inbox, or picks its original again. What the AI read stays. */
export function NewScanPhotoPage() {
  const { id, side } = useParams()
  const [search] = useSearchParams()
  const { data, isPending } = useScans()
  const replace = useReplaceScanPhoto()
  const scan = data?.find((s) => s.id === id)

  if (isPending) return <p className="p-6 text-ink-400">Loading…</p>
  if (!scan || (side !== 'front' && side !== 'back')) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-ink-300">That card isn’t in the inbox any more.</p>
        <Link to="/scan" className={`${buttonSecondary} mt-4`}>
          Back to inbox
        </Link>
      </main>
    )
  }
  const query = search.toString()
  return (
    <NewPhoto
      side={side}
      title="Card in the inbox"
      replacing={side === 'front' || Boolean(scan.back_image_path)}
      backTo={`/scan/${scan.id}${query ? `?${query}` : ''}`}
      onSave={async (image, outline) => replace.mutateAsync({ scan, side, crop: await cropScanSide(image, outline, side) })}
    />
  )
}
