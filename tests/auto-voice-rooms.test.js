'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ChannelType, Collection } = require('discord.js');
const db = require('../src/database/db');
const autoVoiceRooms = require('../utils/auto-voice-rooms');

const originalGetGuildData = db.getGuildData;
const originalUpdateGuildData = db.updateGuildData;

test.after(() => {
    db.getGuildData = originalGetGuildData;
    db.updateGuildData = originalUpdateGuildData;
});

test('joining the create-your-room lobby creates and moves into a clean English voice room', async () => {
    const guildId = '123456789012345678';
    const memberId = '234567890123456789';
    const lobby = {
        id: '345678901234567890',
        type: ChannelType.GuildVoice,
        name: 'create-your-room',
        parentId: '456789012345678901',
        members: new Collection(),
        permissionsFor: () => ({ has: () => true }),
    };
    const guild = {
        id: guildId,
        channels: { cache: new Collection([[lobby.id, lobby]]) },
        members: { me: { id: 'bot-id' } },
    };
    let createdChannel;
    let movedTo;
    const overwrites = new Map();
    const member = {
        id: memberId,
        guild,
        displayName: 'Player One',
        user: { username: 'player-one' },
        voice: {
            setChannel: async channel => {
                movedTo = channel;
                channel.members.set(memberId, member);
            },
        },
    };
    guild.channels.create = async options => {
        createdChannel = {
            ...options,
            id: '567890123456789012',
            members: new Collection(),
            permissionOverwrites: {
                edit: async (id, permissions) => overwrites.set(id, permissions),
            },
            delete: async () => {
                createdChannel.deleted = true;
            },
        };
        guild.channels.cache.set(createdChannel.id, createdChannel);
        return createdChannel;
    };

    db.getGuildData = () => ({ autoVoiceChannelId: lobby.id });
    db.updateGuildData = () => {};

    await autoVoiceRooms.handleVoiceStateUpdate(
        { channelId: null, channel: null },
        { channelId: lobby.id, channel: lobby, guild, member }
    );

    assert.equal(createdChannel.type, ChannelType.GuildVoice);
    assert.equal(createdChannel.parent, lobby.parentId);
    assert.match(createdChannel.name, /^studio-player-one-\d{4}$/);
    assert.doesNotMatch(createdChannel.name, /[^a-z0-9-]/);
    assert.match(createdChannel.topic, /ردهة صوتية مؤقتة/);
    assert.equal(overwrites.get('bot-id').MoveMembers, true);
    assert.equal(overwrites.get(memberId).ManageChannels, true);
    assert.equal(movedTo, createdChannel);

    createdChannel.members.clear();
    await autoVoiceRooms.handleVoiceStateUpdate(
        { channelId: createdChannel.id, channel: createdChannel },
        { channelId: null, channel: null }
    );
    assert.equal(createdChannel.deleted, true);
});

test('lobby fallback discovers and saves the configured voice entry channel', () => {
    const lobby = {
        id: '678901234567890123',
        type: ChannelType.GuildVoice,
        name: 'create-your-room',
    };
    const updates = [];
    db.updateGuildData = (guildId, data) => updates.push({ guildId, data });

    const resolved = autoVoiceRooms.resolveLobby(
        { id: 'guild-id', channels: { cache: new Collection([[lobby.id, lobby]]) } },
        {}
    );

    assert.equal(resolved, lobby);
    assert.deepEqual(updates, [{ guildId: 'guild-id', data: { autoVoiceChannelId: lobby.id } }]);
});

test('startup provisions a single English auto-voice lobby when setup has not created one', async () => {
    const createdChannels = [];
    let guildData = {};
    const guild = {
        id: 'guild-id',
        name: 'Test Guild',
        channels: {
            cache: new Collection(),
            create: async options => {
                const channel = {
                    ...options,
                    id: `${createdChannels.length + 1}23456789012345678`,
                    parentId: options.parent?.id || null,
                };
                createdChannels.push(channel);
                guild.channels.cache.set(channel.id, channel);
                return channel;
            },
        },
        members: { me: { id: 'bot-id', permissions: { has: () => true } } },
    };
    db.getGuildData = () => guildData;
    db.updateGuildData = (guildId, updates) => {
        guildData = { ...guildData, ...updates };
    };

    const lobby = await autoVoiceRooms.ensureAutoVoiceLobby(guild);
    const existing = await autoVoiceRooms.ensureAutoVoiceLobby(guild);

    assert.equal(createdChannels.length, 2);
    assert.equal(createdChannels[0].name, '11・VOICE LOUNGE');
    assert.equal(lobby.name, 'create-your-room');
    assert.equal(lobby.type, ChannelType.GuildVoice);
    assert.equal(existing, lobby);
    assert.equal(guildData.autoVoiceChannelId, lobby.id);
    assert.match(lobby.topic, /ردهة صوتية خاصة/);
});
