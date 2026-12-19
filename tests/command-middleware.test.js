'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DISCORD_TOKEN = 'middleware-test-token';
process.env.OWNER_ID = 'middleware-test-owner';

const commandsMiddleware = require('../src/middleware/commands');
const botSettings = require('../utils/bot-settings');
const pollCommand = require('../commands/social/poll');
const serverSetupCommand = require('../commands/moderation/server-setup');
const { PermissionFlagsBits } = require('discord.js');
const config = require('../config');

function createMessage(content, { permissions = [] } = {}) {
    const replies = [];
    return {
        content,
        author: { id: 'middleware-test-user' },
        guild: { id: 'middleware-test-guild' },
        member: { permissions: { has: permission => permissions.includes(permission) } },
        client: {
            user: { username: 'TestBot', displayAvatarURL: () => null },
            commands: new Map(),
            aliases: new Map(),
        },
        mentions: { users: { size: 0 } },
        replies,
        reply: async message => replies.push(message),
    };
}

test('special poll aliases honor the bot-owner disabled-command setting', async t => {
    let executed = false;
    t.mock.method(botSettings, 'isCommandDisabled', commandName => commandName === 'poll');
    t.mock.method(pollCommand, 'execute', async () => { executed = true; });
    const message = createMessage('بول هل الاختبار يعمل؟ | نعم | لا');

    await commandsMiddleware(message);

    assert.equal(executed, false);
    assert.match(message.replies[0].embeds[0].data.description, /الأمر موقف/);
    assert.deepEqual(message.replies[0].allowedMentions, { parse: [] });
});

test('special server setup aliases enforce the command permission', async t => {
    let executed = false;
    t.mock.method(botSettings, 'isCommandDisabled', () => false);
    t.mock.method(serverSetupCommand, 'execute', async () => { executed = true; });
    const message = createMessage('تفعيل سيرفر');

    await commandsMiddleware(message);

    assert.equal(executed, false);
    assert.match(message.replies[0].embeds[0].data.description, /ما عندك صلاحية/);
});

test('special server setup aliases proceed for members with the required permission', async t => {
    let executed = false;
    t.mock.method(botSettings, 'isCommandDisabled', () => false);
    t.mock.method(serverSetupCommand, 'execute', async () => { executed = true; });
    const message = createMessage('تفعيل سيرفر', {
        permissions: [PermissionFlagsBits.Administrator],
    });

    await commandsMiddleware(message);

    assert.equal(executed, true);
    assert.equal(message.replies.length, 0);
});

test('server reset aliases pass the reset mode to the setup command', async t => {
    let receivedOptions;
    t.mock.method(botSettings, 'isCommandDisabled', () => false);
    t.mock.method(serverSetupCommand, 'execute', async (_message, _args, options) => {
        receivedOptions = options;
    });
    const message = createMessage('اعادة تفعيل', {
        permissions: [PermissionFlagsBits.Administrator],
    });

    await commandsMiddleware(message);

    assert.deepEqual(receivedOptions, { isReset: true });
});

test('legacy command replies are presented as branded embeds without losing components', async t => {
    t.mock.method(botSettings, 'isCommandDisabled', () => false);
    const message = createMessage(`${config.prefix}ping`);
    const components = [{ type: 1, components: [] }];
    message.client.commands.set('ping', {
        name: 'ping',
        async execute(commandMessage) {
            await commandMessage.reply({ content: '✅ الرد سريع', components });
        },
    });

    await commandsMiddleware(message);

    assert.equal(message.replies.length, 1);
    assert.equal(message.replies[0].embeds[0].data.title, 'تمت العملية');
    assert.equal(message.replies[0].embeds[0].data.description, '✅ الرد سريع');
    assert.deepEqual(message.replies[0].components, components);
    assert.match(message.replies[0].embeds[0].data.footer.text, /TestBot.*ping/);
});
