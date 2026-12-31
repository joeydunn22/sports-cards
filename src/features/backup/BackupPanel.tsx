import { useState } from 'react'
import { Icon } from '../../components/Icon'
import { buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import { NO_CARDS, useCards } from '../../hooks/useCards'
import { downloadPhoto } from '../../hooks/usePhotos'
import { useStorage } from '../../hooks/useStorage'
import { flashSaved } from '../../lib/feedback'
import { makeZip, type ZipEntry } from '../../lib/zip'
import type { Card } from '../../types/card'
import { cardsToCsv } from '../import-export/cardCsv'
import { planBackup, type BackupPhoto } from './backupPlan'
import { saveFile } from './saveFile'

const LAST_KEY = 'sports-cards:last-backup'
const AT_ONCE = 4

type Backup = { cards: Card[]; parts: BackupPhoto[][]; at: number; day: string }
type Step = { kind: 'working'; done: number } | { kind: 'ready'; file: File } | { kind: 'failed'; message: string }

function lastBackup(): string | null {
  try {
    return localStorage.getItem(LAST_KEY)
  } catch {
    return null
  }
}

/**
 * The whole collection with its photos, as ZIP files saved to this device: the one copy outside Supabase. Made a
 * part at a time, each saved with a tap, so a phone never holds more than one.
 */
export function BackupPanel() {
  const { data: cards = NO_CARDS } = useCards()
  const { data: storage } = useStorage()
  const [last, setLast] = useState(lastBackup)
  const [backup, setBackup] = useState<Backup | null>(null)
  const [step, setStep] = useState<Step | null>(null)
  const photos = cards.reduce((n, c) => n + (c.front_image_path ? 1 : 0) + (c.back_image_path ? 1 : 0), 0)

  async function prepare(b: Backup) {
    setBackup(b)
    setStep({ kind: 'working', done: 0 })
    try {
      const photosHere = b.parts[b.at]
      const entries: ZipEntry[] = b.at === 0 ? [{ name: 'cards.csv', data: new Blob([cardsToCsv(b.cards)]) }] : []
      const files: ZipEntry[] = []
      for (let i = 0; i < photosHere.length; i += AT_ONCE) {
        files.push(
          ...(await Promise.all(
            photosHere.slice(i, i + AT_ONCE).map(async (p) => ({ name: p.name, data: await downloadPhoto(p.path) })),
          )),
        )
        setStep({ kind: 'working', done: files.length })
      }
      const zip = await makeZip([...entries, ...files])
      const part = b.parts.length > 1 ? `-part-${b.at + 1}-of-${b.parts.length}` : ''
      setStep({ kind: 'ready', file: new File([zip], `sports-cards-backup-${b.day}${part}.zip`, { type: 'application/zip' }) })
    } catch (err) {
      setStep({ kind: 'failed', message: err instanceof Error ? err.message : 'unknown error' })
    }
  }

  function start() {
    const sizes = new Map(storage?.files.map((f) => [f.path, f.size]))
    void prepare({ cards, parts: planBackup(cards, sizes), at: 0, day: new Date().toISOString().slice(0, 10) })
  }

  async function save(b: Backup, file: File) {
    if (!(await saveFile(file))) return // closed the share sheet: the part is still here to save
    if (b.at + 1 < b.parts.length) return void prepare({ ...b, at: b.at + 1 })
    const now = new Date().toISOString()
    try {
      localStorage.setItem(LAST_KEY, now)
    } catch {
      // Only the date is lost.
    }
    setLast(now)
    setBackup(null)
    setStep(null)
    flashSaved()
  }

  const part = backup && backup.parts.length > 1 ? ` part ${backup.at + 1} of ${backup.parts.length}` : ' the backup'
  return (
    <section className={`${panel} flex flex-col gap-3 p-4`}>
      <h2 className="text-lg font-semibold">Back up everything</h2>
      <p className="text-sm text-ink-400">
        Saves all {cards.length.toLocaleString()} cards and their {photos.toLocaleString()} photos to this device, as ZIP
        files. Keep them somewhere safe, like iCloud Drive. The spreadsheet inside can be imported again below; photos
        would have to be put back by hand. Cards still in the inbox aren’t included.
      </p>
      <p className={`text-sm ${last ? 'text-ink-500' : 'text-amber-300'}`}>
        {last ? `Last backup on this device: ${new Date(last).toLocaleDateString()}` : 'Not backed up on this device yet.'}
      </p>
      {!backup || !step ? (
        <button type="button" disabled={cards.length === 0} onClick={start} className={`${buttonPrimary} self-start`}>
          <Icon name="download" size={18} /> Back up everything
        </button>
      ) : step.kind === 'working' ? (
        <p className="text-sm text-accent-200" role="status">
          Getting{part} ready: {step.done} of {backup.parts[backup.at].length} photos. Keep this screen open.
        </p>
      ) : step.kind === 'ready' ? (
        <button type="button" onClick={() => void save(backup, step.file)} className={`${buttonPrimary} self-start`}>
          <Icon name="download" size={18} /> Save{part}
        </button>
      ) : (
        <>
          <p className="text-sm text-red-300">Couldn’t finish{part}: {step.message}</p>
          <button type="button" onClick={() => void prepare(backup)} className={`${buttonSecondary} self-start`}>
            Try{part} again
          </button>
        </>
      )}
    </section>
  )
}
