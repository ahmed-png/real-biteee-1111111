'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const axios = require('axios');
const database = require('../utils/database');
const okxPaperTrading = require('../src/services/okx-paper-trading.service');

test('OKX paper trades use public ticker data and never send real orders', async t => {
    let user = { paperTrading: null };
    const savedAccounts = [];
    const requests = [];
    t.mock.method(database, 'getUserData', () => user);
    t.mock.method(database, 'updateUserData', (_userId, updates) => {
        user = { ...user, ...updates };
        savedAccounts.push(updates.paperTrading);
        return user;
    });
    t.mock.method(axios, 'get', async (url, options) => {
        requests.push({ url, options });
        return {
            data: {
                code: '0',
                data: [{ instId: options.params.instId, last: '50000', ts: String(Date.now()) }],
            },
        };
    });

    const bought = await okxPaperTrading.executePaperTrade('paper-user', 'buy', 'BTC-USDT', 0.01);
    assert.equal(bought.fee, 0.5);
    assert.equal(bought.cashUsdt, 9499.5);

    const sold = await okxPaperTrading.executePaperTrade('paper-user', 'sell', 'BTC-USDT', 0.004);
    assert.equal(sold.realizedPnl, -0.4);
    assert.equal(sold.cashUsdt, 9699.3);
    assert.equal(user.paperTrading.positions['BTC-USDT'].quantity, 0.006);
    assert.equal(user.paperTrading.positions['BTC-USDT'].averageEntryPrice, 50050);
    assert.equal(user.balance, undefined);
    assert.equal(savedAccounts.length, 2);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://www.okx.com/api/v5/market/ticker');
    assert.deepEqual(requests[0].options.params, { instId: 'BTC-USDT' });
});

test('OKX paper trading rejects invalid instruments and quantities without persistence', async t => {
    let reads = 0;
    let writes = 0;
    t.mock.method(database, 'getUserData', () => { reads++; return { paperTrading: null }; });
    t.mock.method(database, 'updateUserData', () => { writes++; });
    t.mock.method(axios, 'get', async () => {
        throw new Error('Invalid inputs must not call OKX.');
    });

    assert.equal(okxPaperTrading.parseQuantity('-1'), null);
    assert.equal(okxPaperTrading.parseQuantity('0.000000001'), null);
    await assert.rejects(
        okxPaperTrading.executePaperTrade('paper-user', 'buy', 'BTC-USDT-SWAP', 0.01),
        /تدعم أزواج السوق الفوري/
    );
    await assert.rejects(
        okxPaperTrading.executePaperTrade('paper-user', 'buy', 'BTC-USDT', 0),
        /الكمية لازم تكون رقم موجب/
    );
    assert.equal(reads, 0);
    assert.equal(writes, 0);
});

test('OKX paper trade refuses buys that exceed the virtual USDT balance', async t => {
    const user = {
        paperTrading: { cashUsdt: 10, positions: {}, realizedPnl: 0, trades: [] },
    };
    let writes = 0;
    t.mock.method(database, 'getUserData', () => user);
    t.mock.method(database, 'updateUserData', () => { writes++; });
    t.mock.method(axios, 'get', async (_url, options) => ({
        data: {
            code: '0',
            data: [{ instId: options.params.instId, last: '50000', ts: String(Date.now()) }],
        },
    }));

    await assert.rejects(
        okxPaperTrading.executePaperTrade('paper-user', 'buy', 'ETH-USDT', 1),
        /رصيد المحاكاة ما يكفي/
    );
    assert.equal(user.paperTrading.cashUsdt, 10);
    assert.equal(writes, 0);
});
