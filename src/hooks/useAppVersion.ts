import { useQuery } from '@tanstack/react-query'

export const CURRENT_BUILD = __BUILD__

/**
 * The build that's live on GitHub Pages, read from version.json (never cached), so the app can say when
 * it's running an older one. Only in production builds: the dev server has no version.json.
 */
export function useAppVersion() {
  const { data: latest } = useQuery({
    queryKey: ['app-version'],
    queryFn: async (): Promise<typeof CURRENT_BUILD> => {
      const res = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`version.json: ${res.status}`)
      return res.json()
    },
    enabled: import.meta.env.PROD,
    // Checked on opening, on coming back to the app, and now and then while it stays open.
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  })
  const outdated = latest?.version != null && CURRENT_BUILD.version != null && latest.version > CURRENT_BUILD.version
  return { current: CURRENT_BUILD, latest, outdated }
}

/** Longest wait for the new version to download and take over. */
const INSTALL_LIMIT_MS = 30_000

/** Resolves once a service worker being installed has taken over, has failed, or takes too long. */
function settled(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, INSTALL_LIMIT_MS)
    const check = () => {
      if (worker.state !== 'activated' && worker.state !== 'redundant') return
      clearTimeout(timer)
      resolve()
    }
    worker.addEventListener('statechange', check)
    check()
  })
}

/** Downloads the newest deploy in the background. True when a reload would now start a different version. */
export async function fetchUpdate(): Promise<boolean> {
  const registration = await navigator.serviceWorker?.getRegistration()
  await registration?.update()
  const incoming = registration?.installing ?? registration?.waiting
  if (incoming) await settled(incoming)
  // What a reload would load: the page the service worker has, whose script is named after its contents.
  const page = await (await fetch(`${import.meta.env.BASE_URL}index.html`)).text()
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src')
  return page.includes('<script') && running != null && !page.includes(running)
}

/** The Update button: gets the newest deploy, then reloads whatever came of it. */
export async function updateApp() {
  try {
    await fetchUpdate()
  } finally {
    window.location.reload()
  }
}
