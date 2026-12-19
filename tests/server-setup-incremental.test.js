'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');
const {
    ChannelType,
    Collection,
    PermissionFlagsBits,
    PermissionsBitField,
} = require('discord.js');
const config = require('../config');
const db = require('../utils/database');

const leaderboardPath = require.resolve('../commands/main/leaderboard');
const previousLeaderboardModule = require.cache[leaderboardPath];
const leaderboardModule = new Module(leaderboardPath, module);
leaderboardModule.filename = leaderboardPath;
leaderboardModule.loaded = true;
leaderboardModule.exports = { sendLeaderboardToChannel: async () => true };
require.cache[leaderboardPath] = leaderboardModule;

const serverSetup = require('../commands/moderation/server-setup');
const originalGetGuildData = db.getGuildData;
const originalUpdateGuildData = db.updateGuildData;

test.after(() => {
    db.getGuildData = originalGetGuildData;
    db.updateGuildData = originalUpdateGuildData;
    if (previousLeaderboardModule) require.cache[leaderboardPath] = previousLeaderboardModule;
    else delete require.cache[leaderboardPath];
});

function makePermissionManager(initial = []) {
    const cache = new Collection();
    const manager = {
        cache,
        edit: async (id, options) => {
            const current = cache.get(id) || {
                allow: new PermissionsBitField(0n),
                deny: new PermissionsBitField(0n),
            };
            let allow = current.allow.bitfield;
            let deny = current.deny.bitfield;
            for (const [permission, allowed] of Object.entries(options)) {
                const bit = PermissionFlagsBits[permission];
                if (allowed) {
                    allow |= bit;
                    deny &= ~bit;
                } else {
                    deny |= bit;
                    allow &= ~bit;
                }
            }
            cache.set(id, {
                id,
                allow: new PermissionsBitField(allow),
                deny: new PermissionsBitField(deny),
            });
        },
    };

    for (const overwrite of initial) {
        cache.set(overwrite.id, {
            id: overwrite.id,
            allow: new PermissionsBitField(overwrite.allow || []),
            deny: new PermissionsBitField(overwrite.deny || []),
        });
    }
    return manager;
}

function makeChannel(options, id, guild, sendState) {
    const messages = new Collection();
    const channel = {
        id,
        name: options.name,
        type: options.type,
        topic: options.topic || null,
        parentId: options.parent?.id || null,
        position: messages.size,
        guildId: guild.id,
        permissionOverwrites: makePermissionManager(options.permissionOverwrites),
        messages: {
            fetch: async query => {
                if (typeof query === 'string') {
                    const message = messages.get(query);
                    if (message) return message;
                    const error = new Error('Unknown message');
                    error.code = 10008;
                    throw error;
                }
                return messages;
            },
        },
        setName: async name => {
            channel.name = name;
            return channel;
        },
        setParent: async parent => {
            channel.parentId = parent.id;
            return channel;
        },
        setTopic: async topic => {
            channel.topic = topic;
            return channel;
        },
        delete: async () => {
            sendState.deleted = (sendState.deleted || 0) + 1;
        },
        send: async payload => {
            sendState.total++;
            const embedData = (payload.embeds || []).map(embed =>
                typeof embed.toJSON === 'function' ? embed.toJSON() : embed
            );
            const message = {
                id: `message-${sendState.total}`,
                author: { id: guild.client.user.id },
                embeds: embedData,
                components: payload.components || [],
                edit: async updatedPayload => {
                    sendState.edited = (sendState.edited || 0) + 1;
                    message.embeds = (updatedPayload.embeds || []).map(embed =>
                        typeof embed.toJSON === 'function' ? embed.toJSON() : embed
                    );
                    message.components = updatedPayload.components || [];
                },
            };
            messages.set(message.id, message);
            return message;
        },
        seedMessage: message => messages.set(message.id, message),
    };
    return channel;
}

