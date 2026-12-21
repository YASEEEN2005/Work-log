import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { User } from './models/User.js';
import { istNow } from './utils/time.js';

const SALT_ROUNDS = 10;

export async function seedUsers() {
  const today = istNow().date;

  for (const spec of config.USERS) {
    const existing = await User.findOne({ envSlot: spec.envSlot });
    if (!existing) {
      const passwordHash = await bcrypt.hash(spec.password, SALT_ROUNDS);
      await User.create({
        envSlot: spec.envSlot,
        username: spec.username,
        name: spec.name,
        passwordHash,
        tokenVersion: 0,
        startDate: today,
      });
      console.log(`Seeded user slot ${spec.envSlot}: ${spec.username}`);
      continue;
    }

    let changed = false;
    if (!existing.usernameCustomized && existing.username !== spec.username) {
      existing.username = spec.username;
      changed = true;
    }
    if (!existing.nameCustomized && existing.name !== spec.name) {
      existing.name = spec.name;
      changed = true;
    }
    if (!existing.passwordCustomized) {
      const passwordMatches = await bcrypt.compare(spec.password, existing.passwordHash);
      if (!passwordMatches) {
        existing.passwordHash = await bcrypt.hash(spec.password, SALT_ROUNDS);
        existing.tokenVersion = (existing.tokenVersion ?? 0) + 1;
        changed = true;
        console.log(`Updated password for user slot ${spec.envSlot}: invalidated old sessions`);
      }
    }

    if (changed) {
      await existing.save();
    }
  }
}
