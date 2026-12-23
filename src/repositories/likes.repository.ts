export type CreateLikeData = {
  userId: number;
  postId: number;
};

export type DeleteLikeData = {
  userId: number;
  postId: number;
};

export interface LikesRepository {
  createIfAbsent(data: CreateLikeData): Promise<void>;
  deleteByUserAndPost(data: DeleteLikeData): Promise<void>;
  countPostsId(postId: number): Promise<number>;
  countByPostIds(postIds: number[]): Promise<Map<number, number>>;
  exists(userId: number, postId: number): Promise<boolean>;
}
