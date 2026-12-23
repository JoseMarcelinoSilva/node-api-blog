import { AppError } from '../../errors/app-error.js';
import type { LikesRepository } from '../../repositories/likes.repository.js';
import { PostsRepository } from '../../repositories/posts.repository.js';

type GetPostInput = {
  postId: number;
  userId?: number;
};

export class GetPostUseCase {
  constructor(
    private readonly postsRepository: PostsRepository,
    private readonly likesRepository: LikesRepository,
  ) {}

  async execute({ postId, userId }: GetPostInput) {
    const row = await this.postsRepository.findWithAuthorById(postId);

    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'Post not found');
    }

    const likesCount = await this.likesRepository.countPostsId(postId);

    if (userId === undefined) {
      return {
        ...row,
        likesCount,
      };
    }

    const likedByMe = await this.likesRepository.exists(userId, postId);

    return {
      ...row,
      likesCount,
      likedByMe,
    };
  }
}
