import { reminderConfig, startReminderWorker } from './loyalty/reminders.js';
import { appleConfig } from './wallet/apple.js';
import { startAppleWorker } from './wallet/apple-service.js';
import { googleConfig } from './wallet/google.js';
import { startWalletWorker } from './wallet/service.js';
import { pushConfig } from './marketing/push.js';
import { startMarketingWorker } from './marketing/worker.js';
import { createApp } from './app.js';
import { getConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';

async function main() {
  let server;
  let stopReminders=()=>{},stopMarketing=()=>{},stopWallet=()=>{},stopApple=()=>{};
  let shuttingDown = false;

  async function shutdown(exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    stopReminders();stopMarketing();stopWallet();stopApple();
    const shutdownTimer = setTimeout(() => process.exit(1), 10000);
    shutdownTimer.unref();
    try {
      if (server?.listening) {
        await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
        });
      }
      await disconnectDatabase();
    } catch {
      console.error('Shutdown failed');
      exitCode = 1;
    } finally {
      clearTimeout(shutdownTimer);
      process.exitCode = exitCode;
    }
  }

  try {
    const config = getConfig();
    const reminders=reminderConfig(),walletConfig=googleConfig(),appleWalletConfig=appleConfig(),marketingConfig={...pushConfig(),googleEnabled:walletConfig.enabled,appleEnabled:appleWalletConfig.enabled};
    await connectDatabase(config);
    console.log('MongoDB connected');
    server = createApp({ config,marketingConfig,walletConfig,appleWalletConfig,reminderConfig:reminders }).listen(config.port);
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    console.log(`API listening on port ${config.port}`);
    stopReminders=startReminderWorker(reminders);
    stopMarketing=startMarketingWorker(marketingConfig);
    stopWallet=startWalletWorker(walletConfig);
    stopApple=startAppleWorker(appleWalletConfig);

    process.once('SIGINT', () => void shutdown());
    process.once('SIGTERM', () => void shutdown());
    server.on('error', () => {
      console.error('HTTP server error');
      void shutdown(1);
    });
  } catch (error) {
    console.error(error instanceof Error && !server ? error.message : 'API startup failed');
    await shutdown(1);
  }
}

await main();
