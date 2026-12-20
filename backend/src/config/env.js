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

  return { port, mongoUri, mongoDbName };
}
