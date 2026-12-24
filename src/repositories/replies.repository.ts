export type ReplyRecord = {
  id: number;
  content: string;
  createdAt: Date;
  authorId: number;
  postId: number;
};

export type CreateReplyData = {
  content: string;
  authorId: number;
  postId: number;
};

export type ReplyWithAuthorRow = {
  id: number;
  content: string;
  createdAt: Date;
  authorId: number;
  authorName: string;
  postId: number;
};

export interface RepliesRepository {
  create(data: CreateReplyData): Promise<Omit<ReplyRecord, 'authorId' | 'postId'>>;
  findByIdAndPostId(replyId: number, postId: number): Promise<ReplyRecord | null>;
  listWithAuthorByPostId(postId: number): Promise<ReplyWithAuthorRow[]>;
  listWithAuthorByPostIds(postIds: number[]): Promise<Map<number, ReplyWithAuthorRow[]>>;
  delete(replyId: number): Promise<void>;
}
