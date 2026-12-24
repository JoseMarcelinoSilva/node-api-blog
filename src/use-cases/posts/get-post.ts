import { AppError } from '../../errors/app-error.js';
import type { LikesRepository } from '../../repositories/likes.repository.js';
import { PostsRepository } from '../../repositories/posts.repository.js';
import type { RepliesRepository } from '../../repositories/replies.repository.js';

type GetPostInput = {
  postId: number;
  userId?: number;
};

export class GetPostUseCase {
  constructor(
    private readonly postsRepository: PostsRepository,
    private readonly likesRepository: LikesRepository,
    private readonly repliesRepository: RepliesRepository,
  ) {}

  async execute({ postId, userId }: GetPostInput) {
    const row = await this.postsRepository.findWithAuthorById(postId);

    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'Post not found');
    }

    const [likesCount, replies] = await Promise.all([
      this.likesRepository.countPostsId(postId),
      this.repliesRepository.listWithAuthorByPostId(postId),
    ]);

    if (userId === undefined) {
      return {
        ...row,
        likesCount,
        replies,
      };
    }

    const likedByMe = await this.likesRepository.exists(userId, postId);

    return {
      ...row,
      likesCount,
      likedByMe,
      replies,
    };
  }
}
