import { createApp } from './app.js';
import { getConfig } from './config/env.js';
const { port } = getConfig();
const server = createApp().listen(port, () => console.log(`API listening on port ${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
