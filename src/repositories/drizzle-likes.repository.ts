import { db } from '../db/index.js';
import { likes } from '../db/schema.js';
import type { CreateLikeData, LikesRepository } from './likes.repository.js';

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
}
