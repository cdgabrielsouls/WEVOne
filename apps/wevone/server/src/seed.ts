import 'dotenv/config'
import bcrypt from 'bcryptjs'
import {
  AnnouncementCategory,
  BillStatus,
  PaymentMethod,
  PaymentStatus,
  PrismaClient,
} from '@prisma/client'
import { createActivationCode, hashActivationCode } from './security.ts'

const prisma = new PrismaClient()
const seedCount = Number(process.env.SEED_COUNT ?? 30)
const passwords = {
  admin: process.env.SEED_ADMIN_PASSWORD,
  staff: process.env.SEED_STAFF_PASSWORD,
  resident: process.env.SEED_RESIDENT_PASSWORD,
}

const firstNames = [
  'Andrea', 'Antonio', 'Beatriz', 'Carlo', 'Clarissa', 'Daniel', 'Elena',
  'Emilio', 'Faith', 'Gabriel', 'Hannah', 'Isabella', 'Joaquin', 'Josefina',
  'Lorenzo', 'Maria', 'Miguel', 'Nina', 'Paolo', 'Rafael', 'Sofia', 'Teresa',
]
const lastNames = [
  'Aguilar', 'Bautista', 'Castillo', 'Dela Cruz', 'Evangelista', 'Flores',
  'Garcia', 'Hernandez', 'Ignacio', 'Lazaro', 'Mendoza', 'Navarro', 'Ocampo',
  'Reyes', 'Santos', 'Torres',
]

function assertSeedConfiguration() {
  if (!Number.isInteger(seedCount) || seedCount < 1 || seedCount > 150) {
    throw new Error('SEED_COUNT must be an integer from 1 to 150.')
  }
  for (const [role, password] of Object.entries(passwords)) {
    if (!password || password.length < 10) {
      throw new Error(`SEED_${role.toUpperCase()}_PASSWORD must be set and at least 10 characters long.`)
    }
  }
}

function formatMonth(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function billingMonth(offset: number) {
  return new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + offset, 1))
}

function dueDate(month: Date) {
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 15))
}

function sampleName(index: number) {
  return `${firstNames[index % firstNames.length]} ${lastNames[Math.floor(index / firstNames.length) % lastNames.length]}`
}

function statusForMonth(monthOffset: number, householdIndex: number): BillStatus {
  if (monthOffset === 0) {
    if (householdIndex === 0) return BillStatus.UNPAID
    return householdIndex % 4 === 0 ? BillStatus.PAID : BillStatus.UNPAID
  }
  if (monthOffset === -1) {
    return householdIndex % 2 === 0 ? BillStatus.PAID : BillStatus.OVERDUE
  }
  return householdIndex % 4 === 0 ? BillStatus.PAID : BillStatus.OVERDUE
}

