import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { cleanDatabase, closeDatabase } from '../helpers/database.js';

describe('GET /api/posts', () => {
  const app = createApp();

  beforeEach(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  async function registerUser(name: string, email: string) {
    const response = await request(app).post('/api/auth/register').send({
      name,
      email,
      password: 'secret1',
    });

    return response.body as { token: string; user: { id: number; name: string; email: string } };
  }

  async function createPost(token: string, title: string, content: string) {
    const response = await request(app)
      .post('/api/posts')
      .set('Authorization', `Bearer ${token}`)
      .send({ title, content });

    return response.body as {
      id: number;
      title: string;
      content: string;
      createdAt: string;
      author: { id: number; name: string };
    };
  }

  async function createReply(token: string, postId: number, content: string) {
    const response = await request(app)
      .post(`/api/posts/${postId}/replies`)
      .set('Authorization', `Bearer ${token}`)
      .send({ content });

    return response.body as {
      id: number;
      content: string;
      createdAt: string;
      author: { id: number; name: string };
    };
  }

  it('returns empty data with coherent meta when there are no posts', async () => {
    const response = await request(app).get('/api/posts');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [],
      meta: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
      },
    });
  });

  it('lists posts in reverse chronological order with author name', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');

    const first = await createPost(alice.token, 'First', 'Content 1');
    const second = await createPost(bob.token, 'Second', 'Content 2');
    const third = await createPost(alice.token, 'Third', 'Content 3');

    const response = await request(app).get('/api/posts');

    expect(response.status).toBe(200);
    expect(response.body.meta).toEqual({
      page: 1,
      limit: 10,
      total: 3,
      totalPages: 1,
    });
    expect(response.body.data).toEqual([
      {
        id: third.id,
        title: 'Third',
        content: 'Content 3',
        createdAt: third.createdAt,
        likesCount: 0,
        author: { id: alice.user.id, name: 'Alice' },
        replies: [],
      },
      {
        id: second.id,
        title: 'Second',
        content: 'Content 2',
        createdAt: second.createdAt,
        likesCount: 0,
        author: { id: bob.user.id, name: 'Bob' },
        replies: [],
      },
      {
        id: first.id,
        title: 'First',
        content: 'Content 1',
        createdAt: first.createdAt,
        likesCount: 0,
        author: { id: alice.user.id, name: 'Alice' },
        replies: [],
      },
    ]);
    expect(response.body.data.every((post: { author: { email?: string } }) => post.author.email === undefined)).toBe(
      true,
    );
  });

  it('paginates results with page query and fixed limit of 10', async () => {
    const { token } = await registerUser('Alice', 'alice@example.com');

    for (let i = 1; i <= 12; i += 1) {
      await createPost(token, `Post ${i}`, `Content ${i}`);
    }

    const page1 = await request(app).get('/api/posts').query({ page: 1 });
    const page2 = await request(app).get('/api/posts').query({ page: 2 });
    const page3 = await request(app).get('/api/posts').query({ page: 3 });

    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(10);
    expect(page1.body.meta).toEqual({
      page: 1,
      limit: 10,
      total: 12,
      totalPages: 2,
    });
    expect(page1.body.data[0].title).toBe('Post 12');
    expect(page1.body.data[9].title).toBe('Post 3');

    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(2);
    expect(page2.body.meta).toEqual({
      page: 2,
      limit: 10,
      total: 12,
      totalPages: 2,
    });
    expect(page2.body.data[0].title).toBe('Post 2');
    expect(page2.body.data[1].title).toBe('Post 1');

    expect(page3.status).toBe(200);
    expect(page3.body.data).toEqual([]);
    expect(page3.body.meta).toEqual({
      page: 3,
      limit: 10,
      total: 12,
      totalPages: 2,
    });
  });

  it('defaults page to 1 when query is omitted', async () => {
    const { token, user } = await registerUser('Alice', 'alice@example.com');
    const post = await createPost(token, 'Hello', 'World');

    const response = await request(app).get('/api/posts');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [
        {
          id: post.id,
          title: 'Hello',
          content: 'World',
          createdAt: post.createdAt,
          likesCount: 0,
          author: { id: user.id, name: 'Alice' },
          replies: [],
        },
      ],
      meta: {
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      },
    });
  });

  it('returns 400 VALIDATION_ERROR for invalid page', async () => {
    const zero = await request(app).get('/api/posts').query({ page: 0 });
    const negative = await request(app).get('/api/posts').query({ page: -1 });
    const nonNumeric = await request(app).get('/api/posts').query({ page: 'abc' });
    const decimal = await request(app).get('/api/posts').query({ page: 1.5 });

    expect(zero.status).toBe(400);
    expect(zero.body.error.code).toBe('VALIDATION_ERROR');

    expect(negative.status).toBe(400);
    expect(negative.body.error.code).toBe('VALIDATION_ERROR');

    expect(nonNumeric.status).toBe(400);
    expect(nonNumeric.body.error.code).toBe('VALIDATION_ERROR');

    expect(decimal.status).toBe(400);
    expect(decimal.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('does not require authentication', async () => {
    const response = await request(app).get('/api/posts');

    expect(response.status).toBe(200);
    expect(response.body.error).toBeUndefined();
  });

  it('returns likesCount for each post and 0 when a post has no likes', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');
    const liked = await createPost(alice.token, 'Liked', 'Has likes');
    const unliked = await createPost(alice.token, 'Unliked', 'No likes');

    await request(app).post(`/api/posts/${liked.id}/likes`).set('Authorization', `Bearer ${alice.token}`);
    await request(app).post(`/api/posts/${liked.id}/likes`).set('Authorization', `Bearer ${bob.token}`);

    const response = await request(app).get('/api/posts');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([
      {
        id: unliked.id,
        title: 'Unliked',
        content: 'No likes',
        createdAt: unliked.createdAt,
        likesCount: 0,
        author: { id: alice.user.id, name: 'Alice' },
        replies: [],
      },
      {
        id: liked.id,
        title: 'Liked',
        content: 'Has likes',
        createdAt: liked.createdAt,
        likesCount: 2,
        author: { id: alice.user.id, name: 'Alice' },
        replies: [],
      },
    ]);
  });

  it('does not include likedByMe even when a valid token is sent', async () => {
    const { token } = await registerUser('Alice', 'alice@example.com');
    const post = await createPost(token, 'Hello', 'World');
    await request(app).post(`/api/posts/${post.id}/likes`).set('Authorization', `Bearer ${token}`);

    const response = await request(app).get('/api/posts').set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data[0].likesCount).toBe(1);
    expect(response.body.data[0].likedByMe).toBeUndefined();
  });

  it('ignores an invalid token and still returns the public list', async () => {
    const response = await request(app).get('/api/posts').set('Authorization', 'Bearer invalid-token');

    expect(response.status).toBe(200);
    expect(response.body.error).toBeUndefined();
  });

  it('includes replies in createdAt ascending order and empty array when a post has none', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');
    const withReplies = await createPost(alice.token, 'With replies', 'Has replies');
    const withoutReplies = await createPost(alice.token, 'Without replies', 'No replies');

    const firstReply = await createReply(bob.token, withReplies.id, 'First reply');
    const secondReply = await createReply(alice.token, withReplies.id, 'Second reply');

    const response = await request(app).get('/api/posts');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([
      {
        id: withoutReplies.id,
        title: 'Without replies',
        content: 'No replies',
        createdAt: withoutReplies.createdAt,
        likesCount: 0,
        author: { id: alice.user.id, name: 'Alice' },
        replies: [],
      },
      {
        id: withReplies.id,
        title: 'With replies',
        content: 'Has replies',
        createdAt: withReplies.createdAt,
        likesCount: 0,
        author: { id: alice.user.id, name: 'Alice' },
        replies: [
          {
            id: firstReply.id,
            content: 'First reply',
            createdAt: firstReply.createdAt,
            author: { id: bob.user.id, name: 'Bob' },
          },
          {
            id: secondReply.id,
            content: 'Second reply',
            createdAt: secondReply.createdAt,
            author: { id: alice.user.id, name: 'Alice' },
          },
        ],
      },
    ]);
    expect(
      response.body.data[1].replies.every((reply: { author: { email?: string } }) => reply.author.email === undefined),
    ).toBe(true);
  });
});
