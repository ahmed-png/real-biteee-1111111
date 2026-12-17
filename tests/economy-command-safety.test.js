'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const database = require('../utils/database');
const coreDatabase = require('../src/database/db');
const config = require('../config');
const miniGames = require('../commands/games/minigames');
const marketCommand = require('../commands/economy/market');
const stocksCommand = require('../commands/economy/stocks');

function loadCasinoCommand(t) {
    const commandPath = require.resolve('../commands/economy/casino');
    delete require.cache[commandPath];
    t.after(() => { delete require.cache[commandPath]; });
    return require(commandPath);
}

function loadTournamentModule(t) {
    const modulePath = require.resolve('../commands/games/tournaments');
    delete require.cache[modulePath];
    t.after(() => { delete require.cache[modulePath]; });
    return require(modulePath);
}

test('roulette rejects invalid or non-positive bets without changing the balance', async t => {
    let updateCalls = 0;
    t.mock.method(database, 'getUserData', () => ({ balance: 1000 }));
    t.mock.method(database, 'updateFields', () => { updateCalls++; });
    const casinoCommand = loadCasinoCommand(t);

    for (const bet of ['-100', '0', '1.5', 'not-a-number']) {
        const replies = [];
        await casinoCommand.execute({
            author: { id: 'test-user' },
            async reply(content) { replies.push(content); }
        }, ['roulette', 'red', bet]);

        assert.match(replies[0], /مبلغ الرهان/);
    }

    assert.equal(updateCalls, 0);
});

test('roulette reports only winnings actually credited when the wallet reaches its cap', async t => {
    const user = { balance: config.maxWalletBalance - 100 };
    const transactions = [];
    t.mock.method(Math, 'random', () => 0);
    t.mock.method(database, 'getUserData', () => user);
    t.mock.method(database, 'removeMoney', (_userId, amount) => {
        if (user.balance < amount) return false;
        user.balance -= amount;
        return true;
    });
    t.mock.method(database, 'addMoney', (_userId, amount) => {
        const credited = Math.min(amount, config.maxWalletBalance - user.balance);
        user.balance += credited;
        return credited;
    });
    t.mock.method(database, 'addTransaction', (...args) => transactions.push(args));
    const casinoCommand = loadCasinoCommand(t);
    const replies = [];

    await casinoCommand.execute({
        author: { id: 'wallet-cap-roulette' },
        async reply(payload) { replies.push(payload); },
    }, ['roulette', 'green', '100']);

    const payoutField = replies[0].embeds[0].data.fields.find(field => field.name === '🏆 انضاف لمحفظتك');
    assert.match(payoutField.value, /\+٢٠٠/);
    assert.equal(user.balance, config.maxWalletBalance);
    assert.equal(transactions[0][2], 200);
});

test('crash cashout is credited once and is not paid again at crash settlement', async t => {
    let now = 1_000_000;
    let intervalCallback;
    let collectCallback;
    const payouts = [];
    t.mock.method(Date, 'now', () => now);
    t.mock.method(Math, 'random', () => 0);
    t.mock.method(globalThis, 'setInterval', callback => {
        intervalCallback = callback;
        return 1;
    });
    t.mock.method(globalThis, 'clearInterval', () => {});
    t.mock.method(globalThis, 'setTimeout', () => 1);
    t.mock.method(globalThis, 'clearTimeout', () => {});
    t.mock.method(database, 'getUserData', () => ({ balance: 1000 }));
    t.mock.method(database, 'removeMoney', () => true);
    t.mock.method(database, 'addMoney', (userId, amount) => {
        payouts.push({ userId, amount });
        return amount;
    });
    t.mock.method(database, 'addTransaction', () => {});
    t.mock.method(coreDatabase, 'getUserData', () => ({ balance: 1000 }));
    t.mock.method(coreDatabase, 'updateUserData', () => ({ balance: 1000 }));
    t.mock.method(coreDatabase, 'updateFields', () => ({ balance: 1000 }));
    t.mock.method(coreDatabase, 'removeMoney', () => true);
    t.mock.method(coreDatabase, 'addMoney', (userId, amount) => {
        payouts.push({ userId, amount });
        return amount;
    });
    t.mock.method(coreDatabase, 'addTransaction', () => {});
    const casinoCommand = loadCasinoCommand(t);

    const gameMessage = {
        async edit() {},
        createMessageComponentCollector() {
            return {
                on(event, callback) {
                    if (event === 'collect') collectCallback = callback;
                    return this;
                },
                stop() {}
            };
        }
    };
    const message = {
        author: { id: 'test-user' },
        channel: { id: 'test-channel' },
        async reply() { return gameMessage; }
    };

    await casinoCommand.execute(message, ['crash', '100']);
    await collectCallback({
        customId: 'crash_cashout_test-user',
        user: { id: 'test-user' },
        async reply() {},
        async update() {}
    });

    now += 1000;
    await intervalCallback();
    assert.equal(payouts.length, 1);
    assert.equal(payouts[0].userId, 'test-user');
});

