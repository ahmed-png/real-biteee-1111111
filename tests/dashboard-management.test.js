'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-for-dashboard-management';
process.env.DASHBOARD_KEY = 'test-dashboard-key';
process.env.OWNER_ID = 'test-owner';

const express = require('express');
const auth = require('../src/api/routes/auth');
const botSettings = require('../utils/bot-settings');
const appLogger = require('../utils/app-logger');
const iraqiResponseLibrary = require('../utils/iraqi-responses');
const db = require('../src/database/db');
const botOwnerRouter = require('../src/api/routes/bot-owner');
const serverOwnerRouter = require('../src/api/routes/server-owner');

const commandActions = [];
const roleActions = [];
const commands = new Map([['ping', { name: 'ping' }]]);
const role = {
    id: '222222222222222222',
    name: 'Member',
    managed: false,
    guild: { id: '111111111111111111' },
    comparePositionTo: () => -1,
};
const botMember = {
    permissions: { has: () => true },
    roles: { highest: { position: 5 } },
};
const targetMember = {
    id: '333333333333333333',
    user: { tag: 'target#0001' },
    roles: {
        highest: { comparePositionTo: () => -1 },
        add: async () => roleActions.push('add'),
        remove: async () => roleActions.push('remove'),
    },
};
const guild = {
    id: role.guild.id,
    ownerId: '444444444444444444',
    roles: { fetch: async id => id === role.id ? role : null },
    members: {
        me: botMember,
        fetch: async id => id === '333333333333333333' ? targetMember : null,
        fetchMe: async () => botMember,
    },
};
const client = {
    commands,
    isReady: () => true,
    guilds: { fetch: async id => id === guild.id ? guild : null },
};

const app = express();
app.use(express.json());
app.set('client', client);
app.use('/api/bot-owner', botOwnerRouter);
app.use('/server/:guildId', serverOwnerRouter);

const token = jwt.sign({ role: 'bot_owner', userId: 'test-owner' }, auth.JWT_SECRET);
let server;
let baseUrl;
const originalDisableCommand = botSettings.disableCommand;
const originalEnableCommand = botSettings.enableCommand;

test.before(async () => {
    botSettings.disableCommand = command => commandActions.push(['disable', command]);
    botSettings.enableCommand = command => commandActions.push(['enable', command]);
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
    botSettings.disableCommand = originalDisableCommand;
    botSettings.enableCommand = originalEnableCommand;
    if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

function request(path, options = {}) {
    return fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
            authorization: `Bearer ${token}`,
            ...(options.body ? { 'content-type': 'application/json' } : {}),
            ...options.headers,
        },
    });
}

test('bot-owner command control rejects unknown commands and applies valid changes', async () => {
    const unknown = await request('/api/bot-owner/command', {
        method: 'POST',
        body: JSON.stringify({ command: 'missing', action: 'disable' }),
    });
    assert.equal(unknown.status, 404);

    const disabled = await request('/api/bot-owner/command', {
        method: 'POST',
        body: JSON.stringify({ command: 'PING', action: 'disable' }),
    });
    assert.equal(disabled.status, 200);
    assert.deepEqual(await disabled.json(), { success: true, command: 'ping', disabled: true });

    const enabled = await request('/api/bot-owner/command', {
        method: 'POST',
        body: JSON.stringify({ command: 'ping', action: 'enable' }),
    });
    assert.equal(enabled.status, 200);
    assert.deepEqual(commandActions, [['disable', 'ping'], ['enable', 'ping']]);
});

test('bot-owner economy control validates amounts, actions, and wallet limits', async () => {
    const userId = '123456789012345678';
    const user = { userId, balance: 49_999_900 };
    const originalGetUserData = db.getUserData;
    const originalAddMoney = db.addMoney;
    const originalRemoveMoney = db.removeMoney;
    const originalUpdateUserData = db.updateUserData;
    const originalAddTransaction = db.addTransaction;
    const mutations = [];
    db.getUserData = () => user;
    db.addMoney = (_id, amount) => {
        mutations.push(['add', amount]);
        user.balance += amount;
        return amount;
    };
    db.removeMoney = (_id, amount) => {
        mutations.push(['remove', amount]);
        user.balance -= amount;
        return true;
    };
    db.updateUserData = (_id, updates) => {
        mutations.push(['set', updates.balance]);
        Object.assign(user, updates);
    };
    db.addTransaction = (...args) => mutations.push(['transaction', ...args]);

    try {
        const invalidAction = await request('/api/bot-owner/economy', {
            method: 'POST',
            body: JSON.stringify({ userId, amount: 10, action: 'credit' }),
        });
        const fractional = await request('/api/bot-owner/economy', {
            method: 'POST',
            body: JSON.stringify({ userId, amount: 0.5, action: 'add' }),
        });
        const overCap = await request('/api/bot-owner/economy', {
            method: 'POST',
            body: JSON.stringify({ userId, amount: 101, action: 'add' }),
        });
        assert.equal(invalidAction.status, 400);
        assert.equal(fractional.status, 400);
        assert.equal(overCap.status, 400);
        assert.deepEqual(mutations, []);

        const added = await request('/api/bot-owner/economy', {
            method: 'POST',
            body: JSON.stringify({ userId, amount: 100, action: 'add' }),
        });
        assert.equal(added.status, 200);
        assert.equal((await added.json()).balance, 50_000_000);
        assert.equal(mutations[0][0], 'add');
        assert.equal(mutations.at(-1)[0], 'transaction');
    } finally {
        db.getUserData = originalGetUserData;
        db.addMoney = originalAddMoney;
        db.removeMoney = originalRemoveMoney;
        db.updateUserData = originalUpdateUserData;
        db.addTransaction = originalAddTransaction;
    }
});

