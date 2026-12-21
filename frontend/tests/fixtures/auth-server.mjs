// Browser tests exercise the existing Express auth and restaurant services
// with an isolated in-memory repository. No .env or Atlas connection.
import { randomBytes } from 'node:crypto';
import { createApp } from '../../../backend/src/app.js';
import { createAuthService } from '../../../backend/src/services/auth.service.js';
import { memoryAuthStore } from '../../../backend/test-support/auth-memory.js';
import { hashPassword } from '../../../backend/src/utils/password.js';
import { createRestaurantService } from '../../../backend/src/services/restaurant.service.js';
import { createSubscriptionService } from '../../../backend/src/services/subscription.service.js';
import { memoryRestaurantStore } from '../../../backend/test-support/restaurant-memory.js';
import { memorySubscriptionStore } from '../../../backend/test-support/subscription-memory.js';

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
const restaurants = memoryRestaurantStore();
const restaurantService = createRestaurantService({store:restaurants});
const subscriptions = memorySubscriptionStore(restaurants.restaurants);
const subscriptionService = createSubscriptionService({store:subscriptions});
const layoutOwner=await store.createUser({
  name:'Demo Restaurant Owner', email:'layout-owner@fixture.example',
  passwordHash:await hashPassword('fixture only layout password 2026'),role:'owner',status:'active'
});
subscriptions.seedPaid(layoutOwner._id,'pro');
for(const [name,slug,address] of [['Olive Kitchen','olive-kitchen-demo','Meram, Konya'],['Cedar Table','cedar-table-demo','Selçuklu, Konya'],['The Garden','garden-demo','Karatay, Konya']]){
  await restaurantService.create(layoutOwner._id,{name,slug,address,currency:'TRY',defaultLocale:'tr',enabledLocales:['tr','ar','en']});
}
const server = createApp({
  config: { nodeEnv: 'test', jwtAccessSecret: secret, publicMenuBaseUrl: 'http://127.0.0.1:4173' },
  authService: service, restaurantService, subscriptionService,
  checkDatabase: async () => true,
}).listen(5051, '127.0.0.1', () => console.log('Isolated auth fixture listening on 5051'));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
