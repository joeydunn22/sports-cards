import { Link, useParams } from 'react-router'
import { buttonSecondary } from '../../components/ui'
import { useCards, useReplaceCardPhoto } from '../../hooks/useCards'
import { cropSide } from '../../lib/sidePhoto'
import { cardTitle } from './cardText'
import { NewPhoto } from './NewPhoto'

/** Takes a new photo of one side of a saved card: a retake, or a side it never had. The card's details stay as they are. */
export function NewPhotoPage() {
  const { id, side } = useParams()
  const { data, isPending } = useCards()
  const replace = useReplaceCardPhoto()
  const card = data?.find((c) => c.id === id)

  if (isPending) return <p className="p-6 text-ink-400">Loading…</p>
  if (!card || (side !== 'front' && side !== 'back')) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-ink-300">That card doesn’t exist (it may have been deleted).</p>
        <Link to="/" className={`${buttonSecondary} mt-4`}>
          Back
        </Link>
      </main>
    )
  }
  return (
    <NewPhoto
      side={side}
      title={cardTitle(card)}
      replacing={Boolean(side === 'front' ? card.front_image_path : card.back_image_path)}
      backTo={`/cards/${card.id}`}
      onSave={async (image, outline) => replace.mutateAsync({ card, side, crop: (await cropSide(image, outline, side)).photo })}
    />
  )
}
