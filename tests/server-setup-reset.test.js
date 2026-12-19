'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ChannelType } = require('discord.js');
const serverSetup = require('../commands/moderation/server-setup');
const channelResolver = require('../utils/channel-resolver');

test('reset deletes every old channel type but preserves the command channel until completion', async () => {
    const deleted = [];
    const types = [
        ChannelType.GuildText,
        ChannelType.GuildAnnouncement,
        ChannelType.GuildVoice,
        ChannelType.GuildStageVoice,
        ChannelType.GuildForum,
        ChannelType.GuildCategory,
    ];
    const channels = types.map((type, index) => ({
        id: `old-${index}`,
        name: `old-channel-${index}`,
        type,
        async delete() { deleted.push(this.id); },
    }));
    const commandChannel = {
        id: 'command-channel',
        name: 'command-channel',
        type: ChannelType.GuildText,
        async delete() { deleted.push(this.id); },
    };
    const fetched = new Map([...channels, commandChannel].map(channel => [channel.id, channel]));
    let fetchedChannels = false;
    const results = { errors: 0, cleanupFailures: [] };

    await serverSetup.deleteExistingChannels({
        channels: {
            cache: new Map(),
            async fetch() { fetchedChannels = true; return fetched; },
        },
    }, commandChannel, results);

    assert.equal(fetchedChannels, true);
    assert.equal(deleted.includes(commandChannel.id), false);
    assert.deepEqual(deleted.at(-1), 'old-5');
    assert.equal(deleted.length, channels.length);
    assert.equal(results.errors, 0);
    assert.deepEqual(results.cleanupFailures, []);
});

test('reset records failed deletions and continues cleaning the rest of the server', async () => {
    const deleted = [];
    const channels = [
        {
            id: 'keep-failing',
            name: 'old-forum',
            type: ChannelType.GuildForum,
            async delete() { throw new Error('missing permission'); },
        },
        {
            id: 'delete-category',
            name: 'old-category',
            type: ChannelType.GuildCategory,
            async delete() { deleted.push(this.id); },
        },
    ];
    const results = { errors: 0, cleanupFailures: [] };

    await serverSetup.deleteExistingChannels({
        channels: {
            cache: new Map(channels.map(channel => [channel.id, channel])),
        },
    }, null, results);

    assert.deepEqual(deleted, ['delete-category']);
    assert.equal(results.errors, 1);
    assert.deepEqual(results.cleanupFailures, [{
        name: 'old-forum',
        id: 'keep-failing',
        reason: 'missing permission',
    }]);
    assert.throws(() => serverSetup.assertCleanupComplete(results), /ما أنشأت هيكل جديد/);
});

test('reset refuses to start when the bot itself lacks channel-management permission', async () => {
    let fetchedChannels = false;
    await assert.rejects(
        serverSetup.deleteExistingChannels({
            members: { me: { permissions: { has: () => false } } },
            channels: {
                cache: new Map(),
                async fetch() { fetchedChannels = true; return new Map(); },
            },
        }, null, { errors: 0, cleanupFailures: [] }),
        /Manage Channels/,
    );
    assert.equal(fetchedChannels, false);
});

test('reset does not create a replacement structure when channel discovery fails', async () => {
    let deleted = false;
    await assert.rejects(
        serverSetup.deleteExistingChannels({
            channels: {
                cache: new Map([['old-channel', {
                    id: 'old-channel',
                    type: ChannelType.GuildText,
                    async delete() { deleted = true; },
                }]]),
                async fetch() { throw new Error('Discord unavailable'); },
            },
        }, null, { errors: 0, cleanupFailures: [] }),
        /Discord unavailable/,
    );
    assert.equal(deleted, false);
});

test('new server channel names are consistent English slugs with Iraqi Arabic descriptions', () => {
    const structure = serverSetup.buildServerStructure();
    const channels = structure.categories.flatMap(category => category.channels);

    assert.ok(structure.categories.every(category => /^[0-9]{2}・[A-Z &]+$/.test(category.name)));
    assert.ok(channels.every(channel => /^[a-z0-9-]+$/.test(channel.name)));
    assert.ok(channels.every(channel => /[\u0600-\u06FF]/.test(channel.topic || '')));
    assert.ok(channels.some(channel => channel.name === 'general-chat'));
    assert.ok(channels.some(channel => channel.name === 'pubg-voice'));
    assert.ok(channels.some(channel => channel.name === 'welcome' && channel.dbKey === 'welcomeChannel'));
    assert.ok(channels.some(channel => channel.name === 'announcements' && channel.dbKey === 'announcementsChannel'));
    assert.ok(channels.some(channel => channel.name === 'birthdays' && channel.dbKey === 'birthdaysChannel'));
    assert.ok(channels.some(channel =>
        channel.name === 'color-roles' &&
        channel.dbKey === 'colorsChannel' &&
        channel.dbKeys.includes('colorChannelId')
    ));
    assert.ok(channels.some(channel =>
        channel.name === 'audit-logs' &&
        channel.dbKey === 'logChannel' &&
        channel.dbKeys.includes('logChannelId')
    ));
    assert.ok(channels.some(channel => channel.name === 'security-logs' && channel.dbKey === 'securityLogChannelId'));
    assert.ok(channels.some(channel => channel.name === 'member-reports' && channel.dbKey === 'reportsChannel'));
    const voiceRooms = channels.filter(channel => channel.type === ChannelType.GuildVoice);
    assert.ok(voiceRooms.some(channel =>
        channel.name === 'create-your-room' &&
        channel.dbKey === 'autoVoiceChannelId' &&
        channel.topic.includes('ردهة صوتية')
    ));
    assert.ok(voiceRooms.every(channel => /^[a-z0-9-]+$/.test(channel.name)));
    assert.ok(structure.categories.some(category =>
        category.name === '07・PRIVATE ROOMS' && category.dbKey === 'roomsCategoryId'
    ));
});

test('channel lookup fallbacks recognize the refreshed channel names', () => {
    assert.ok(channelResolver.CHANNEL_NAMES.announcementsChannel.includes('announcements'));
    assert.ok(channelResolver.CHANNEL_NAMES.botChannel.includes('bot-commands'));
    assert.ok(channelResolver.CHANNEL_NAMES.roomsChannel.includes('room-guide'));
    assert.ok(channelResolver.CHANNEL_NAMES.logChannel.includes('audit-logs'));
});
