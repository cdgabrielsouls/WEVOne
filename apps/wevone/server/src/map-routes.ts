import { Router } from 'express'
import { z } from 'zod'
import {
  optionalAuth,
  requireAuth,
  requirePasswordUpdated,
  requireRole,
} from './auth-middleware.ts'
import { prisma } from './prisma.ts'

const router = Router()
const searchSchema = z.object({
  q: z.string().trim().max(80).optional(),
})
const markerSchema = z.object({
  label: z.string().trim().min(1).max(80),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
})

router.get('/markers', optionalAuth, requirePasswordUpdated, async (request, response) => {
  const parsed = searchSchema.safeParse(request.query)
  if (!parsed.success) {
    response.status(400).json({ error: 'Search text must be 80 characters or fewer.' })
    return
  }

  const search = parsed.data.q
  const isAdmin = request.authUser?.role === 'ADMIN'
  const markers = await prisma.mapMarker.findMany({
    where: {
      ...(isAdmin ? {
        household: {
          resident: { isActive: true, role: 'RESIDENT' },
        },
      } : {}),
      ...(search ? {
        OR: [
          { label: { contains: search } },
          { household: { houseNumber: { contains: search } } },
        ],
      } : {}),
    },
    orderBy: { label: 'asc' },
    select: {
      id: true,
      householdId: true,
      label: true,
      latitude: true,
      longitude: true,
      household: {
        select: {
          houseNumber: true,
          residentId: true,
          resident: { select: { fullName: true, email: true, phone: true } },
          bills: {
            orderBy: { billingMonth: 'desc' },
            take: 1,
            select: { status: true },
          },
        },
      },
    },
  })

  response.json({
    markers: markers.map((marker) => {
      const publicMarker = {
        id: marker.id,
        label: isAdmin ? marker.label : marker.household.houseNumber,
        houseNumber: marker.household.houseNumber,
        latitude: marker.latitude,
        longitude: marker.longitude,
        isOwnHouse: request.authUser?.role === 'RESIDENT'
          && marker.household.residentId === request.authUser.id,
      }

      if (!isAdmin) return publicMarker

      return {
        ...publicMarker,
        householdId: marker.householdId,
        ownerName: marker.household.resident?.fullName ?? null,
        ownerEmail: marker.household.resident?.email ?? null,
        ownerPhone: marker.household.resident?.phone ?? null,
        paymentStatus: marker.household.bills[0]?.status ?? 'NO_BILL',
      }
    }),
  })
})

router.get(
  '/households',
  requireAuth,
  requirePasswordUpdated,
  requireRole('ADMIN'),
  async (_request, response) => {
    const households = await prisma.household.findMany({
      where: {
        resident: {
          isActive: true,
          role: 'RESIDENT',
        },
      },
      orderBy: { houseNumber: 'asc' },
      select: {
        id: true,
        houseNumber: true,
        resident: {
          select: { fullName: true, email: true, phone: true },
        },
        mapMarker: {
          select: {
            label: true,
            latitude: true,
            longitude: true,
          },
        },
      },
    })
    response.json({ households })
  },
)

router.put(
  '/markers/:householdId',
  requireAuth,
  requirePasswordUpdated,
  requireRole('ADMIN'),
  async (request, response) => {
    const parsed = markerSchema.safeParse(request.body)
    if (!parsed.success) {
      response.status(400).json({ error: 'Enter a label and valid map coordinates.' })
      return
    }

    const householdId = request.params.householdId
    if (typeof householdId !== 'string' || householdId.length === 0) {
      response.status(404).json({ error: 'Household not found.' })
      return
    }

    const household = await prisma.household.findUnique({
      where: { id: householdId },
      select: { id: true },
    })
    if (!household) {
      response.status(404).json({ error: 'Household not found.' })
      return
    }

    const adminId = request.authUser?.id
    if (!adminId) {
      response.status(401).json({ error: 'Authentication required.' })
      return
    }

    const marker = await prisma.$transaction(async (transaction) => {
      const savedMarker = await transaction.mapMarker.upsert({
        where: { householdId },
        create: { householdId, ...parsed.data },
        update: parsed.data,
      })
      await transaction.auditLog.create({
        data: {
          userId: adminId,
          action: 'MAP_MARKER_SAVED',
          entity: 'MapMarker',
          entityId: savedMarker.id,
        },
      })
      return savedMarker
    })

    response.json({ marker })
  },
)

router.delete(
  '/markers/:householdId',
  requireAuth,
  requirePasswordUpdated,
  requireRole('ADMIN'),
  async (request, response) => {
    const householdId = request.params.householdId
    if (typeof householdId !== 'string' || householdId.length === 0) {
      response.status(404).json({ error: 'Map marker not found.' })
      return
    }

    const marker = await prisma.mapMarker.findUnique({ where: { householdId } })
    if (!marker) {
      response.status(404).json({ error: 'Map marker not found.' })
      return
    }

    const adminId = request.authUser?.id
    if (!adminId) {
      response.status(401).json({ error: 'Authentication required.' })
      return
    }

    await prisma.$transaction([
      prisma.mapMarker.delete({ where: { id: marker.id } }),
      prisma.auditLog.create({
        data: {
          userId: adminId,
          action: 'MAP_MARKER_DELETED',
          entity: 'MapMarker',
          entityId: marker.id,
        },
      }),
    ])
    response.status(204).end()
  },
)

export default router
