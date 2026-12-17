'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const db = require('../utils/database');
const config = require('../config');
const shop = require('../utils/shop-handler');
const levels = require('../utils/levels');
const achievements = require('../utils/achievements');

test('shop button purchase debits safely and updates inventory without rewriting a stale balance', async t => {
    const [itemId, item] = Object.entries(config.shopItems)
        .find(([id, value]) => id !== 'profileColor' && Number.isSafeInteger(value.price) && Number.isFinite(value.duration));
    assert.ok(itemId, 'Expected a purchasable timed shop item');

    const user = {
        balance: item.price + 500,
        inventory: { old_item: { id: 'old_item', quantity: 1 } },
    };
    let updatedFields;
    t.mock.method(db, 'getUserData', () => user);
    t.mock.method(db, 'removeMoney', (_userId, amount) => {
        if (user.balance < amount) return false;
        user.balance -= amount;
        return true;
    });
    t.mock.method(db, 'updateFields', (_userId, fields) => {
        updatedFields = fields;
        Object.assign(user, fields);
    });
    t.mock.method(db, 'addTransaction', () => {});
    t.mock.method(levels, 'addXP', () => {});
    t.mock.method(achievements, 'checkAchievements', () => []);

    let reply;
    await shop.handleShopButton({
        customId: `buy_${itemId}`,
        user: { id: 'shop-user' },
        async reply(payload) { reply = payload; },
    });

    assert.ok(reply);
    assert.equal(user.balance, 500);
    assert.equal(Object.hasOwn(updatedFields, 'balance'), false);
    assert.ok(updatedFields.inventory.some(entry => entry.itemId === itemId));
    assert.ok(updatedFields.inventory.some(entry => entry.itemId === 'old_item'));
});
