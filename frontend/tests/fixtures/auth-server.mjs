// Browser tests exercise the existing Express auth, restaurant and menu services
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
import { createMenuService } from '../../../backend/src/services/menu.service.js';
import { memoryMenuStore } from '../../../backend/test-support/menu-memory.js';
import { createPublishingService } from '../../../backend/src/services/publishing.service.js';
import { memoryPublishingStore } from '../../../backend/test-support/publishing-memory.js';
import { createMediaService } from '../../../backend/src/services/media.service.js';
import { memoryMediaStore } from '../../../backend/test-support/media-memory.js';
import { createAnalyticsService } from '../../../backend/src/services/analytics.service.js';
import { memoryAnalyticsStore } from '../../../backend/test-support/analytics-memory.js';
import { createAdminService } from '../../../backend/src/services/admin.service.js';
import { memoryAdminStore } from '../../../backend/test-support/admin-memory.js';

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
const menus=memoryMenuStore();
const menuService=createMenuService({store:menus});
const subscriptions = memorySubscriptionStore(restaurants.restaurants,menus.categoryRecords,menus.productRecords);
const subscriptionService = createSubscriptionService({store:subscriptions,mockPaymentsEnabled:true});
const layoutOwner=await store.createUser({
  name:'Demo Restaurant Owner', email:'layout-owner@fixture.example',
  passwordHash:await hashPassword('fixture only layout password 2026'),role:'owner',status:'active'
});
subscriptions.seedPaid(layoutOwner._id,'pro');
for(const [name,slug,address] of [['Olive Kitchen','olive-kitchen-demo','Meram, Konya'],['Cedar Table','cedar-table-demo','Selçuklu, Konya'],['The Garden','garden-demo','Karatay, Konya']]){
  const restaurant=await restaurantService.create(layoutOwner._id,{name,slug,address,currency:'TRY',defaultLocale:'tr',enabledLocales:['tr','ar','en']});
  if(slug==='olive-kitchen-demo'){
    const main=await menuService.createCategory(restaurant,{name:{tr:'Ana yemekler',en:'Main dishes',ar:'الأطباق الرئيسية'},sortOrder:0});
    const drinks=await menuService.createCategory(restaurant,{name:{tr:'İçecekler',en:'Drinks',ar:'المشروبات'},sortOrder:10});
    const samples=[
      {tr:'Izgara somon',en:'Grilled salmon',ar:'سلمون مشوي',price:24500},
      {tr:'Zeytinyağlı salata',en:'Olive oil salad',ar:'سلطة بزيت الزيتون',price:10500},
      {tr:'Taze limonata',en:'Fresh lemonade',ar:'ليمونادة طازجة',price:6500}
    ];
    for(let i=0;i<14;i++){
      const sample=samples[i%3];
      const suffix=i>2?' '+(i+1):'';
      await menuService.createProduct(restaurant,{categoryId:i%3===2?drinks.id:main.id,name:{tr:sample.tr+suffix,en:sample.en+suffix,ar:sample.ar+suffix},
        description:{tr:'Mevsim malzemeleriyle hazırlanır.',en:'Prepared with seasonal ingredients.',ar:'محضّر بمكونات موسمية.'},priceMinor:sample.price,sortOrder:i,isAvailable:i!==13});
    }
  }
}
const publishingService=createPublishingService({publicMenuBaseUrl:'http://127.0.0.1:4173',store:memoryPublishingStore(restaurants.restaurants,menus.categoryRecords,menus.productRecords,store.users)});
const mediaService=createMediaService({store:memoryMediaStore(restaurants.restaurants,menus.categoryRecords,menus.productRecords,store.users)});
const analyticsService=createAnalyticsService({store:memoryAnalyticsStore()});
const adminService=createAdminService({store:memoryAdminStore(store,restaurants.restaurants,subscriptions)});
const server = createApp({
  // The fixture is loopback-only, behind the local preview proxy. Browser tests
  // can simulate separate client IPs without relaxing the production auth limiter.
  config: { nodeEnv: 'test', trustProxyHops: 1, jwtAccessSecret: secret, publicMenuBaseUrl: 'http://127.0.0.1:4173' },
  authService: service, restaurantService, subscriptionService, menuService, publishingService, mediaService, analyticsService, adminService,
  checkDatabase: async () => true,
}).listen(5051, '127.0.0.1', () => console.log('Isolated auth fixture listening on 5051'));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