test('tournaments reject negative fees and do not register players when a fee debit fails', async t => {
    t.mock.method(database, 'getUserData', () => ({ balance: 1000 }));
    t.mock.method(database, 'removeMoney', () => false);
    t.mock.method(coreDatabase, 'getUserData', () => ({ balance: 1000 }));
    t.mock.method(coreDatabase, 'removeMoney', () => false);
    const { tournamentSystem } = loadTournamentModule(t);

    const initialSize = tournamentSystem.activeTournaments.size;
    await assert.rejects(
        tournamentSystem.createTournament({ id: 'test-guild' }, { entryFee: -100 }),
        /رسوم الاشتراك/
    );
    assert.equal(tournamentSystem.activeTournaments.size, initialSize);

    const tournamentId = `test-${Date.now()}`;
    const tournament = {
        id: tournamentId,
        entryFee: -100,
        prizePool: 0,
        maxPlayers: 8,
        participants: [],
        status: 'registration'
    };
    tournamentSystem.activeTournaments.set(tournamentId, tournament);
    const invalidFee = await tournamentSystem.registerPlayer(tournamentId, 'test-user', 'Tester');
    assert.equal(invalidFee.success, false);
    assert.equal(tournament.prizePool, 0);
    assert.equal(tournament.participants.length, 0);

    tournament.entryFee = 100;
    const debitFailure = await tournamentSystem.registerPlayer(tournamentId, 'test-user', 'Tester');
    assert.equal(debitFailure.success, false);
    assert.equal(tournament.prizePool, 0);
    assert.equal(tournament.participants.length, 0);
    tournamentSystem.activeTournaments.delete(tournamentId);
});

test('speed challenge requires an exact normalized answer', () => {
    assert.equal(miniGames.isCorrectSpeedAnswer(' أَلْقَاهِرَة! ', 'القاهرة'), true);
    assert.equal(miniGames.isCorrectSpeedAnswer('مو القاهرة', 'القاهرة'), false);
});

test('mini-game penalties and rewards report only the amount actually transferred', t => {
    const debits = [];
    const transactions = [];
    t.mock.method(database, 'getUserData', () => ({ balance: 35 }));
    t.mock.method(database, 'removeMoney', (_userId, amount) => {
        debits.push(amount);
        return true;
    });
    t.mock.method(database, 'addMoney', (_userId, amount) => Math.min(amount, 12));
    t.mock.method(database, 'addTransaction', (_userId, type, amount) => transactions.push({ type, amount }));

    assert.equal(miniGames.chargeGamePenalty('player', 100), 35);
    assert.equal(miniGames.awardGameReward('player', 50, 'mini', 'reward'), 12);
    assert.deepEqual(debits, [35]);
    assert.deepEqual(transactions, [{ type: 'mini', amount: 12 }]);
});

test('mini-game penalty reports no debit when the balance is empty or debit fails', t => {
    let balance = 0;
    let debitSucceeds = false;
    t.mock.method(database, 'getUserData', () => ({ balance }));
    t.mock.method(database, 'removeMoney', () => debitSucceeds);
    assert.equal(miniGames.chargeGamePenalty('player', 100), 0);

    balance = 25;
    assert.equal(miniGames.chargeGamePenalty('player', 25), 0);
});

test('simulated market commands reject invalid trade quantities without changing balances or holdings', async t => {
    const mutations = [];
    t.mock.method(database, 'getUserData', () => ({
        balance: 1000,
        portfolio: { gold: { quantity: 2, avgBuyPrice: 5000, totalInvested: 10000 } },
        stocks: { AAPL: 2 },
    }));
    t.mock.method(database, 'removeMoney', (...args) => { mutations.push(['remove', ...args]); return true; });
    t.mock.method(database, 'addMoney', (...args) => { mutations.push(['add', ...args]); return args[1]; });
    t.mock.method(database, 'updateFields', (...args) => mutations.push(['fields', ...args]));
    t.mock.method(database, 'updateUserData', (...args) => mutations.push(['user', ...args]));

    const replies = [];
    const message = {
        author: { id: 'paper-trader' },
        async reply(content) { replies.push(content); },
    };

    for (const quantity of ['0', '-1', '1.5', '2shares']) {
        await marketCommand.execute(message, ['buy', 'gold', quantity]);
        await marketCommand.execute(message, ['sell', 'gold', quantity]);
        await stocksCommand.execute(message, ['buy', 'AAPL', quantity]);
        await stocksCommand.execute(message, ['sell', 'AAPL', quantity]);
    }

    assert.equal(replies.length, 16);
    assert.deepEqual(mutations, []);
});

test('simulated asset sales refuse proceeds that would exceed the wallet cap', async t => {
    const user = {
        balance: config.maxWalletBalance - 1,
        portfolio: { gold: { quantity: 1, avgBuyPrice: 5000, totalInvested: 5000 } },
        stocks: { AAPL: 1 },
    };
    const mutations = [];
    t.mock.method(database, 'getUserData', () => user);
    t.mock.method(database, 'addMoney', (...args) => { mutations.push(['add', ...args]); return 1; });
    t.mock.method(database, 'removeMoney', (...args) => { mutations.push(['remove', ...args]); return true; });
    t.mock.method(database, 'updateFields', (...args) => mutations.push(['fields', ...args]));
    t.mock.method(database, 'updateUserData', (...args) => mutations.push(['user', ...args]));

    const replies = [];
    const message = {
        author: { id: 'wallet-limit-trader' },
        async reply(content) { replies.push(content); },
    };

    await marketCommand.execute(message, ['sell', 'gold', 'all']);
    await stocksCommand.execute(message, ['sell', 'AAPL', '1']);

    assert.equal(replies.length, 2);
    assert.deepEqual(mutations, []);
});
