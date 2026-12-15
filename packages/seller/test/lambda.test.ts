import { describe, expect, it } from 'vitest';
import { handler } from '../src/lambda.js';

describe('seller: handler Lambda', () => {
  it('responde GET /saude via evento HTTP API v2', async () => {
    const evento: Parameters<typeof handler>[0] = {
      version: '2.0',
      routeKey: 'GET /saude',
      rawPath: '/saude',
      rawQueryString: '',
      headers: {},
      body: null,
      requestContext: {
        accountId: '123456789012',
        apiId: 'api-teste',
        authentication: null,
        authorizer: {},
        domainName: 'teste.execute-api.us-east-1.amazonaws.com',
        domainPrefix: 'teste',
        http: {
          method: 'GET',
          path: '/saude',
          protocol: 'HTTP/1.1',
          sourceIp: '127.0.0.1',
          userAgent: 'vitest',
        },
        requestId: 'req-1',
        routeKey: 'GET /saude',
        stage: '$default',
        time: '07/Dec/2026:03:00:00 +0000',
        timeEpoch: 1796612400000,
      },
      isBase64Encoded: false,
    };

    const res = await handler(evento);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ status: 'ok', versao: '0.1.0' });
  });
});
