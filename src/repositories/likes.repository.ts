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
}
