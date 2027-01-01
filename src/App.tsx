import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { AuthProvider } from './features/auth/AuthProvider'
import { RequireAuth } from './features/auth/RequireAuth'
import { CardDetailPage } from './features/cards/CardDetailPage'
import { CollectionPage } from './features/cards/CollectionPage'
import { DescribePage } from './features/cards/DescribePage'
import { EditCardPage } from './features/cards/EditCardPage'
import { NewCardPage } from './features/cards/NewCardPage'
import { NewPhotoPage } from './features/cards/NewPhotoPage'
import { PhotoEditorPage } from './features/cards/PhotoEditorPage'
import { MorePage } from './features/more/MorePage'
import { TouchUpPage } from './features/photos/TouchUpPage'
import { BulkPage } from './features/scan/BulkPage'
import { CapturePage } from './features/scan/CapturePage'
import { RapidReviewPage } from './features/scan/RapidReviewPage'
import { ReviewSheetPage } from './features/scan/ReviewSheetPage'
import { NewScanPhotoPage } from './features/scan/NewScanPhotoPage'
import { ReviewScanPage } from './features/scan/ReviewScanPage'
import { ScanPage } from './features/scan/ScanPage'
import { SetDetailPage } from './features/sets/SetDetailPage'
import { SetsPage } from './features/sets/SetsPage'
import { ValuePage } from './features/value/ValuePage'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <HashRouter>
          <RequireAuth>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<CollectionPage />} />
                <Route path="/cards/new" element={<NewCardPage />} />
                <Route path="/cards/describe" element={<DescribePage />} />
                <Route path="/cards/describe/:id" element={<DescribePage />} />
                <Route path="/cards/:id" element={<CardDetailPage />} />
                <Route path="/cards/:id/edit" element={<EditCardPage />} />
                <Route path="/cards/:id/photo/:side" element={<PhotoEditorPage />} />
                <Route path="/cards/:id/photo/:side/new" element={<NewPhotoPage />} />
                <Route path="/scan" element={<ScanPage />} />
                <Route path="/scan/new" element={<CapturePage />} />
                <Route path="/scan/bulk" element={<BulkPage />} />
                <Route path="/scan/review" element={<RapidReviewPage />} />
                <Route path="/scan/sheet" element={<ReviewSheetPage />} />
                <Route path="/scan/:id" element={<ReviewScanPage />} />
                <Route path="/scan/:id/photo/:side/new" element={<NewScanPhotoPage />} />
                <Route path="/more" element={<MorePage />} />
                <Route path="/photos/touch-up" element={<TouchUpPage />} />
                <Route path="/value" element={<ValuePage />} />
                <Route path="/sets" element={<SetsPage />} />
                <Route path="/sets/:year/:set" element={<SetDetailPage />} />
                <Route path="/import-export" element={<Navigate to="/more" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </RequireAuth>
        </HashRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
