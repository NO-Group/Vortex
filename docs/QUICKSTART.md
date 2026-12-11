# Vortex Quickstart

Build a full-stack app on Vortex in 5 minutes. This guide walks you through
auth, database, realtime, storage, and push — the core of any real app.

## Prerequisites

- A running Vortex server (see [DEPLOY.md](DEPLOY.md))
- Node.js 20+ (for the SDK)

## 1. Install the SDK

```bash
npm install @vortex/client
```

## 2. Create a VortexClient

```ts
import { VortexClient } from '@vortex/client';

const vortex = new VortexClient({
  url: 'https://vortex.example.com', // your Vortex server URL
});
```

## 3. Authentication

Vortex accepts 3 API key types alongside JWT: `vortex_pk_` (publishable/anon, public reads), `vortex_sk_` (secret/service, full), `vortex_live_` (legacy live). Use `Authorization: Bearer vortex_pk_...` on any data-plane route (db/functions/chat/vector/search/storage/platform/jason). Create via `POST /v1/api-keys` (`key_type`), rotate via `POST /v1/api-keys/:id/rotate`. Full key shown once.

Also via JWT:

 `Authorization: Bearer <JWT>` (from `signup`/`login`) **and** API keys (`vortex_pk_`, `vortex_sk_`, `vortex_live_` via `requireAuthWithApiKeys`) on 13 data-plane families. Use `vortex_pk_` in browsers (public reads), `vortex_sk_` server-side (full), `vortex_live_` legacy. Create via `POST /v1/api-keys` (`key_type` live|publishable|secret) — full key shown once, `rotate` at `POST /v1/api-keys/:id/rotate`.

## 3. Authentication

```ts
// Sign up a new user
const session = await vortex.auth.signup({
  email: 'user@example.com',
  password: 'password123',
});

// The session contains a JWT token and user info
console.log(session.user.id);    // Vortex user ID
console.log(session.token);      // JWT for API calls

// Sign in later
const session = await vortex.auth.signIn({
  email: 'user@example.com',
  password: 'password123',
});

// OAuth sign-in (Google, GitHub, etc.)
const session = await vortex.auth.oauthSignIn('google', {
  redirectUri: 'https://yourapp.com/auth/callback',
});
```

### API Keys (server-to-server)

For automated systems, CI/CD, or backend services, create an API key:

```ts
const { key } = await vortex.apiKeys.create({
  name: 'production-server',
  scopes: ['database:read', 'storage:write'],
});

// Use the key in your server's Authorization header:
// curl -H "Authorization: Bearer $KEY" https://vortex.example.com/v1/db/notes/query
```

### Two-Factor Authentication (2FA)

Protect accounts with TOTP two-factor authentication:

```ts
// Enable 2FA — returns secret, otpauth URL, and backup codes
const setup = await vortex.auth.setup2FA();
console.log(setup.otpauthUrl); // Scan with authenticator app
console.log(setup.backupCodes); // Store securely

// Confirm with first 6-digit code
await vortex.auth.enable2FA('123456');

// On login, check for 2FA challenge:
const result = await vortex.auth.login({ email, password });
if ('twoFactorRequired' in result) {
  const code = prompt('Enter 6-digit code');
  const session = await vortex.auth.verify2FA(result.tempToken, code!);
}
```

### Feature Flags

Control features with gradual rollouts — no redeploy needed:

```ts
// Create a flag with 25% rollout
await vortex.flags.create({
  key: 'new-dashboard',
  status: 'gradual',
  rolloutPercentage: 25,
});

// Check if enabled for current user
const result = await vortex.flags.evaluate('new-dashboard');
if (result.enabled) {
  // Show new dashboard
}

// Get all flags at once
const all = await vortex.flags.evaluateAll();
// { 'new-dashboard': true, 'dark-mode': false }

// Toggle a flag
await vortex.flags.update(flagId, { status: 'on' });
```

### Vector Search

Semantic similarity for AI applications — store embeddings and find similar vectors:

```ts
// Create a collection for OpenAI embeddings
const collection = await vortex.vector.createCollection({
  name: 'documents',
  dimensions: 1536,
});

// Insert embeddings with metadata
await vortex.vector.insert(collection.id, {
  itemId: 'doc-1',
  vector: embedding,
  payload: { title: 'Hello', category: 'docs' },
});

// Semantic search
const results = await vortex.vector.search(collection.id, queryEmbedding, {
  limit: 5,
  filter: { category: 'docs' },
});
// [{ item_id: 'doc-1', score: 0.95, payload: {...} }]
```

### Custom Domains

Serve your app from your own domain:

```ts
// Add a custom domain
const { domain, dnsInstructions } = await vortex.apps.addDomain('my-app', 'app.mydomain.com');
console.log(dnsInstructions.description); // DNS setup instructions

// Verify after DNS propagates
await vortex.apps.verifyDomain('my-app', domain.id);
// → domain.status: 'active', tls_status: 'provisioning'

// List domains
const domains = await vortex.apps.listDomains('my-app');
```

## 4. Database — CRUD in 3 lines

