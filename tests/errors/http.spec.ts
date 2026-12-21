import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../helpers/database.js';

describe('HTTP error handling', () => {
  const app = createApp();

  afterAll(async () => {
    await closeDatabase();
  });

  it('returns 400 VALIDATION_ERROR for malformed JSON body', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request data',
      details: [{ path: 'body', message: 'Malformed JSON' }],
    });
  });

  it('returns 404 NOT_FOUND with contract envelope for unknown routes', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });
});
