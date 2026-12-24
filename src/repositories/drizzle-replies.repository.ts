import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import { replies, users } from '../db/schema.js';
import type { CreateReplyData, RepliesRepository, ReplyWithAuthorRow } from './replies.repository.js';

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

  async listWithAuthorByPostId(postId: number): Promise<ReplyWithAuthorRow[]> {
    return db
      .select({
        id: replies.id,
        content: replies.content,
        createdAt: replies.createdAt,
        authorId: users.id,
        authorName: users.name,
        postId: replies.postId,
      })
      .from(replies)
      .innerJoin(users, eq(replies.authorId, users.id))
      .where(eq(replies.postId, postId))
      .orderBy(asc(replies.createdAt), asc(replies.id));
  }

  async listWithAuthorByPostIds(postIds: number[]): Promise<Map<number, ReplyWithAuthorRow[]>> {
    const repliesByPostId = new Map<number, ReplyWithAuthorRow[]>(postIds.map((postId) => [postId, []]));

    if (postIds.length === 0) {
      return repliesByPostId;
    }

    const rows = await db
      .select({
        id: replies.id,
        content: replies.content,
        createdAt: replies.createdAt,
        authorId: users.id,
        authorName: users.name,
        postId: replies.postId,
      })
      .from(replies)
      .innerJoin(users, eq(replies.authorId, users.id))
      .where(inArray(replies.postId, postIds))
      .orderBy(asc(replies.createdAt), asc(replies.id));

    for (const row of rows) {
      repliesByPostId.get(row.postId)?.push(row);
    }

    return repliesByPostId;
  }

  async delete(replyId: number): Promise<void> {
    await db.delete(replies).where(eq(replies.id, replyId));
  }
}