test('bot-owner announcements suppress mass mentions and reject oversized messages', async () => {
    const channelId = '234567890123456789';
    const sent = [];
    const originalChannels = client.channels;
    client.channels = {
        fetch: async id => id === channelId
            ? { isTextBased: () => true, send: async payload => sent.push(payload) }
            : null,
    };

    try {
        const oversized = await request('/api/bot-owner/announce', {
            method: 'POST',
            body: JSON.stringify({ channelId, message: 'x'.repeat(2001) }),
        });
        assert.equal(oversized.status, 400);

        const sentResponse = await request('/api/bot-owner/announce', {
            method: 'POST',
            body: JSON.stringify({ channelId, message: '@everyone maintenance soon' }),
        });
        assert.equal(sentResponse.status, 200);
        assert.deepEqual(sent, [{
            content: '@everyone maintenance soon',
            allowedMentions: { parse: [] },
        }]);
    } finally {
        if (originalChannels === undefined) delete client.channels;
        else client.channels = originalChannels;
    }
});

test('bot-owner stats exposes canonical commands and their disabled state', async () => {
    const originalGet = botSettings.get;
    const originalGetAll = botSettings.getAll;
    const originalGetLeaderboard = db.getLeaderboard;
    const originalIsReady = client.isReady;
    botSettings.get = key => key === 'disabledCommands' ? ['ping'] : originalGet(key);
    botSettings.getAll = () => ({ disabledCommands: ['ping'] });
    db.getLeaderboard = () => [];
    client.isReady = () => false;
    appLogger.info('dashboard-log-visible-test');

    try {
        const response = await request('/api/bot-owner/stats');
        const data = await response.json();

        assert.equal(response.status, 200);
        assert.deepEqual(data.stats.commands.find(command => command.name === 'ping'), {
            name: 'ping',
            aliases: [],
            description: '',
            ownerOnly: false,
            disabled: true,
        });
        assert.ok(data.stats.logs.some(line => line.includes('dashboard-log-visible-test')));
    } finally {
        botSettings.get = originalGet;
        botSettings.getAll = originalGetAll;
        db.getLeaderboard = originalGetLeaderboard;
        client.isReady = originalIsReady;
    }
});

test('bot-owner automatic replies dashboard includes the ready Iraqi response catalog', async () => {
    const response = await request('/api/bot-owner/responses');
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.success, true);
    assert.ok(result.defaultResponses.length >= 150 && result.defaultResponses.length <= 160);
});

test('server-owner role control blocks roles at or above the bot hierarchy', async () => {
    role.comparePositionTo = () => 0;
    const response = await request(`/server/${guild.id}/roles/manage`, {
        method: 'POST',
        body: JSON.stringify({
            roleId: role.id,
            userId: '333333333333333333',
            action: 'add',
        }),
    });

    assert.equal(response.status, 403);
    assert.equal((await response.json()).success, false);
    assert.deepEqual(roleActions, []);
    role.comparePositionTo = () => -1;
});

test('server-owner role control blocks members at or above the bot hierarchy', async () => {
    targetMember.roles.highest.comparePositionTo = () => 0;
    const response = await request(`/server/${guild.id}/roles/manage`, {
        method: 'POST',
        body: JSON.stringify({
            roleId: role.id,
            userId: '333333333333333333',
            action: 'add',
        }),
    });

    assert.equal(response.status, 403);
    assert.deepEqual(roleActions, []);
    targetMember.roles.highest.comparePositionTo = () => -1;
});

test('server-owner role control applies a manageable role to a guild member', async () => {
    const response = await request(`/server/${guild.id}/roles/manage`, {
        method: 'POST',
        body: JSON.stringify({
            roleId: role.id,
            userId: '333333333333333333',
            action: 'add',
        }),
    });

    assert.equal(response.status, 200);
    assert.equal((await response.json()).success, true);
    assert.deepEqual(roleActions, ['add']);
});

