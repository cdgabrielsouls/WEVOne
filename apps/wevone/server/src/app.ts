import cookieParser from 'cookie-parser'
import express from 'express'
import type { NextFunction, Request, Response } from 'express'
import { Prisma } from '@prisma/client'
import authRouter from './auth-routes.ts'
import billingRouter from './billing-routes.ts'
import mapRouter from './map-routes.ts'
import paymentsRouter, { paymongoWebhook } from './payment-routes.ts'
import announcementRouter from './announcement-routes.ts'
import concernRouter from './concern-routes.ts'
import adminRouter from './admin-routes.ts'
import { prisma } from './prisma.ts'

export const app = express()

app.disable('x-powered-by')
app.post(
  '/api/payments/paymongo-webhook',
  express.raw({ type: 'application/json', limit: '32kb' }),
  paymongoWebhook,
)
app.use(express.json({ limit: '32kb' }))
app.use(cookieParser())

app.get('/api/health', async (_request, response) => {
  await prisma.$queryRaw`SELECT 1`
  response.json({ status: 'ok' })
})

app.use('/api/auth', authRouter)
app.use('/api/billing', billingRouter)
app.use('/api/map', mapRouter)
app.use('/api/payments', paymentsRouter)
app.use('/api/announcements', announcementRouter)
app.use('/api/concerns', concernRouter)
app.use('/api/admin', adminRouter)

app.use((_request, response) => {
  response.status(404).json({ error: 'Endpoint not found.' })
})

app.use((
  error: unknown,
  _request: Request,
  response: Response,
  next: NextFunction,
) => {
  if (response.headersSent) {
    next(error)
    return
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    response.status(409).json({ error: 'An account or household with those details already exists.' })
    return
  }

  console.error(error)
  response.status(500).json({ error: 'An unexpected server error occurred.' })
})
