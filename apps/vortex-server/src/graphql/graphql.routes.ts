import { Router } from 'express';
import type { AppContext } from '../context.js';
import { GraphQLService } from './graphql.service.js';

export function createGraphqlRoutes(ctx: AppContext): Router {
  const router = Router();
  const svc = new GraphQLService();

  // Public schema fetch (for dev tools); authenticated query for data
  router.get('/graphql/schema', async (_req, res) => {
    const tables = ['api_keys', 'stream_sessions', 'moderation_queue', 'auto_tags'];
    const schema = await svc.getSchema(tables);
    res.json(schema);
  });

  router.post('/graphql', async (req, res) => {
    const auth = (req as unknown as { auth?: { sub: string; role: string } }).auth;
    const requestId = (req as unknown as { requestId?: string }).requestId ?? (req.headers['x-request-id'] as string | undefined);
    const body = req.body as { query?: string; variables?: Record<string, unknown>; operationName?: string };
    if (!body?.query) {
      res.status(400).json({ errors: [{ message: 'query is required' }] });
      return;
    }
    const result = await svc.execute(
      { query: body.query, variables: body.variables, operationName: body.operationName },
      { auth, requestId },
    );
    // Preserve upstream errors as 200 with errors array (GraphQL spec)
    res.json(result);
  });

  return router;
}
