'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoDb = require('../src/database/db');
const legacyDb = require('../utils/database');
const { Guild, User } = require('../src/database/models');

test('MongoDB database exposes the compatibility API', () => {
    assert.equal(typeof mongoDb.getUserData, 'function');
    assert.equal(typeof mongoDb.getAllGuilds, 'function');
    assert.equal(typeof legacyDb.getUserData, 'function');
    assert.equal(typeof legacyDb.setUserData, 'function');
});

test('money operations reject invalid amounts without touching storage', () => {
    assert.equal(mongoDb.addMoney('test-invalid-amount', 0), 0);
    assert.equal(mongoDb.addMoney('test-invalid-amount', -10), 0);
    assert.equal(mongoDb.removeMoney('test-invalid-amount', 0), false);
    assert.equal(mongoDb.transferMoney('same-user', 'same-user', 10), false);
});

test('wallet transfers roll back when the recipient cannot receive the full amount', async t => {
    let writeCount = 0;
    t.mock.method(User, 'updateOne', () => {
        writeCount++;
        return Promise.resolve();
    });
    const suffix = Date.now();
    const senderId = `transfer-sender-${suffix}`;
    const recipientId = `transfer-recipient-${suffix}`;

    mongoDb.updateUserData(senderId, { balance: 1000 });
    mongoDb.updateUserData(recipientId, { balance: 4_999_999 });

    assert.equal(mongoDb.transferMoney(senderId, recipientId, 100), false);
    assert.equal(mongoDb.getUserData(senderId).balance, 1000);
    assert.equal(mongoDb.getUserData(recipientId).balance, 4_999_999);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(writeCount > 0);
});

test('legacy loadDatabase reads the MongoDB cache interface', () => {
    const snapshot = legacyDb.loadDatabase();
    assert.equal(typeof snapshot.users, 'object');
    assert.equal(typeof snapshot.guilds, 'object');
});

test('guild updates persist in order so an older write cannot overwrite newer settings', async t => {
    let releaseFirstWrite;
    const firstWrite = new Promise(resolve => { releaseFirstWrite = resolve; });
    const writes = [];
    t.mock.method(Guild, 'create', () => { throw new Error('Guild defaults must use the queued upsert'); });
    t.mock.method(Guild, 'updateOne', (_filter, update) => {
        writes.push(update.$set);
        return writes.length === 1 ? firstWrite : Promise.resolve();
    });

    const guildId = `guild-write-order-${Date.now()}`;
    mongoDb.updateGuildData(guildId, { welcomeEnabled: true });
    mongoDb.updateGuildData(guildId, { antiLinkEnabled: true });

    await new Promise(resolve => setImmediate(resolve));
    assert.equal(writes.length, 1);
    releaseFirstWrite();
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(writes.length, 3);
    assert.equal(writes.at(-1).welcomeEnabled, true);
    assert.equal(writes.at(-1).antiLinkEnabled, true);
});
