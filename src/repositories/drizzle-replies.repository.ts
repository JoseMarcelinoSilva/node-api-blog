import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { replies } from '../db/schema.js';
import type { CreateReplyData, RepliesRepository } from './replies.repository.js';

export class DrizzleRepliesRepository implements RepliesRepository {
  async create(data: CreateReplyData) {
    const [reply] = await db
      .insert(replies)
      .values({
        content: data.content,
        authorId: data.authorId,
        postId: data.postId,
      })
      .returning({
        id: replies.id,
        content: replies.content,
        createdAt: replies.createdAt,
      });

    return reply;
  }

  async findByIdAndPostId(replyId: number, postId: number) {
    const existing = await db.query.replies.findFirst({
      where: and(eq(replies.id, replyId), eq(replies.postId, postId)),
    });

    return existing ?? null;
  }

  async delete(replyId: number): Promise<void> {
    await db.delete(replies).where(eq(replies.id, replyId));
  }
}
