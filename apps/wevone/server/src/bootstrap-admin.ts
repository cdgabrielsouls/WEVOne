import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from './prisma.ts'

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  fullName: z.string().trim().min(2).max(100),
  password: z.string().min(10).max(128),
}).safeParse({
  email: process.env.BOOTSTRAP_ADMIN_EMAIL,
  fullName: process.env.BOOTSTRAP_ADMIN_NAME,
  password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
})

async function createInitialAdmin() {
  if (!credentials.success) {
    throw new Error('Set valid BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME, and BOOTSTRAP_ADMIN_PASSWORD values.')
  }

  const { email, fullName, password } = credentials.data
  await prisma.$transaction(async (transaction) => {
    const admin = await transaction.user.findFirst({
      where: { role: 'ADMIN' },
      select: { id: true },
    })
    if (admin) {
      throw new Error('An administrator already exists. The bootstrap command will not modify accounts.')
    }

    const existingUser = await transaction.user.findUnique({
      where: { email },
      select: { id: true },
    })
    if (existingUser) {
      throw new Error('That email is already in use. The bootstrap command will not modify accounts.')
    }

    await transaction.user.create({
      data: {
        email,
        fullName,
        passwordHash: await bcrypt.hash(password, 12),
        role: 'ADMIN',
        isActive: true,
        mustChangePassword: false,
      },
    })
  })

  console.log('Initial administrator account created.')
}

try {
  await createInitialAdmin()
} finally {
  await prisma.$disconnect()
}
