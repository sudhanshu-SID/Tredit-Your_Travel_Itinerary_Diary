export const config = { api: { bodyParser: false, responseLimit: false } }

export default async function handler(req, res) {
  const { app } = await import('../../backend/src/server.js')
  app(req, res)
}
