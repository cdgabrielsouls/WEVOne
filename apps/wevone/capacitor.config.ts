
import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.wevone.app',
  appName: 'WEVOne',
  webDir: 'dist',
  server: {
    url: 'https://wevone.vercel.app',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
}

export default config
