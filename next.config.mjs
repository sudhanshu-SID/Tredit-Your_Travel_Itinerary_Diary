import { createRequire } from 'node:module'

export default {
  outputFileTracingRoot: process.cwd(),
  adapterPath: createRequire(import.meta.url).resolve('@aws-amplifygen3/adapter-nextjs'),
  poweredByHeader: false,
  serverExternalPackages: ['pg', 'cloudinary', 'express'],
}
