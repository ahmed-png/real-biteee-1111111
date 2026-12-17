'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const db = require('../utils/database');
const config = require('../config');
const depositCommand = require('../commands/economy/deposit');
const withdrawCommand = require('../commands/economy/withdraw');

test('deposit refuses to exceed the configured bank cap without debiting the wallet', async t => {
    const user = { balance: 500, bank: config.maxBankBalance };
    const mutations = [];
    t.mock.method(db, 'getUserData', () => user);
    t.mock.method(db, 'transferToBank', (...args) => { mutations.push(['transfer', ...args]); return false; });

    const replies = [];
    await depositCommand.execute({
        author: { id: 'deposit-cap-user' },
        async reply(content) { replies.push(content); },
    }, ['100']);

    assert.deepEqual(mutations, []);
    assert.equal(user.balance, 500);
    assert.match(replies[0], /مساحة البنك ما تكفي/);
});

test('deposit moves the same amount into the bank and out of the wallet', async t => {
    const user = { balance: 300, bank: 40 };
    const transactions = [];
    t.mock.method(db, 'getUserData', () => user);
    t.mock.method(db, 'transferToBank', (_id, amount) => {
        if (user.balance < amount || user.bank + amount > config.maxBankBalance) return false;
        user.balance -= amount;
        user.bank += amount;
        return true;
    });
    t.mock.method(db, 'addTransaction', (...args) => transactions.push(args));

    const replies = [];
    await depositCommand.execute({
        author: { id: 'deposit-valid-user' },
        async reply(content) { replies.push(content); },
    }, ['50']);

    assert.equal(user.balance, 250);
    assert.equal(user.bank, 90);
    assert.equal(transactions[0][2], 50);
    assert.equal(replies.length, 1);
});

test('withdraw refuses amounts that exceed wallet capacity without debiting the bank', async t => {
    const user = { balance: config.maxWalletBalance - 1, bank: 100 };
    const mutations = [];
    t.mock.method(db, 'getUserData', () => user);
    t.mock.method(db, 'transferFromBank', (...args) => { mutations.push(['transfer', ...args]); return false; });

    const replies = [];
    await withdrawCommand.execute({
        author: { id: 'withdraw-cap-user' },
        async reply(content) { replies.push(content); },
    }, ['2']);

    assert.deepEqual(mutations, []);
    assert.equal(user.bank, 100);
    assert.match(replies[0], /يتجاوز سعة المحفظة/);
});

test('withdraw transfers the same amount from the bank into the wallet', async t => {
    const user = { balance: 250, bank: 90 };
    const transactions = [];
    t.mock.method(db, 'getUserData', () => user);
    t.mock.method(db, 'transferFromBank', (_id, amount) => {
        if (user.bank < amount) return false;
        user.bank -= amount;
        user.balance += amount;
        return true;
    });
    t.mock.method(db, 'addTransaction', (...args) => transactions.push(args));

    const replies = [];
    await withdrawCommand.execute({
        author: { id: 'withdraw-valid-user' },
        async reply(content) { replies.push(content); },
    }, ['50']);

    assert.equal(user.balance, 300);
    assert.equal(user.bank, 40);
    assert.equal(transactions[0][2], 50);
    assert.equal(replies.length, 1);
});
