import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import type { Role } from '@prisma/client'
import { authCookieName, config } from './config.ts'
import { prisma } from './prisma.ts'

export interface AuthenticatedUser {
  id: string
  role: Role
  fullName: string
  email: string | null
  phone: string | null
  mustChangePassword: boolean
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser
    }
  }
}

export async function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  const token = request.cookies?.[authCookieName]
  if (!token || typeof token !== 'string') {
    response.status(401).json({ error: 'Authentication required.' })
    return
  }

  try {
    const payload = jwt.verify(token, config.JWT_SECRET)
    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      response.status(401).json({ error: 'Authentication required.' })
      return
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        fullName: true,
        email: true,
        phone: true,
        isActive: true,
        mustChangePassword: true,
      },
    })

    if (!user || !user.isActive) {
      response.status(401).json({ error: 'Authentication required.' })
      return
    }

    request.authUser = user
    next()
  } catch (error) {
    if (
      error instanceof Error
      && ['JsonWebTokenError', 'NotBeforeError', 'TokenExpiredError'].includes(error.name)
    ) {
      response.status(401).json({ error: 'Your session has expired. Please sign in again.' })
      return
    }
    next(error)
  }
}

export async function optionalAuth(
  request: Request,
  _response: Response,
  next: NextFunction,
) {
  const token = request.cookies?.[authCookieName]
  if (!token || typeof token !== 'string') {
    next()
    return
  }

  try {
    const payload = jwt.verify(token, config.JWT_SECRET)
    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      next()
      return
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        fullName: true,
        email: true,
        phone: true,
        isActive: true,
        mustChangePassword: true,
      },
    })

    if (user?.isActive) request.authUser = user
    next()
  } catch (error) {
    if (
      error instanceof Error
      && ['JsonWebTokenError', 'NotBeforeError', 'TokenExpiredError'].includes(error.name)
    ) {
      next()
      return
    }
    next(error)
  }
}

export function requireRole(...roles: Role[]) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (!request.authUser) {
      response.status(401).json({ error: 'Authentication required.' })
      return
    }
    if (!roles.includes(request.authUser.role)) {
      response.status(403).json({ error: 'You do not have permission to access this resource.' })
      return
    }
    next()
  }
}

export function requirePasswordUpdated(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  if (request.authUser?.mustChangePassword) {
    response.status(403).json({ error: 'Change your temporary password before continuing.' })
    return
  }
  next()
}
