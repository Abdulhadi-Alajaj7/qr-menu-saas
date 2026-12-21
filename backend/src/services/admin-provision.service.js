import { registerInput } from '../middleware/auth-validation.js';
import { hashPassword } from '../utils/password.js';
import { createMongoAuthStore } from './auth.store.js';
import { ApiError } from '../utils/api-error.js';

// Only invoked by the local operator CLI; never mounted as an HTTP endpoint.
export async function provisionAdmin(input, { store = createMongoAuthStore() } = {}) {
  const { name, email, password } = registerInput(input);
  const conflict = () => new ApiError(409, 'EMAIL_IN_USE', 'Choose a different email; existing users are never promoted');
  if (await store.findUserByEmail(email)) throw conflict();
  let user;
  try {
    user = await store.createUser({ name, email, passwordHash: await hashPassword(password), role: 'super_admin', status: 'active' });
  } catch (err) {
    if (err?.code === 11000) throw conflict();
    throw err;
  }
  return { id: String(user._id), name: user.name, email: user.email, role: user.role, status: user.status };
}
