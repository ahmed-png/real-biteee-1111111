'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const db = require('../src/database/db');
const router = require('../src/api/routes/public');

function routeHandler(method, path) {
    const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]);
    assert.ok(route, `Missing ${method.toUpperCase()} ${path} route`);
    return route.route.stack.at(-1).handle;
}

function response() {
    return {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
}

function auction(overrides = {}) {
    return {
        id: 'auction-test',
        sellerId: 'seller',
        sellerName: 'seller',
        itemId: 'test-item',
        itemName: 'Test item',
        itemEmoji: '🎁',
        startingPrice: 100,
        currentPrice: 100,
        highestBidderId: null,
        highestBidderName: null,
        endsAt: Date.now() - 1,
        bids: [],
        ...overrides,
    };
}

test('expired auctions return the item instead of being silently discarded', t => {
    const users = {
        seller: { balance: 0, bank: 0, inventory: [] },
        viewer: { balance: 0, bank: 0, inventory: [] },
    };
    t.mock.method(db, 'getUserData', userId => users[userId]);
    t.mock.method(db, 'updateFields', (userId, fields) => Object.assign(users[userId], fields));

    router.activeAuctions.set('auction-test', auction());
    t.after(() => router.activeAuctions.delete('auction-test'));
    const res = response();

    routeHandler('get', '/auction')({ user: { userId: 'viewer' } }, res);

    assert.equal(router.activeAuctions.has('auction-test'), false);
    assert.equal(users.seller.inventory[0].itemId, 'test-item');
});

test('the current bidder only needs to debit the increase when raising their own bid', t => {
    const user = { balance: 100, bank: 0, inventory: [] };
    let debited = 0;
    t.mock.method(db, 'getUserData', userId => userId === 'bidder' ? user : { balance: 0, bank: 0, inventory: [] });
    t.mock.method(db, 'removeMoney', (_userId, amount) => {
        debited = amount;
        if (user.balance < amount) return false;
        user.balance -= amount;
        return true;
    });

    router.activeAuctions.set('auction-test', auction({
        endsAt: Date.now() + 60_000,
        currentPrice: 200,
        highestBidderId: 'bidder',
        highestBidderName: 'bidder',
    }));
    t.after(() => router.activeAuctions.delete('auction-test'));
    const res = response();

    routeHandler('post', '/auction/bid')({
        body: { auctionId: 'auction-test', amount: 300 },
        user: { userId: 'bidder', username: 'bidder' },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(debited, 100);
    assert.equal(user.balance, 0);
    assert.equal(router.activeAuctions.get('auction-test').currentPrice, 300);
});

test('a failed bid debit does not alter the auction leader or price', t => {
    t.mock.method(db, 'getUserData', () => ({ balance: 1000, bank: 0, inventory: [] }));
    t.mock.method(db, 'removeMoney', () => false);
    router.activeAuctions.set('auction-test', auction({ endsAt: Date.now() + 60_000 }));
    t.after(() => router.activeAuctions.delete('auction-test'));
    const res = response();

    routeHandler('post', '/auction/bid')({
        body: { auctionId: 'auction-test', amount: 200 },
        user: { userId: 'bidder', username: 'bidder' },
    }, res);

    assert.equal(res.statusCode, 400);
    assert.equal(router.activeAuctions.get('auction-test').currentPrice, 100);
    assert.equal(router.activeAuctions.get('auction-test').highestBidderId, null);
});

test('auction settlement credits the seller bank when their wallet is full', t => {
    const seller = { balance: db.LIMITS.MAX_WALLET, bank: 0, inventory: [] };
    const winner = { balance: 0, bank: 0, inventory: [] };
    const viewer = { balance: 0, bank: 0, inventory: [] };
    t.mock.method(db, 'getUserData', userId => userId === 'seller' ? seller : userId === 'winner' ? winner : viewer);
    t.mock.method(db, 'addMoney', (userId, amount) => {
        const user = userId === 'seller' ? seller : winner;
        const credited = Math.min(amount, db.LIMITS.MAX_WALLET - user.balance);
        user.balance += credited;
        return credited;
    });
    t.mock.method(db, 'addMoneyToBank', (userId, amount) => {
        const user = userId === 'seller' ? seller : winner;
        const credited = Math.min(amount, db.LIMITS.MAX_BANK - user.bank);
        user.bank += credited;
        return credited;
    });
    t.mock.method(db, 'updateFields', (userId, fields) => Object.assign(userId === 'seller' ? seller : winner, fields));
    t.mock.method(db, 'addTransaction', () => {});

    router.activeAuctions.set('auction-test', auction({
        highestBidderId: 'winner',
        highestBidderName: 'winner',
        currentPrice: 500,
    }));
    t.after(() => router.activeAuctions.delete('auction-test'));
    const res = response();

    routeHandler('get', '/auction')({ user: { userId: 'viewer' } }, res);

    assert.equal(seller.bank, 500);
    assert.equal(winner.inventory[0].itemId, 'test-item');
    assert.equal(router.activeAuctions.has('auction-test'), false);
});
