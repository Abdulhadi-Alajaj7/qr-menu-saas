import { User, RefreshSession } from '../models/index.js';
import { MAX_REFRESH_ROTATIONS } from '../utils/auth-tokens.js';

export function createMongoAuthStore() {
  return {
    findUserByPhone: phone => User.findOne({ phone, role: 'owner', 'loyalty.phoneVerifiedAt': { $type: 'date' } }).select('+passwordHash').lean(),
    findUserByEmail: email => User.findOne({ email }).select('+passwordHash').lean(),
    findUserById: id => User.findById(id).lean(),
    createUser: data => User.create(data),

    createSession: session => RefreshSession.create({
      _id: session.id,
      userId: session.userId,
      authEpoch: session.authEpoch??0,
      tokenHash: session.tokenHash,
      expiresAt: session.expiresAt
    }),

    // Compare-and-set: only one request can consume a particular refresh token.
    rotateSession: ({ id, hash, newHash, now }) => RefreshSession.findOneAndUpdate({
      _id: id,
      tokenHash: hash,
      revokedAt: null,
      expiresAt: { $gt: now },
      rotationCount: { $lt: MAX_REFRESH_ROTATIONS }
    }, {
      $set: { tokenHash: newHash },
      $push: { usedTokenHashes: hash },
      $inc: { rotationCount: 1 }
    }, { returnDocument: 'after' }).lean(),

    revokeReusedOrExhaustedSession: ({ id, hash, now }) => RefreshSession.updateOne({
      _id: id,
      revokedAt: null,
      $or: [
        { usedTokenHashes: hash },
        { tokenHash: hash, rotationCount: { $gte: MAX_REFRESH_ROTATIONS } }
      ]
    }, { $set: { revokedAt: now } }),

    revokeWithRefreshToken: ({ id, hash, now }) => RefreshSession.updateOne({
      _id: id,
      revokedAt: null,
      $or: [{ tokenHash: hash }, { usedTokenHashes: hash }]
    }, { $set: { revokedAt: now } }),

    revokeById: ({ id, userId, now }) => RefreshSession.updateOne({
      _id: id, userId, revokedAt: null
    }, { $set: { revokedAt: now } }),

    findActiveSession: ({ id, userId, now }) => RefreshSession.findOne({
      _id: id,
      userId,
      revokedAt: null,
      expiresAt: { $gt: now }
    }).select('_id authEpoch').lean()
  };
}
