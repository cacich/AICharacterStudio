import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { mockGalleries, mockGalleryImage, type GalleryKind } from './mock/galleries.ts'

// 專案沒有安裝 Node 型別，只宣告這裡用到的請求欄位
interface MockRequest {
  url?: string
  method?: string
  on(event: 'data' | 'end', listener: (chunk?: unknown) => void): void
}

/** 預覽模式沒有後端：動作與服飾圖庫改由開發伺服器回應假目錄與示意圖。只在 `vite` 開發時生效。 */
function galleryMock(): Plugin {
  return {
    name: 'preview-gallery-mock',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req: MockRequest, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
          const svg = mockGalleryImage(decodeURIComponent(url.pathname.slice('/files/'.length)))
          if (!svg) return next()
          res.setHeader('Content-Type', 'image/svg+xml')
          res.setHeader('Cache-Control', 'max-age=3600')
          return res.end(svg)
        }
        if (req.method !== 'POST' || url.pathname !== '/api/desktop') return next()
        let body = ''
        req.on('data', (chunk) => (body += String(chunk)))
        req.on('end', () => {
          let payload: { op?: string; kind?: GalleryKind } = {}
          try {
            payload = JSON.parse(body)
          } catch {
            /* 不是 JSON 時照一般請求處理 */
          }
          if (payload.op === 'referenceGallery' && payload.kind && payload.kind in mockGalleries) {
            res.setHeader('Content-Type', 'application/json')
            return res.end(JSON.stringify({ result: mockGalleries[payload.kind] }))
          }
          if (payload.op === 'referenceGalleryImport') {
            res.statusCode = 400
            return res.end('預覽模式不會匯入或下載圖片')
          }
          res.statusCode = 404
          res.end()
        })
      })
    },
  }
}

function packagedEntry(mode: string): Plugin {
  return {
    name: 'desktop-entry',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html']
      if (html?.type !== 'asset') return
      if (mode === 'prototype') {
        html.fileName = 'prototype.html'
      } else {
        // The desktop host and preview tools also open index.html outside /desktop/.
        const redirect = "<script>if(!location.pathname.startsWith('/desktop/'))location.replace('./prototype.html'+location.search+location.hash)</script>"
        html.source = String(html.source).replace('<head>', '<head>' + redirect)
      }
    },
  }
}

export default defineConfig(({mode}) => ({
  base: './',
  plugins: [vue(), galleryMock(), packagedEntry(mode)],
  resolve: { dedupe: ['vue'] },
  server: { port: 5173, strictPort: true },
}))
