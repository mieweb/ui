/* global Buffer, process */
import { timingSafeEqual } from 'node:crypto';
import { Meteor } from 'meteor/meteor';
import { createSuperChatServer } from '@mieweb/superchat-server';
import { registerSuperChat } from '@mieweb/superchat-server/meteor';
import { labStore } from './lab-store.mjs';
import { roomStoreClient } from './room-store-client.mjs';

// Only the local lab gateway can select a synthetic participant. Never expose
// this process on a public port or include its secret in a client bundle.
const secret = Buffer.from(process.env.SC_LAB_METEOR_SECRET ?? '');
if (process.env.BIND_IP !== '127.0.0.1' || secret.length < 32) {
  throw new Error('Set BIND_IP=127.0.0.1 and a random SC_LAB_METEOR_SECRET.');
}

Meteor.methods({
  async 'lab.identify'(token, actorId) {
    const supplied = Buffer.from(typeof token === 'string' ? token : '');
    if (
      supplied.length !== secret.length ||
      !timingSafeEqual(supplied, secret) ||
      typeof actorId !== 'string' ||
      !actorId.trim() ||
      actorId.length > 256
    ) {
      throw new Meteor.Error(403, 'Access denied');
    }
    await this.setUserId(actorId);
  },
});

const gatewayStore = roomStoreClient(process.env.SC_LAB_METEOR_SECRET);
const chat = createSuperChatServer({
  store:
    process.env.SC_LAB_PERSISTENT === '1'
      ? gatewayStore
      : labStore(gatewayStore),
  // The gateway scopes each lab run to its own thread and authorizes the actor.
  authorize: (actorId) => Boolean(actorId),
});
registerSuperChat(Meteor, chat);