test('server-owner Iraqi response library returns about 150 editable per-guild replies', async () => {
    const responsesGuildId = '999000000000000001';
    const originalGetGuildData = db.getGuildData;
    const originalUpdateGuildData = db.updateGuildData;
    const guildData = { iraqiResponsesEnabled: true, iraqiResponses: [] };
    db.getGuildData = () => guildData;
    db.updateGuildData = (_guildId, updates) => Object.assign(guildData, updates);

    try {
        const defaultsResponse = await request(`/server/${responsesGuildId}/iraqi-responses`);
        const defaults = await defaultsResponse.json();

        assert.equal(defaultsResponse.status, 200);
        assert.equal(defaults.success, true);
        assert.equal(defaults.enabled, true);
        assert.ok(defaults.responses.length >= 150 && defaults.responses.length <= 160);
        assert.equal(defaults.responses.length, iraqiResponseLibrary.DEFAULT_IRAQI_RESPONSES.length);

        const responses = defaults.responses.map(item => ({ ...item }));
        responses[0] = {
            ...responses[0],
            trigger: 'هلا اختبار',
            response: 'هلا بيك، هذا رد خاص بالسيرفر.',
            enabled: false,
        };
        const savedResponse = await request(`/server/${responsesGuildId}/iraqi-responses`, {
            method: 'POST',
            body: JSON.stringify({ enabled: false, responses }),
        });

        const saved = await savedResponse.json();

        assert.equal(savedResponse.status, 200);
        assert.equal(saved.success, true);
        assert.equal(saved.enabled, false);
        assert.equal(saved.responses[0].trigger, 'هلا اختبار');
        assert.equal(saved.responses[0].enabled, false);

        const reloaded = await (await request(`/server/${responsesGuildId}/iraqi-responses`)).json();
        assert.equal(reloaded.enabled, false);
        assert.equal(reloaded.responses[0].response, 'هلا بيك، هذا رد خاص بالسيرفر.');

        const duplicated = [...responses];
        duplicated[1] = { ...duplicated[1], trigger: responses[0].trigger };
        const rejected = await request(`/server/${responsesGuildId}/iraqi-responses`, {
            method: 'POST',
            body: JSON.stringify({ enabled: true, responses: duplicated }),
        });
        assert.equal(rejected.status, 400);
    } finally {
        db.getGuildData = originalGetGuildData;
        db.updateGuildData = originalUpdateGuildData;
    }
});

test('server-owner automatic replies are stored only under the requested guild', async () => {
    const originalGetGuildData = db.getGuildData;
    const originalUpdateGuildData = db.updateGuildData;
    const guilds = new Map();
    const updates = [];
    db.getGuildData = guildId => {
        if (!guilds.has(guildId)) guilds.set(guildId, { serverAutoResponsesEnabled: true, serverAutoResponses: [] });
        return guilds.get(guildId);
    };
    db.updateGuildData = (guildId, changes) => {
        updates.push({ guildId, changes });
        Object.assign(db.getGuildData(guildId), changes);
    };

    try {
        const guildId = '999000000000000002';
        const response = await request(`/server/${guildId}/automatic-responses`, {
            method: 'POST',
            body: JSON.stringify({
                enabled: true,
                responses: [{
                    id: 'welcome-rule',
                    trigger: 'قوانين السيرفر',
                    response: 'تفضل، هاي قوانين السيرفر.',
                    exactMatch: true,
                    enabled: true,
                }],
            }),
        });
        const saved = await response.json();

        assert.equal(response.status, 200);
        assert.equal(saved.success, true);
        assert.equal(updates[0].guildId, guildId);
        assert.equal(guilds.get(guildId).serverAutoResponses[0].trigger, 'قوانين السيرفر');

        const reloaded = await (await request(`/server/${guildId}/automatic-responses`)).json();
        assert.equal(reloaded.responses[0].response, 'تفضل، هاي قوانين السيرفر.');
        const otherGuild = await (await request('/server/999000000000000003/automatic-responses')).json();
        assert.equal(otherGuild.responses.length, 0);

        const invalid = await request(`/server/${guildId}/automatic-responses`, {
            method: 'POST',
            body: JSON.stringify({ enabled: true, responses: [{
                id: 'bad-rule',
                trigger: 'هلا',
                response: 'رد',
                exactMatch: 'yes',
                enabled: true,
            }] }),
        });
        assert.equal(invalid.status, 400);
    } finally {
        db.getGuildData = originalGetGuildData;
        db.updateGuildData = originalUpdateGuildData;
    }
});
