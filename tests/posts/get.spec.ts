import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { cleanDatabase, closeDatabase } from '../helpers/database.js';

describe('GET /api/posts/:id', () => {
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

  async function createPost(token: string, title = 'Hello', content = 'World') {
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

  it('returns a post by id with author name', async () => {
    const { token, user } = await registerUser('Alice', 'alice@example.com');
    const post = await createPost(token, 'Public post', 'Public content');

    const response = await request(app).get(`/api/posts/${post.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: post.id,
      title: 'Public post',
      content: 'Public content',
      createdAt: post.createdAt,
      likesCount: 0,
      author: {
        id: user.id,
        name: 'Alice',
      },
      replies: [],
    });
    expect(response.body.author.email).toBeUndefined();
    expect(response.body.likedByMe).toBeUndefined();
    expect(response.body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('returns 404 NOT_FOUND when post does not exist', async () => {
    const response = await request(app).get('/api/posts/999999');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Post not found',
      },
    });
  });

  it('returns 400 VALIDATION_ERROR for invalid id', async () => {
    const zero = await request(app).get('/api/posts/0');
    const negative = await request(app).get('/api/posts/-1');
    const nonNumeric = await request(app).get('/api/posts/abc');
    const decimal = await request(app).get('/api/posts/1.5');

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
    const { token } = await registerUser('Alice', 'alice@example.com');
    const post = await createPost(token);

    const response = await request(app).get(`/api/posts/${post.id}`);

    expect(response.status).toBe(200);
    expect(response.body.error).toBeUndefined();
    expect(response.body.likedByMe).toBeUndefined();
  });

  it('returns likesCount and omits likedByMe without a token', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');
    const post = await createPost(alice.token, 'Public post', 'Public content');

    await request(app).post(`/api/posts/${post.id}/likes`).set('Authorization', `Bearer ${alice.token}`);
    await request(app).post(`/api/posts/${post.id}/likes`).set('Authorization', `Bearer ${bob.token}`);

    const response = await request(app).get(`/api/posts/${post.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: post.id,
      title: 'Public post',
      content: 'Public content',
      createdAt: post.createdAt,
      likesCount: 2,
      author: {
        id: alice.user.id,
        name: 'Alice',
      },
      replies: [],
    });
    expect(response.body.likedByMe).toBeUndefined();
  });

  it('includes likedByMe true when the authenticated user liked the post', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');
    const post = await createPost(alice.token, 'Public post', 'Public content');

    await request(app).post(`/api/posts/${post.id}/likes`).set('Authorization', `Bearer ${bob.token}`);

    const response = await request(app)
      .get(`/api/posts/${post.id}`)
      .set('Authorization', `Bearer ${bob.token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: post.id,
      title: 'Public post',
      content: 'Public content',
      createdAt: post.createdAt,
      likesCount: 1,
      likedByMe: true,
      author: {
        id: alice.user.id,
        name: 'Alice',
      },
      replies: [],
    });
  });

  it('includes likedByMe false when the authenticated user has not liked the post', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');
    const post = await createPost(alice.token, 'Public post', 'Public content');

    await request(app).post(`/api/posts/${post.id}/likes`).set('Authorization', `Bearer ${alice.token}`);

    const response = await request(app)
      .get(`/api/posts/${post.id}`)
      .set('Authorization', `Bearer ${bob.token}`);

    expect(response.status).toBe(200);
    expect(response.body.likesCount).toBe(1);
    expect(response.body.likedByMe).toBe(false);
  });

  it('returns 401 UNAUTHORIZED when Authorization header is present but token is invalid', async () => {
    const { token } = await registerUser('Alice', 'alice@example.com');
    const post = await createPost(token);

    const response = await request(app)
      .get(`/api/posts/${post.id}`)
      .set('Authorization', 'Bearer invalid-token');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 UNAUTHORIZED when Authorization header is malformed', async () => {
    const { token } = await registerUser('Alice', 'alice@example.com');
    const post = await createPost(token);

    const response = await request(app)
      .get(`/api/posts/${post.id}`)
      .set('Authorization', 'not-a-bearer-token');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('includes replies in createdAt ascending order without author email', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');
    const post = await createPost(alice.token, 'Public post', 'Public content');
    const firstReply = await createReply(bob.token, post.id, 'First reply');
    const secondReply = await createReply(alice.token, post.id, 'Second reply');

    const response = await request(app).get(`/api/posts/${post.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: post.id,
      title: 'Public post',
      content: 'Public content',
      createdAt: post.createdAt,
      likesCount: 0,
      author: {
        id: alice.user.id,
        name: 'Alice',
      },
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
    });
    expect(response.body.replies[0].author.email).toBeUndefined();
    expect(response.body.likedByMe).toBeUndefined();
  });

  it('includes replies when a valid token is sent', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');
    const post = await createPost(alice.token, 'Public post', 'Public content');
    const reply = await createReply(bob.token, post.id, 'Nice post');

    const response = await request(app)
      .get(`/api/posts/${post.id}`)
      .set('Authorization', `Bearer ${bob.token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: post.id,
      title: 'Public post',
      content: 'Public content',
      createdAt: post.createdAt,
      likesCount: 0,
      likedByMe: false,
      author: {
        id: alice.user.id,
        name: 'Alice',
      },
      replies: [
        {
          id: reply.id,
          content: 'Nice post',
          createdAt: reply.createdAt,
          author: { id: bob.user.id, name: 'Bob' },
        },
      ],
    });
  });
});
