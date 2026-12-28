import { cp } from 'node:fs/promises'

await cp('frontend/dist', 'public', { recursive: true })
