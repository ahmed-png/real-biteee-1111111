'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ChannelType, Collection } = require('discord.js');
const db = require('../utils/database');
const roomCreator = require('../commands/moderation/room-creator');

const originalGetUserData = db.getUserData;
const originalRemoveMoney = db.removeMoney;
const originalAddTransaction = db.addTransaction;
const originalGetGuildData = db.getGuildData;
const originalUpdateGuildData = db.updateGuildData;
let fixtureSequence = 0;

test.after(() => {
    db.getUserData = originalGetUserData;
    db.removeMoney = originalRemoveMoney;
    db.addTransaction = originalAddTransaction;
    db.getGuildData = originalGetGuildData;
    db.updateGuildData = originalUpdateGuildData;
});

function createRoomFixture({ failVoiceCreation = false } = {}) {
    const userId = `987654321098${String(++fixtureSequence).padStart(6, '0')}`;
    const createdChannels = [];
    const replies = [];
    let removeMoneyCalls = 0;
    const category = {
        id: '123456789012345678',
        type: ChannelType.GuildCategory,
        name: '07・PRIVATE ROOMS',
    };
    const guild = {
        id: '234567890123456789',
        channels: {
            cache: new Collection([[category.id, category]]),
            create: async options => {
                if (failVoiceCreation && options.type === ChannelType.GuildVoice) {
                    throw new Error('voice permission denied');
                }
                const channel = {
                    ...options,
                    id: `${createdChannels.length + 3}45678901234567890`,
                    delete: async () => { channel.deleted = true; },
                    send: async payload => { channel.sent = payload; },
                    toString: () => `<#${channel.id}>`,
                };
                createdChannels.push(channel);
                guild.channels.cache.set(channel.id, channel);
                return channel;
            },
        },
        members: { cache: new Collection([[userId, { displayName: 'Test Member' }]]) },
        roles: { everyone: { id: 'everyone-id' } },
    };
    const message = {
        guild,
        author: { id: userId },
        reply: async payload => replies.push(payload),
    };

    db.getUserData = () => ({ balance: 5000 });
    db.removeMoney = () => { removeMoneyCalls++; };
    db.addTransaction = () => {};
    db.getGuildData = () => ({ roomsCategoryId: category.id });
    db.updateGuildData = () => {};

    return { message, userId, createdChannels, replies, getRemoveMoneyCalls: () => removeMoneyCalls };
}

test('custom room creation makes clean English text and voice channels', async () => {
    const fixture = createRoomFixture();

    await roomCreator.createRoom(fixture.message, 'غرفة الفريق', 'among us');

    assert.equal(fixture.createdChannels.length, 2);
    const [textChannel, voiceChannel] = fixture.createdChannels;
    assert.equal(textChannel.type, ChannelType.GuildText);
    assert.equal(voiceChannel.type, ChannelType.GuildVoice);
    assert.match(textChannel.name, /^room-among-us-\d{4}$/);
    assert.match(voiceChannel.name, /^voice-among-us-\d{4}$/);
    assert.doesNotMatch(voiceChannel.name, /[^a-z0-9-]/);
    assert.match(voiceChannel.topic, /ردهة .* الصوتية/);
    assert.equal(fixture.getRemoveMoneyCalls(), 1);
});

test('failed voice creation removes the partial text room and does not charge the member', async () => {
    const fixture = createRoomFixture({ failVoiceCreation: true });

    await roomCreator.createRoom(fixture.message, 'My Team', 'PUBG');

    assert.equal(fixture.createdChannels.length, 1);
    assert.equal(fixture.createdChannels[0].deleted, true);
    assert.equal(fixture.getRemoveMoneyCalls(), 0);
    assert.match(fixture.replies[0].content, /صلاحية إدارة القنوات/);
});
