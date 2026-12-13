import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from './prisma.ts'

const bootstrapEnvironment = {
  admin: {
    email: process.env.BOOTSTRAP_ADMIN_EMAIL,
    fullName: process.env.BOOTSTRAP_ADMIN_NAME,
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  },
  staff: {
    email: process.env.BOOTSTRAP_STAFF_EMAIL,
    fullName: process.env.BOOTSTRAP_STAFF_NAME,
    password: process.env.BOOTSTRAP_STAFF_PASSWORD,
  },
}

const accountCredentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  fullName: z.string().trim().min(2).max(100),
  password: z.string().min(10).max(128),
})

async function ensureBootstrapAccount(role: 'ADMIN' | 'STAFF', values: typeof bootstrapEnvironment.admin) {
  if (!Object.values(values).some(Boolean)) return 'not-configured'

  const credentials = accountCredentialsSchema.safeParse(values)
  if (!credentials.success) {
    throw new Error(`Set valid BOOTSTRAP_${role}_EMAIL, BOOTSTRAP_${role}_NAME, and BOOTSTRAP_${role}_PASSWORD values.`)
  }

  const { email, fullName, password } = credentials.data
  const result = await prisma.$transaction(async (transaction) => {
    const existingUser = await transaction.user.findUnique({
      where: { email },
      select: { id: true, role: true },
    })
    if (existingUser) {
      if (existingUser.role === role) return 'exists'
      throw new Error(`The bootstrap ${role.toLowerCase()} email is already assigned to a ${existingUser.role.toLowerCase()} account.`)
    }

    await transaction.user.create({
      data: {
        email,
        fullName,
        passwordHash: await bcrypt.hash(password, 12),
        role,
        isActive: true,
        mustChangePassword: role === 'STAFF',
      },
    })
    return 'created'
  })

  return result
}

async function createInitialAccounts() {
  const adminResult = await ensureBootstrapAccount('ADMIN', bootstrapEnvironment.admin)
  const staffConfigured = Object.values(bootstrapEnvironment.staff).some(Boolean)
  if (staffConfigured && adminResult === 'not-configured') {
    const adminExists = await prisma.user.findFirst({
      where: { role: 'ADMIN' },
      select: { id: true },
    })
    if (!adminExists) {
      throw new Error('Configure BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME, and BOOTSTRAP_ADMIN_PASSWORD before bootstrapping staff.')
    }
  }

  const staffResult = await ensureBootstrapAccount('STAFF', bootstrapEnvironment.staff)
  console.log(`Initial admin account ${adminResult}; initial staff account ${staffResult}.`)
}

try {
  await createInitialAccounts()
} finally {
  await prisma.$disconnect()
}