async function seed() {
  assertSeedConfiguration()

  const [adminPasswordHash, staffPasswordHash, residentPasswordHash] = await Promise.all([
    bcrypt.hash(passwords.admin!, 12),
    bcrypt.hash(passwords.staff!, 12),
    bcrypt.hash(passwords.resident!, 12),
  ])
  const admin = await prisma.user.upsert({
    where: { email: 'admin@wevone.local' },
    update: {
      fullName: 'WEVOne Primary Admin',
      role: 'ADMIN',
      passwordHash: adminPasswordHash,
      isActive: true,
      mustChangePassword: false,
    },
    create: {
      fullName: 'WEVOne Primary Admin',
      email: 'admin@wevone.local',
      role: 'ADMIN',
      passwordHash: adminPasswordHash,
    },
  })

  for (const [index, staff] of [
    { email: 'staff1@wevone.local', name: 'Maria Santos' },
    { email: 'staff2@wevone.local', name: 'Jose Reyes' },
  ].entries()) {
    await prisma.user.upsert({
      where: { email: staff.email },
      update: {
        fullName: staff.name,
        role: 'STAFF',
        passwordHash: staffPasswordHash,
        isActive: true,
        mustChangePassword: false,
      },
      create: {
        email: staff.email,
        fullName: staff.name,
        role: 'STAFF',
        passwordHash: staffPasswordHash,
      },
    })
    console.log(`Seeded staff ${index + 1}: ${staff.email}`)
  }

  const rates = [
    { name: 'Association Dues', defaultAmountCentavos: 50000, isMetered: false },
  ]
  const itemTypes = new Map<string, string>()
  for (const rate of rates) {
    const item = await prisma.billItemType.upsert({
      where: { name: rate.name },
      update: rate,
      create: rate,
    })
    itemTypes.set(item.name, item.id)
  }

  const activationCodes: Array<{ houseNumber: string; code: string }> = []
  const households = []
  for (let index = 0; index < seedCount; index += 1) {
    const blockNumber = Math.floor(index / 10) + 1
    const lotNumber = (index % 10) + 1
    const houseNumber = `Block ${blockNumber} Lot ${lotNumber}`
    const residentNumber = String(index + 1).padStart(2, '0')
    const residentEmail = `resident${residentNumber}@example.test`
    const isDemoResident = index === 0
    const user = await prisma.user.upsert({
      where: { email: residentEmail },
      update: {
        fullName: sampleName(index),
        role: 'RESIDENT',
        phone: `+63917${String(index + 1).padStart(7, '0')}`,
        passwordHash: residentPasswordHash,
        isActive: isDemoResident,
        mustChangePassword: isDemoResident,
      },
      create: {
        fullName: sampleName(index),
        email: residentEmail,
        phone: `+63917${String(index + 1).padStart(7, '0')}`,
        role: 'RESIDENT',
        passwordHash: residentPasswordHash,
        isActive: isDemoResident,
        mustChangePassword: isDemoResident,
      },
    })
    const household = await prisma.household.upsert({
      where: { houseNumber },
      update: {
        block: `Block ${blockNumber}`,
        lot: `Lot ${lotNumber}`,
        residentId: user.id,
      },
      create: {
        block: `Block ${blockNumber}`,
        lot: `Lot ${lotNumber}`,
        houseNumber,
        residentId: user.id,
      },
    })
    households.push(household)

    if (isDemoResident) {
      await prisma.activationCode.deleteMany({ where: { userId: user.id } })
    } else {
      const code = createActivationCode()
      await prisma.activationCode.upsert({
        where: { userId: user.id },
        update: {
          codeHash: hashActivationCode(code),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          usedAt: null,
        },
        create: {
          userId: user.id,
          codeHash: hashActivationCode(code),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      })
      activationCodes.push({ houseNumber, code })
    }

    const row = Math.floor(index / 10)
    const column = index % 10
    await prisma.mapMarker.upsert({
      where: { householdId: household.id },
      update: {
        label: houseNumber,
        latitude: 14.3357352 + row * 0.001,
        longitude: 120.9297616 + column * 0.0009,
      },
      create: {
        householdId: household.id,
        label: houseNumber,
        latitude: 14.3357352 + row * 0.001,
        longitude: 120.9297616 + column * 0.0009,
      },
    })

    for (const offset of [-2, -1, 0]) {
      const month = billingMonth(offset)
      const monthLabel = formatMonth(month)
      const totalCentavos = rates[0].defaultAmountCentavos
      const status = statusForMonth(offset, index)
      const bill = await prisma.bill.upsert({
        where: {
          householdId_billingMonth: {
            householdId: household.id,
            billingMonth: monthLabel,
          },
        },
        update: { dueDate: dueDate(month), totalCentavos, status },
        create: {
          householdId: household.id,
          billingMonth: monthLabel,
          dueDate: dueDate(month),
          totalCentavos,
          status,
        },
      })
      await prisma.billLine.deleteMany({ where: { billId: bill.id } })
      await prisma.billLine.createMany({
        data: rates.map((rate) => ({
          billId: bill.id,
          itemTypeId: itemTypes.get(rate.name)!,
          description: 'Monthly HOA dues',
          quantity: 1,
          unitPriceCentavos: rate.defaultAmountCentavos,
          amountCentavos: rate.defaultAmountCentavos,
        })),
      })

      const receiptNumber = `SAMPLE-${monthLabel.replace('-', '')}-${residentNumber}`
      if (status === BillStatus.PAID) {
        await prisma.payment.upsert({
          where: { receiptNumber },
          update: {
            billId: bill.id,
            amountCentavos: totalCentavos,
            method: PaymentMethod.CASH,
            provider: 'WEVOne sample seed',
            status: PaymentStatus.SUCCEEDED,
            paidAt: dueDate(month),
          },
          create: {
            billId: bill.id,
            amountCentavos: totalCentavos,
            method: PaymentMethod.CASH,
            provider: 'WEVOne sample seed',
            receiptNumber,
            status: PaymentStatus.SUCCEEDED,
            paidAt: dueDate(month),
          },
        })
      } else {
        await prisma.payment.deleteMany({
          where: { billId: bill.id, provider: 'WEVOne sample seed' },
        })
      }
    }
  }

  const sampleAnnouncements = [
    {
      slug: 'sample-water-service-notice',
      title: 'SAMPLE: Water service notice',
      body: 'Sample announcement for development only. Replace this notice with an update from the HOA before sharing with residents.',
      category: AnnouncementCategory.MAINTENANCE,
      isPinned: true,
    },
    {
      slug: 'sample-community-cleanup',
      title: 'SAMPLE: Community clean-up',
      body: 'Sample event announcement for development only. No real date or event is being announced.',
      category: AnnouncementCategory.EVENT,
      isPinned: false,
    },
    {
      slug: 'sample-dues-reminder',
      title: 'SAMPLE: Monthly dues reminder',
      body: 'Sample payment reminder for development only. Check your resident bill page for actual account information.',
      category: AnnouncementCategory.PAYMENT_REMINDER,
      isPinned: false,
    },
    {
      slug: 'sample-safety-reminder',
      title: 'SAMPLE: Village safety reminder',
      body: 'Sample general notice for development only. Contact the HOA for current community guidance.',
      category: AnnouncementCategory.GENERAL,
      isPinned: false,
    },
    {
      slug: 'sample-holiday-hours',
      title: 'SAMPLE: HOA office hours',
      body: 'Sample office-hours notice for development only. Confirm operating hours with the HOA before visiting.',
      category: AnnouncementCategory.GENERAL,
      isPinned: false,
    },
  ]
  for (const announcement of sampleAnnouncements) {
    await prisma.announcement.upsert({
      where: { slug: announcement.slug },
      update: { ...announcement, createdById: admin.id },
      create: { ...announcement, createdById: admin.id },
    })
  }

  const demoResident = await prisma.user.findUniqueOrThrow({
    where: { email: 'resident01@example.test' },
  })
  const sampleNotifications = [
    {
      title: 'Welcome to WEVOne',
      message: 'This is a sample notification. Your account is ready to explore the local demo.',
      type: 'WELCOME',
    },
    {
      title: 'Your sample bill is available',
      message: 'This sample notice is for development only and does not reflect an actual amount due.',
      type: 'BILL_AVAILABLE',
    },
    {
      title: 'Community announcements preview',
      message: 'Sample announcements are clearly marked and should be replaced before launch.',
      type: 'ANNOUNCEMENT',
    },
  ]
  for (const notification of sampleNotifications) {
    await prisma.notification.upsert({
      where: {
        userId_title: { userId: demoResident.id, title: notification.title },
      },
      update: notification,
      create: { userId: demoResident.id, ...notification },
    })
  }

  console.log('\nWEVOne local demo credentials')
  console.log(`Admin:    admin@wevone.local / ${passwords.admin}`)
  console.log(`Staff:    staff1@wevone.local / ${passwords.staff}`)
  console.log(`Resident: resident01@example.test / ${passwords.resident} (change password after sign-in)`)
  console.log('\nOne-time activation codes for sample residents:')
  for (const activation of activationCodes) {
    console.log(`${activation.houseNumber}: ${activation.code}`)
  }
  console.log(`\nSeeded ${households.length} sample households and 3 months of sample bills.`)
}

seed()
  .catch((error: unknown) => {
    console.error('WEVOne seed failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
