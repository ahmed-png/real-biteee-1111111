'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const db = require('../utils/database');
const config = require('../config');
const levels = require('../utils/levels');
const achievements = require('../utils/achievements');
const propertyCommand = require('../commands/economy/property');

test('level-up rewards credit only available wallet space and persist the level', t => {
    const user = { balance: config.maxWalletBalance - 100, level: 1, xp: 99 };
    const transactions = [];
    t.mock.method(db, 'getUserData', () => user);
    t.mock.method(db, 'addMoney', (_userId, amount) => {
        const credited = Math.min(amount, config.maxWalletBalance - user.balance);
        user.balance += credited;
        return credited;
    });
    t.mock.method(db, 'addTransaction', (...args) => transactions.push(args));
    t.mock.method(db, 'updateFields', (_userId, updates) => Object.assign(user, updates));

    const result = levels.addXP('level-cap-user', 1);

    assert.equal(result.leveledUp, true);
    assert.equal(result.newLevel, 2);
    assert.equal(result.reward, 100);
    assert.equal(user.balance, config.maxWalletBalance);
    assert.equal(user.xp, 100);
    assert.equal(transactions[0][2], 100);
});

test('achievement rewards do not overwrite wallet credits when achievement state is saved', t => {
    const user = {
        balance: config.maxWalletBalance - 100,
        achievements: [],
        stats: { gamesWon: 1 },
    };
    const transactions = [];
    t.mock.method(db, 'getUserData', () => user);
    t.mock.method(db, 'addMoney', (_userId, amount) => {
        const credited = Math.min(amount, config.maxWalletBalance - user.balance);
        user.balance += credited;
        return credited;
    });
    t.mock.method(db, 'addTransaction', (...args) => transactions.push(args));
    t.mock.method(db, 'updateFields', (_userId, updates) => Object.assign(user, updates));

    const unlocked = achievements.checkAchievements('achievement-cap-user');

    assert.ok(unlocked.some(achievement => achievement.id === 'first_win'));
    assert.ok(user.achievements.includes('first_win'));
    assert.equal(user.balance, config.maxWalletBalance);
    assert.equal(transactions[0][2], 100);
});

test('property collection preserves unpaid full days when wallet capacity is limited', async t => {
    const now = 2_000_000_000_000;
    const user = {
        balance: config.maxWalletBalance - 100,
        properties: { house: { lastCollected: now - 3 * 24 * 60 * 60 * 1000 } },
    };
    const transactions = [];
    t.mock.method(Date, 'now', () => now);
    t.mock.method(db, 'getUserData', () => user);
    t.mock.method(db, 'addMoney', (_userId, amount) => {
        const credited = Math.min(amount, config.maxWalletBalance - user.balance);
        user.balance += credited;
        return credited;
    });
    t.mock.method(db, 'updateFields', (_userId, updates) => Object.assign(user, updates));
    t.mock.method(db, 'addTransaction', (...args) => transactions.push(args));

    const replies = [];
    await propertyCommand.execute({
        author: { id: 'property-cap-user' },
        async reply(content) { replies.push(content); },
    }, ['collect']);

    assert.equal(user.balance, config.maxWalletBalance);
    assert.equal(user.properties.house.lastCollected, now - 24 * 60 * 60 * 1000);
    assert.equal(transactions[0][2], 100);
    assert.match(replies[0], /جمعت أرباح عقاراتك/);
});
