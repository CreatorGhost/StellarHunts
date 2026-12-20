import { Controller, Get, Module, Req } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { configureTrustProxy } from '../src/trust-proxy';

@Controller('ip')
class IpController {
  @Get()
  getIp(@Req() req: any) {
    return { ip: req.ip };
  }
}

@Module({ controllers: [IpController] })
class IpModule {}

async function createApp(
  trustProxy?: string | number | boolean | null,
): Promise<NestExpressApplication> {
  const moduleFixture = await Test.createTestingModule({
    imports: [IpModule],
  }).compile();

  const app = moduleFixture.createNestApplication<NestExpressApplication>();
  configureTrustProxy(app, trustProxy);
  await app.init();
  return app;
}

describe('Trust proxy IP extraction (issue #1120)', () => {
  it('uses X-Forwarded-For when the peer is a trusted proxy', async () => {
    const app = await createApp('loopback');

    try {
      const res = await request(app.getHttpServer())
        .get('/ip')
        .set('X-Forwarded-For', '203.0.113.5')
        .expect(200);

      expect(res.body.ip).toBe('203.0.113.5');
    } finally {
      await app.close();
    }
  });

  it('ignores X-Forwarded-For when trust proxy is disabled', async () => {
    const app = await createApp(false);

    try {
      const res = await request(app.getHttpServer())
        .get('/ip')
        .set('X-Forwarded-For', '203.0.113.5')
        .expect(200);

      expect(res.body.ip).not.toBe('203.0.113.5');
      expect(res.body.ip).toMatch(/127\.0\.0\.1|::1/);
    } finally {
      await app.close();
    }
  });

  it('trusts a configured number of proxy hops', async () => {
    const app = await createApp(1);

    try {
      const res = await request(app.getHttpServer())
        .get('/ip')
        .set('X-Forwarded-For', '203.0.113.5')
        .expect(200);

      expect(res.body.ip).toBe('203.0.113.5');
    } finally {
      await app.close();
    }
  });
});
