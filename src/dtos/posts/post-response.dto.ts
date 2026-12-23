type PostLike = {
  id: number;
  title: string;
  content: string;
  createdAt: Date;
};

type AuthorLike = {
  id: number;
  name: string;
};

type PostWithAuthorLike = PostLike & {
  authorId: number;
  authorName: string;
};

type PostWithLikesLike = PostWithAuthorLike & {
  likesCount: number;
};

export type PostResponseDto = {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  author: {
    id: number;
    name: string;
  };
};

export type PostWithLikesResponseDto = PostResponseDto & {
  likesCount: number;
};

export type PostDetailResponseDto = PostWithLikesResponseDto & {
  likedByMe?: boolean;
};

export type ListPostsResponseDto = {
  data: PostWithLikesResponseDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

export function toPostResponseDto(post: PostLike, author: AuthorLike): PostResponseDto {
  return {
    id: post.id,
    title: post.title,
    content: post.content,
    createdAt: post.createdAt.toISOString(),
    author: { id: author.id, name: author.name },
  };
}

export function toPostWithLikesResponseDto(
  post: PostLike & { likesCount: number },
  author: AuthorLike,
): PostWithLikesResponseDto {
  return {
    ...toPostResponseDto(post, author),
    likesCount: post.likesCount,
  };
}

export function toPostDetailResponseDto(
  post: PostLike & { likesCount: number; likedByMe?: boolean },
  author: AuthorLike,
): PostDetailResponseDto {
  const dto = toPostWithLikesResponseDto(post, author);

  if (post.likedByMe === undefined) {
    return dto;
  }

  return {
    ...dto,
    likedByMe: post.likedByMe,
  };
}

export function toListPostsResponseDto(
  rows: PostWithLikesLike[],
  meta: { page: number; limit: number; total: number },
): ListPostsResponseDto {
  return {
    data: rows.map((row) =>
      toPostWithLikesResponseDto(row, { id: row.authorId, name: row.authorName }),
    ),
    meta: {
      page: meta.page,
      limit: meta.limit,
      total: meta.total,
      totalPages: Math.ceil(meta.total / meta.limit),
    },
  };
}