function createServerFixture() {
    const guildData = { colorMessageId: 'color-message' };
    const sendState = { total: 0 };
    const channels = new Collection();
    const roles = new Collection();
    const everyoneRole = { id: 'everyone', name: '@everyone' };
    const adminRole = { id: 'admin-role', name: '🛡️ إدارة' };
    const jailRole = { id: 'jail-role', name: config.jailRoleName || '🔒┃سجين' };
    const muteRole = { id: 'mute-role', name: config.muteRoleName || '🔇┃مكتوم' };
    for (const role of [everyoneRole, adminRole, jailRole, muteRole]) roles.set(role.id, role);
    for (const color of Object.values(config.availableColors)) {
        const role = { id: `color-${roles.size}`, name: `${config.colorRolePrefix}${color.name}` };
        roles.set(role.id, role);
    }

    const guild = {
        id: 'server-incremental-test',
        name: 'Incremental Setup',
        channels: {
            cache: channels,
            fetch: async () => channels,
            create: async options => {
                const channel = makeChannel(options, `created-${channels.size}`, guild, sendState);
                channels.set(channel.id, channel);
                return channel;
            },
        },
        roles: {
            cache: roles,
            everyone: everyoneRole,
            create: async options => {
                const role = { id: `created-role-${roles.size}`, ...options };
                roles.set(role.id, role);
                return role;
            },
        },
        members: { me: { id: 'bot-member' } },
        client: { user: { id: 'bot-user' } },
        iconURL: () => null,
    };

    let categorySequence = 0;
    let channelSequence = 0;
    let userChannel;
    const structure = serverSetup.buildServerStructure(guild);
    let oldVoiceChannel;
    let originalTopicMessageChannel;
    for (const categoryDefinition of structure.categories) {
        const category = makeChannel(
            { name: categoryDefinition.name, type: ChannelType.GuildCategory },
            `category-${categorySequence++}`,
            guild,
            sendState
        );
        channels.set(category.id, category);
        for (const channelDefinition of categoryDefinition.channels) {
            if (channelDefinition.name === 'create-your-room') continue;
            const legacyName = channelDefinition.aliases?.[0];
            const channel = makeChannel({
                name: legacyName || channelDefinition.name,
                type: channelDefinition.type || ChannelType.GuildText,
                topic: 'Old channel topic',
                parent: category,
            }, `channel-${channelSequence++}`, guild, sendState);
            channels.set(channel.id, channel);
            if (channelDefinition.name === 'community-lounge-01') oldVoiceChannel = channel;
            if (channelDefinition.name === 'rules') {
                originalTopicMessageChannel = channel;
                channel.seedMessage({
                    id: 'user-message',
                    author: { id: 'server-member' },
                    embeds: [],
                    components: [],
                });
            }
            if (channelDefinition.name === 'color-roles') {
                guildData.colorChannelId = channel.id;
                const colorPanel = {
                    id: guildData.colorMessageId,
                    author: { id: guild.client.user.id },
                    embeds: [{ title: 'Color panel' }],
                    components: [],
                    edit: async payload => {
                        sendState.edited = (sendState.edited || 0) + 1;
                        colorPanel.embeds = payload.embeds.map(embed =>
                            typeof embed.toJSON === 'function' ? embed.toJSON() : embed
                        );
                        colorPanel.components = payload.components || [];
                    },
                };
                channel.seedMessage(colorPanel);
            }
            for (const key of [channelDefinition.dbKey, ...(channelDefinition.dbKeys || [])]) {
                if (key) guildData[key] = channel.id;
            }
        }
        if (categoryDefinition.dbKey) guildData[categoryDefinition.dbKey] = category.id;
    }

    userChannel = makeChannel({
        name: 'member-created-channel',
        type: ChannelType.GuildText,
        topic: 'قناة أضافها عضو للسيرفر',
    }, 'member-channel', guild, sendState);
    channels.set(userChannel.id, userChannel);

    return {
        guild,
        guildData,
        sendState,
        channels,
        oldVoiceChannel,
        originalTopicMessageChannel,
        userChannel,
    };
}

test('normal server activation reuses, updates, and preserves existing channels', async () => {
    const fixture = createServerFixture();
    db.getGuildData = () => fixture.guildData;
    db.updateGuildData = (guildId, updates) => Object.assign(fixture.guildData, updates);
    const progressMessage = { edit: async () => {} };

    const first = await serverSetup.buildServer(fixture.guild, progressMessage, false);
    const channelCountAfterFirstRun = fixture.channels.size;
    const sentAfterFirstRun = fixture.sendState.total;

    assert.equal(first.results.categories, 0);
    assert.equal(first.results.channels, 1);
    assert.ok(first.results.existingChannels > 0);
    assert.equal(fixture.oldVoiceChannel.name, 'community-lounge-01');
    assert.equal(fixture.guildData.autoVoiceChannelId, first.channelRefs.autoVoiceChannelId.id);
    assert.equal(first.channelRefs.autoVoiceChannelId.name, 'create-your-room');
    assert.equal(fixture.oldVoiceChannel.topic, 'ردهة صوتية عامة للسوالف والتعارف.');
    assert.equal((await fixture.originalTopicMessageChannel.messages.fetch('user-message')).author.id, 'server-member');
    assert.ok(fixture.sendState.edited > 0);
    assert.equal(fixture.userChannel.name, 'member-created-channel');
    assert.equal(fixture.sendState.deleted || 0, 0);

    const second = await serverSetup.buildServer(fixture.guild, progressMessage, false);

    assert.equal(second.results.categories, 0);
    assert.equal(second.results.channels, 0);
    assert.equal(second.results.categoriesUpdated, 0);
    assert.equal(second.results.channelsUpdated, 0);
    assert.equal(fixture.channels.size, channelCountAfterFirstRun);
    assert.equal(fixture.sendState.total, sentAfterFirstRun);
    assert.equal(fixture.sendState.deleted || 0, 0);
    assert.equal(fixture.userChannel.name, 'member-created-channel');
    assert.ok(fixture.guildData.setupComplete);
});
