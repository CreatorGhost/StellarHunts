import { Body, Controller, Module, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  JSON_BODY_LIMIT,
  URLENCODED_BODY_LIMIT,
  configureBodyLimits,
} from '../src/request-limits';

@Controller('echo')
class EchoController {
  @Post()
  echo(@Body() body: Record<string, unknown>) {
    return { received: true, length: body.data ? String(body.data).length : 0 };
  }
}

@Module({ controllers: [EchoController] })
class EchoModule {}

describe('Request body size limits (issue #1119)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [EchoModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureBodyLimits(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts JSON payloads below the configured limit', async () => {
    const payload = { data: 'a'.repeat(200 * 1024) };

    const res = await request(app.getHttpServer())
      .post('/echo')
      .send(payload)
      .expect(201);

    expect(res.body).toEqual({ received: true, length: payload.data.length });
  });

  it('rejects JSON payloads above the configured limit with 413', async () => {
    const payload = { data: 'a'.repeat(1024 * 1024 + 1024) };

    const res = await request(app.getHttpServer())
      .post('/echo')
      .send(payload)
      .expect(413);

    expect(res.text).toMatch(/Payload Too Large|entity too large/i);
  });

  it('rejects urlencoded payloads above the configured limit with 413', async () => {
    const payload = { data: 'a'.repeat(1024 * 1024 + 1024) };

    const res = await request(app.getHttpServer())
      .post('/echo')
      .type('form')
      .send(payload)
      .expect(413);

    expect(res.text).toMatch(/Payload Too Large|entity too large/i);
  });

  it('documents the configured limits', () => {
    expect(JSON_BODY_LIMIT).toBe('1mb');
    expect(URLENCODED_BODY_LIMIT).toBe('1mb');
  });
});
