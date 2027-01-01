import { useState, type FormEvent } from 'react'
import { inputClass } from '../../components/Field'
import { Icon } from '../../components/Icon'
import { buttonPrimary, buttonSecondary, panel, sectionTitle } from '../../components/ui'
import { useSellCard } from '../../hooks/useCards'
import { usePhotoFiles } from '../../hooks/usePhotos'
import { flashSaved } from '../../lib/feedback'
import type { Card } from '../../types/card'
import { saveFiles } from '../backup/saveFile'
import { normalizeMoney } from '../cards/cardSchema'
import { soldSearchUrl } from '../value/soldSearch'
import { ebayDescription, ebayTitle } from './listing'

/** Everything for an eBay listing, to copy and share into it by hand, then marking the card sold. `others`: copies owned besides this row. */
export function SellPanel({ card, others }: { card: Card; others: number }) {
  const [open, setOpen] = useState(false)
  const title = ebayTitle(card)
  return (
    <details className={`${panel} group`} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-4 [&::-webkit-details-marker]:hidden">
        <span className={sectionTitle}>Sell</span>
        <Icon name="chevron" size={18} className="text-ink-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 px-4 pb-4">
        <CopyText label={`eBay title · ${title.length} of 80`} text={title} what="title" />
        <CopyText label="Description" text={ebayDescription(card)} what="description" />
        <SharePhotos card={card} title={title} enabled={open} />
        <a href={soldSearchUrl(card)} target="_blank" rel="noreferrer" className={`${buttonSecondary} min-h-12`}>
          <Icon name="search" size={18} /> Check sold prices on eBay
        </a>
        <MarkSold card={card} others={others} />
      </div>
    </details>
  )
}

function CopyText({ label, text, what }: { label: string; text: string; what: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
      setTimeout(() => setState('idle'), 2000)
    } catch {
      setState('failed')
    }
  }
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h3 className={sectionTitle}>{label}</h3>
        <button type="button" aria-label={`Copy ${what}`} onClick={() => void copy()} className="min-h-11 px-1 text-sm font-medium text-accent-400">
          {state === 'copied' ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className="text-[15px] break-words whitespace-pre-line text-ink-100 select-text">{text}</p>
      {state === 'failed' && <p className="mt-1 text-xs text-amber-200">Couldn’t copy. Press and hold the text instead.</p>}
    </div>
  )
}

function SharePhotos({ card, title, enabled }: { card: Card; title: string; enabled: boolean }) {
  const paths = [card.front_image_path, card.back_image_path]
  // A "/" (3/5) isn't allowed in a file's name.
  const { data: files, error } = usePhotoFiles(paths, title.replace(/[\\/:*?"<>|#]+/g, '-'), enabled && paths.some(Boolean))
  if (!paths.some(Boolean)) return <p className="text-sm text-ink-400">This card has no photos yet.</p>
  return (
    <div className="flex flex-col gap-1">
      <button type="button" disabled={!files} onClick={() => void saveFiles(files!)} className={`${buttonSecondary} min-h-12`}>
        <Icon name="image" size={18} /> {files || error ? 'Share or save the photos' : 'Getting the photos…'}
      </button>
      {error && <p className="text-xs text-red-400">Couldn’t get the photos: {error.message}</p>}
    </div>
  )
}

/** Today where I am, not in UTC. */
function today(): string {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function MarkSold({ card, others }: { card: Card; others: number }) {
  const sell = useSellCard()
  const [asking, setAsking] = useState(false)
  const [price, setPrice] = useState('')
  const [date, setDate] = useState(today)
  const [problem, setProblem] = useState<string | null>(null)

  function save(e: FormEvent) {
    e.preventDefault()
    const typed = normalizeMoney(price)
    if (typed && !/^\d{1,8}(\.\d{1,2})?$/.test(typed)) return setProblem('Use an amount like 12.50')
    if (!date) return setProblem('Pick the date it sold')
    setProblem(null)
    sell.mutate(
      { card, sale: { sold_price: typed ? Number(typed) : null, sold_date: date } },
      {
        onSuccess: () => {
          setAsking(false)
          setPrice('')
          flashSaved()
        },
        onError: (err) => setProblem(`Not saved: ${err.message}`),
      },
    )
  }

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${buttonSecondary} min-h-12`}>
        <Icon name="check" size={18} /> Mark {card.quantity > 1 ? 'one copy ' : others > 0 ? 'this copy ' : ''}sold
      </button>
    )
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex min-w-0 flex-col gap-1 text-[13px] font-medium text-ink-400">
          Sold for ($)
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="e.g. 25" autoFocus className={inputClass} />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-[13px] font-medium text-ink-400">
          Date sold
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </label>
      </div>
      <p className="text-xs text-ink-500">
        {card.quantity > 1
          ? `One copy moves to your sold cards, without photos. You keep ${card.quantity - 1 + others}.`
          : others > 0
            ? `This copy and its photos move to your sold cards. You keep ${others}.`
            : 'It leaves your collection list and stays under the Sold filter.'}
      </p>
      {problem && <p className="text-xs text-red-400">{problem}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={sell.isPending} className={`${buttonPrimary} flex-1`}>
          {sell.isPending ? 'Saving…' : 'Mark sold'}
        </button>
        <button type="button" onClick={() => setAsking(false)} className={buttonSecondary}>
          Cancel
        </button>
      </div>
    </form>
  )
}
