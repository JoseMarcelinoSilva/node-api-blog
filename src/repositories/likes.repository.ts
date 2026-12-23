export type CreateLikeData = {
  userId: number;
  postId: number;
};

export interface LikesRepository {
  createIfAbsent(data: CreateLikeData): Promise<void>;
}
