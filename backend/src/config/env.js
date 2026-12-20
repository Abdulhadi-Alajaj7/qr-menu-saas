const DATABASE_NAME = /^[a-zA-Z0-9_-]{1,63}$/;

export function getConfig(env = process.env) {
  const port = Number(env.PORT ?? 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid PORT');
  }

  const mongoUri = env.MONGODB_URI?.trim();
  if (!mongoUri || !/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    throw new Error('Set MONGODB_URI to a MongoDB connection string in backend/.env');
  }

  const mongoDbName = env.MONGODB_DB_NAME?.trim() || 'qr_menu_saas';
  if (!DATABASE_NAME.test(mongoDbName)) {
    throw new Error('Invalid MONGODB_DB_NAME (use 1-63 letters, numbers, underscores or hyphens)');
  }

  const nodeEnv = env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('Invalid NODE_ENV');
  }

  const jwtAccessSecret = env.JWT_ACCESS_SECRET?.trim();
  if (!jwtAccessSecret || !/^[a-fA-F0-9]{64}$/.test(jwtAccessSecret)) {
    throw new Error('Set JWT_ACCESS_SECRET to a randomly generated 64-character hex value in backend/.env');
  }

  return { port, mongoUri, mongoDbName, nodeEnv, jwtAccessSecret };
}
