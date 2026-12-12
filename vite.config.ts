import { defineConfig } from 'vite'
import basicSsl from '@vitejs/plugin-basic-ssl'

// Motion sensors only work over HTTPS, so the dev server uses a self-signed
// certificate and listens on the LAN so a phone can open it.
export default defineConfig({
  plugins: [basicSsl()],
  server: { host: true },
  preview: { host: true },
})
