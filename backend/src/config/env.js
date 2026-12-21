const DATABASE_NAME = /^[a-zA-Z0-9_-]{1,63}$/;

function publicMenuOrigin(value, nodeEnv) {
  if (!value && nodeEnv === 'production') {
    throw new Error('Set PUBLIC_MENU_BASE_URL to the HTTPS frontend origin in production');
  }
  try {
    const raw = value?.trim() || 'http://localhost:5173';
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash || raw.length > 1024 ||
        (nodeEnv === 'production' && url.protocol !== 'https:')) {
      throw new Error('Invalid origin');
    }
    return url.origin;
  } catch {
    throw new Error('Invalid PUBLIC_MENU_BASE_URL: use a frontend origin without a path, query or credentials');
  }
}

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

  const publicMenuBaseUrl = publicMenuOrigin(env.PUBLIC_MENU_BASE_URL, nodeEnv);
  const mockPaymentsValue = env.MOCK_PAYMENTS_ENABLED ?? (nodeEnv === 'production' ? 'false' : 'true');
  if (!['true', 'false'].includes(mockPaymentsValue) || (nodeEnv === 'production' && mockPaymentsValue === 'true')) {
    throw new Error('Invalid MOCK_PAYMENTS_ENABLED: mock payments must be disabled in production');
  }
  const mockPaymentsEnabled = mockPaymentsValue === 'true';
  const proxyValue = env.TRUST_PROXY_HOPS ?? '0';
  if (!/^[0-3]$/.test(proxyValue)) throw new Error('Invalid TRUST_PROXY_HOPS (0-3)');
  const trustProxyHops = Number(proxyValue);
  return { port, mongoUri, mongoDbName, nodeEnv, jwtAccessSecret, publicMenuBaseUrl, mockPaymentsEnabled, trustProxyHops };
}
