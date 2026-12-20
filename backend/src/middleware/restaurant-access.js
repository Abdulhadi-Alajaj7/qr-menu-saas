import { ApiError, unauthorized } from '../utils/api-error.js';

// Future category/product routes can reuse this verified tenant context.
// Their database queries must still use req.restaurant.id as the tenant key.
export function requireOwnedRestaurant(service) {
  return async (req, _res, next) => {
    if (!req.auth) throw unauthorized();
    if (req.auth.user.role !== 'owner') {
      throw new ApiError(403, 'FORBIDDEN', 'Insufficient permissions');
    }
    req.restaurant = await service.getOwned(req.auth.user.id, req.params.restaurantId);
    next();
  };
}
