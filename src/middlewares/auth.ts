import { eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { AppError } from '../errors/app-error.js';

const BEARER_PATTERN = /^Bearer\s+(\S.*)$/i;

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;

  if (!header) {
    throw new AppError(401, 'UNAUTHORIZED', 'Unauthorized');
  }

  const match = header.match(BEARER_PATTERN);
  const token = match?.[1]?.trim();

  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Unauthorized');
  }

  const user = await db.query.users.findFirst({
    where: eq(users.token, token),
    columns: {
      id: true,
      name: true,
      email: true,
    },
  });

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Unauthorized');
  }

  req.user = user;
  next();
}
