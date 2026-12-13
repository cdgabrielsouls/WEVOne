import 'dotenv/config'
import { app } from './app.ts'
import { config } from './config.ts'
import { prisma } from './prisma.ts'
import { startDueDateReminderSchedule } from './reminder-service.ts'

const server = app.listen(config.PORT, '0.0.0.0', () => {
  console.log(`WEVOne API listening on port ${config.PORT}`)
})

startDueDateReminderSchedule()

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