```ts
// Create a table and insert data
await vortex.database.insert('notes', [
  { title: 'Hello Vortex', body: 'My first note', owner_id: session.user.id },
]);

// Query it back
const notes = await vortex.database.from('notes')
  .filter('owner_id', 'eq', session.user.id)
  .orderBy('created_at', 'desc')
  .limit(10)
  .execute();

// Update
await vortex.database.update('notes',
  { body: 'Updated note' },
  [{ column: 'id', op: 'eq', value: notes.rows[0].id }],
);

// Delete
await vortex.database.delete('notes',
  [{ column: 'id', op: 'eq', value: notes.rows[0].id }],
);

// Upsert (insert or update on conflict)
await vortex.database.upsert('notes', [
  { id: '1', title: 'Hello', owner_id: session.user.id },
], ['id'], { body: 'Updated body' });

// Count
const total = await vortex.database.count('notes', [
  { column: 'owner_id', op: 'eq', value: session.user.id },
]);
```

## 5. Realtime — live updates

```ts
// Subscribe to table changes
const subscription = vortex.realtime.subscribe('notes', [
  { column: 'owner_id', op: 'eq', value: session.user.id },
]);

subscription.on('*', (event) => {
  console.log('Change:', event.action, event.rows);
  // action: 'INSERT' | 'UPDATE' | 'DELETE'
});

subscription.on('INSERT', (event) => {
  console.log('New note:', event.rows);
  // Update your UI in real time
});

// Unsubscribe
subscription.unsubscribe();
```

## 6. Storage — upload and serve files

```ts
// Upload an image
await vortex.storage.upload('images', file, 'avatar.png', 'image/png');

// Get a URL (with image transforms)
const url = vortex.storage.imageUrl('images', 'avatar.png', {
  w: 200, h: 200, fit: 'cover', fmt: 'webp',
});

// Download
const { data, contentType } = await vortex.storage.download('images', 'avatar.png');

// Create a public bucket
await vortex.storage.createBucket('public-images', true);
```

## 7. Push Notifications

```ts
// Register a device (from a mobile app)
await vortex.auth.registerDevice({
  token: 'device-push-token',
  platform: 'ios',
  pushService: 'apns',
});

// Send a push notification
await vortex.auth.sendNotification({
  title: 'New message',
  body: 'You have a new message',
  target: 'all',
});

// Get the VAPID key for browser push
const { publicKey } = await vortex.auth.getVapidKey();
```

## 8. Functions

```ts
// Deploy a function
await vortex.functions.deploy({
  name: 'hello',
  code: `
    export default async function(ctx) {
      return { status: 200, body: { message: 'Hello from Vortex!' } };
    }
  `,
});

// Invoke it
const result = await vortex.functions.invoke('hello', {
  method: 'POST',
  body: { name: 'World' },
});
```

## 9. Full App Example

Here's a complete note-taking app in 50 lines:

```ts
import { VortexClient } from '@vortex/client';

const vortex = new VortexClient({ url: 'https://vortex.example.com' });

// 1. Sign in
const session = await vortex.auth.signup({
  email: 'user@example.com',
  password: 'password123',
});

// 2. Create the notes table (first insert auto-creates it)
await vortex.database.insert('notes', [
  { title: 'Welcome', body: 'This is your first note', owner_id: session.user.id },
]);

// 3. Subscribe to realtime changes
vortex.realtime.subscribe('notes', [
  { column: 'owner_id', op: 'eq', value: session.user.id },
]).on('INSERT', (event) => {
  console.log('New note:', event.rows[0]);
});

// 4. Load notes
const notes = await vortex.database.from('notes')
  .filter('owner_id', 'eq', session.user.id)
  .execute();

// 5. Create a new note
await vortex.database.insert('notes', [
  { title: 'Shopping list', body: 'Milk, eggs, bread', owner_id: session.user.id },
]);
// → Realtime subscriber fires instantly
```

## 10. Scheduled Jobs — automate your functions

```ts
import { VortexClient } from '@vortex/client';

const vortex = new VortexClient({ url: 'https://your-vortex.example.com' });
await vortex.auth.signIn({ email, password });

// 1. Deploy a function to run on schedule
await vortex.functions.deploy({
  name: 'cleanup-task',
  source: `async (req, ctx) => {
    const expired = await ctx.data.delete('sessions', [
      { column: 'expires_at', op: 'lt', value: new Date().toISOString() },
    ]);
    return { deleted: expired.count };
  }`,
});

// 2. Schedule it to run every hour
await vortex.cron.createJob({
  name: 'hourly-cleanup',
  functionName: 'cleanup-task',
  cronExpression: '0 * * * *',
  payload: { limit: 100 },
});

// 3. List all scheduled jobs
const jobs = await vortex.cron.listJobs();
console.log(jobs); // [{ name: 'hourly-cleanup', status: 'enabled', nextRunAt: ... }]

// 4. Manually trigger a job
const { result } = await vortex.cron.trigger('hourly-cleanup');
console.log(result); // { deleted: 42 }

// 5. View execution history
const runs = await vortex.cron.listRuns('hourly-cleanup');
console.log(runs); // [{ status: 'success', durationMs: 12, ... }]

// 6. Pause or resume a job
await vortex.cron.updateJob('hourly-cleanup', { status: 'disabled' });
await vortex.cron.updateJob('hourly-cleanup', { status: 'enabled' });
```

## Next Steps

- Read the [complete guide](HOWTO.md) for all features and API references
- Read the [deployment guide](DEPLOY.md) to launch Vortex in production
- Explore the Vortex Console for visual management of all resources
- Try the **Vortex Notes** showcase app — a real app built entirely on Vortex
