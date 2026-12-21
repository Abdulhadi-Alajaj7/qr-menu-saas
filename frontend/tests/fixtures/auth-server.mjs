// Browser tests exercise the existing Express auth routes and token service
// with an isolated in-memory repository. No .env or Atlas connection.
import { randomBytes } from 'node:crypto';
import { createApp } from '../../../backend/src/app.js';
import { createAuthService } from '../../../backend/src/services/auth.service.js';
import { memoryAuthStore } from '../../../backend/test-support/auth-memory.js';
import { hashPassword } from '../../../backend/src/utils/password.js';

const secret = randomBytes(32).toString('hex');
const store = memoryAuthStore();
await store.createUser({
  name: 'Test Platform Administrator',
  email: 'admin@fixture.example',
  passwordHash: await hashPassword('fixture only admin password 2026'),
  role: 'super_admin',
  status: 'active',
});
const service = createAuthService({ secret, store });
const server = createApp({
  config: { nodeEnv: 'test', jwtAccessSecret: secret, publicMenuBaseUrl: 'http://127.0.0.1:4173' },
  authService: service,
  checkDatabase: async () => true,
}).listen(5051, '127.0.0.1', () => console.log('Isolated auth fixture listening on 5051'));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
