import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';

afterEach(() => {
  app.set('databaseConnected', undefined);
});

describe('health status', () => {
  it('reports a degraded state when the database is unavailable', async () => {
    app.set('databaseConnected', false);

    const response = await request(app).get('/health');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      success: false,
      data: { status: 'degraded', database: 'unavailable' },
      error: { code: 'DATABASE_UNAVAILABLE' },
    });
  });

  it('rejects authentication requests before querying an unavailable database', async () => {
    app.set('databaseConnected', false);

    const response = await request(app).post('/api/v1/auth/login').send({
      email: 'reseller@example.test',
      password: 'a-valid-looking-password',
    });

    expect(response.status).toBe(503);
    expect(response.body.error).toMatchObject({ code: 'DATABASE_UNAVAILABLE' });
  });
});
