import { describe, it, expect, beforeEach } from 'vitest';
import { GraphQLService } from '../src/graphql/graphql.service.js';

describe('GraphQL federation', () => {
  beforeEach(() => {
    delete process.env.GRAPHQL_FEDERATION_URL;
  });

  it('returns local fallback when federation not configured', async () => {
    const svc = new GraphQLService();
    const res = await svc.execute({ query: '{ health }' }, {});
    expect(res.data).toEqual({ health: 'ok' });
  });

  it('returns error hint when federation not configured and unknown query', async () => {
    const svc = new GraphQLService();
    const res = await svc.execute({ query: '{ unknownField }' }, {});
    expect(res.errors).toBeDefined();
    expect(res.errors![0]!.message).toContain('GRAPHQL_FEDERATION_URL');
  });

  it('exposes schema with federated flag', async () => {
    const svc = new GraphQLService();
    const schema = await svc.getSchema(['todos']);
    expect(schema.sdl).toContain('type Query');
    expect(schema.federated).toBe(false);
  });

  it('proxies to federation URL when set (failure path)', async () => {
    process.env.GRAPHQL_FEDERATION_URL = 'http://127.0.0.1:59998/graphql';
    const svc = new GraphQLService();
    const res = await svc.execute({ query: '{ health }' }, {});
    // Should fail to connect but return structured error, not throw
    expect(res.errors).toBeDefined();
    expect(res.errors![0]!.message).toContain('federation error');
    delete process.env.GRAPHQL_FEDERATION_URL;
  });
});
