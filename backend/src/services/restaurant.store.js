import { Restaurant } from '../models/restaurant.model.js';

function ownerScope(ownerId) {
  if (typeof ownerId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(ownerId)) {
    throw new Error('Verified restaurant owner scope is required');
  }
  return { ownerId, archivedAt: null };
}

const owned = ({ ownerId, id }) => ({ _id: id, ...ownerScope(ownerId) });

export function createMongoRestaurantStore(model = Restaurant) {
  return {
    create: (data, session) => {
      ownerScope(data.ownerId);
      return session ? model.create([data], { session }).then(([created]) => created) : model.create(data);
    },

    async listOwned({ ownerId, page, limit, status }) {
      const filter = ownerScope(ownerId);
      if (status !== undefined) filter.status = status;
      const [items, total] = await Promise.all([
        model.find(filter).sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit).limit(limit).lean(),
        model.countDocuments(filter)
      ]);
      return { items, total };
    },

    findOwned: scope => model.findOne(owned(scope)).lean(),

    // Both the tenant predicate and version guard must match the write itself.
    updateOwned: ({ ownerId, id, version, patch }) => model.findOneAndUpdate(
      { ...owned({ ownerId, id }), __v: version },
      { $set: patch, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true }
    ).lean(),

    archiveOwned: ({ ownerId, id, now }) => model.findOneAndUpdate(
      owned({ ownerId, id }),
      { $set: { status: 'inactive', archivedAt: now }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true }
    ).lean()
  };
}
