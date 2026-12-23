import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { likes } from '../db/schema.js';
import type { CreateLikeData, DeleteLikeData, LikesRepository } from './likes.repository.js';

export class DrizzleLikesRepository implements LikesRepository {
  async createIfAbsent(data: CreateLikeData): Promise<void> {
    await db
      .insert(likes)
      .values({
        userId: data.userId,
        postId: data.postId,
      })
      .onConflictDoNothing();
  }

  async deleteByUserAndPost(data: DeleteLikeData): Promise<void> {
    await db
      .delete(likes)
      .where(and(eq(likes.userId, data.userId), eq(likes.postId, data.postId)));
  }
}
