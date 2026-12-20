import mongoose from 'mongoose';
import { models } from '../models/index.js';

export async function connectDatabase(config) {
  // Use a dedicated database even when the supplied Atlas URI has another default.
  // Never log the URI or raw MongoDB errors: they may contain credentials.
  mongoose.connection.on('error', () => {
    console.error('MongoDB connection error');
  });

  try {
    await mongoose.connect(config.mongoUri, {
      dbName: config.mongoDbName,
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
      bufferCommands: false,
      autoIndex: true,
      autoCreate: true
    });
    // Wait for the foundational collections and indexes before serving requests.
    await Promise.all(models.map(model => model.init()));
  } catch {
    await mongoose.disconnect().catch(() => {});
    throw new Error('MongoDB setup failed. Check URI, database user permissions, network access and indexes.');
  }
}

export async function databaseIsReady() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return false;

  try {
    await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
    return true;
  } catch {
    return false;
  }
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
