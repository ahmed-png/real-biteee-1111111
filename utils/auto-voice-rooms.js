'use strict';

const { ChannelType, PermissionFlagsBits } = require('discord.js');
const appLogger = require('./app-logger');
const db = require('../src/database/db');
const { buildRoomChannelName } = require('./room-naming');

const AUTO_VOICE_TOPIC_MARKER = '[AUTO-VOICE-ROOM]';
const AUTO_VOICE_LOBBY_NAMES = new Set(['create-your-room', 'join-to-create']);
const AUTO_VOICE_LOBBY_NAME = 'create-your-room';
const VOICE_CATEGORY_NAME = '11・VOICE LOUNGE';
const BOT_VOICE_PERMISSIONS = {
    ViewChannel: true,
    Connect: true,
    MoveMembers: true,
};
const OWNER_VOICE_PERMISSIONS = {
    ViewChannel: true,
    Connect: true,
    Speak: true,
    ManageChannels: true,
    MuteMembers: true,
    DeafenMembers: true,
    MoveMembers: true,
};

function resolveLobby(guild, guildData) {
    const savedChannel = guildData.autoVoiceChannelId
        ? guild.channels.cache.get(guildData.autoVoiceChannelId)
        : null;
    if (savedChannel?.type === ChannelType.GuildVoice) return savedChannel;

    const lobby = guild.channels.cache.find(channel =>
        channel.type === ChannelType.GuildVoice && AUTO_VOICE_LOBBY_NAMES.has(channel.name)
    );
    if (lobby && guildData.autoVoiceChannelId !== lobby.id) {
        db.updateGuildData(guild.id, { autoVoiceChannelId: lobby.id });
    }
    return lobby || null;
}

async function ensureAutoVoiceLobby(guild) {
    const guildData = db.getGuildData(guild.id);
    const existingLobby = resolveLobby(guild, guildData);
    if (existingLobby) return existingLobby;

    const botMember = guild.members.me;
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels)) {
        appLogger.warn(`[AutoVoice] تعذر تجهيز ردهة الإنشاء في ${guild.id}؛ البوت يحتاج Manage Channels`);
        return null;
    }

    try {
        let category = guild.channels.cache.find(channel =>
            channel.type === ChannelType.GuildCategory && channel.name === VOICE_CATEGORY_NAME
        );
        if (!category) {
            category = await guild.channels.create({
                name: VOICE_CATEGORY_NAME,
                type: ChannelType.GuildCategory,
                reason: 'إعداد ردهة الصوت التلقائية',
            });
        }

        const lobby = await guild.channels.create({
            name: AUTO_VOICE_LOBBY_NAME,
            type: ChannelType.GuildVoice,
            parent: category,
            topic: 'ادخل هنا حتى ينشئ لك البوت ردهة صوتية خاصة وينقلك إلها.',
            permissionOverwrites: [{
                id: botMember.id,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.Connect,
                    PermissionFlagsBits.MoveMembers,
                ],
            }],
            reason: 'إنشاء نقطة الدخول للردهات الصوتية التلقائية',
        });
        db.updateGuildData(guild.id, { autoVoiceChannelId: lobby.id });
        appLogger.info(`[AutoVoice] تم تجهيز ردهة الإنشاء في ${guild.name} (#${lobby.name})`);
        return lobby;
    } catch (error) {
        appLogger.error(`[AutoVoice] تعذر تجهيز ردهة الإنشاء في ${guild.id}:`, error.message);
        return null;
    }
}

function buildAutoVoiceName(member) {
    const preferredName = member.displayName || member.user.globalName || member.user.username;
    return buildRoomChannelName('studio', preferredName, 'member', member.id);
}

async function removeEmptyAutoRoom(channel) {
    if (!channel?.topic?.startsWith(AUTO_VOICE_TOPIC_MARKER) || !channel.members || channel.members.size > 0) {
        return false;
    }

    try {
        await channel.delete('إزالة الردهة التلقائية بعد خروج آخر عضو');
        return true;
    } catch (error) {
        appLogger.error(`[AutoVoice] تعذر حذف الردهة الفارغة ${channel.id}:`, error.message);
        return false;
    }
}

async function cleanupEmptyAutoRooms(client) {
    let removed = 0;
    for (const guild of client.guilds.cache.values()) {
        for (const channel of guild.channels.cache.values()) {
            if (await removeEmptyAutoRoom(channel)) removed++;
        }
    }
    return removed;
}

async function createTemporaryVoiceRoom(member, lobby) {
    const guild = member.guild;
    const botMember = guild.members.me;
    if (!botMember) {
        appLogger.warn(`[AutoVoice] تعذر إيجاد عضو البوت في السيرفر ${guild.id}`);
        return null;
    }
    const botPermissions = lobby.permissionsFor(botMember);
    const requiredPermissions = [
        [PermissionFlagsBits.ManageChannels, 'Manage Channels'],
        [PermissionFlagsBits.MoveMembers, 'Move Members'],
    ];
    const missingPermissions = requiredPermissions
        .filter(([permission]) => !botPermissions?.has(permission))
        .map(([, name]) => name);

    if (missingPermissions.length > 0) {
        appLogger.warn(
            `[AutoVoice] لا يمكن إنشاء ردهة في ${guild.id}؛ صلاحيات ناقصة: ${missingPermissions.join(', ')}`
        );
        return null;
    }

    const channelName = buildAutoVoiceName(member);
    const channel = await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildVoice,
        parent: lobby.parentId || undefined,
        topic: `${AUTO_VOICE_TOPIC_MARKER} ${member.id} | ردهة صوتية مؤقتة؛ ادعُ أصحابك وابدأوا السوالف.`,
        reason: `إنشاء ردهة صوتية مؤقتة للعضو ${member.id}`,
    });

    try {
        await channel.permissionOverwrites.edit(botMember.id, BOT_VOICE_PERMISSIONS, {
            reason: 'السماح للبوت بإدارة الردهة التلقائية',
        });
        await channel.permissionOverwrites.edit(member.id, OWNER_VOICE_PERMISSIONS, {
            reason: 'منح صاحب الردهة صلاحية إدارتها',
        });
        await member.voice.setChannel(channel, 'إنشاء ردهة صوتية تلقائية');
        return channel;
    } catch (error) {
        await channel.delete('إلغاء الردهة التلقائية غير المكتملة').catch(cleanupError => {
            appLogger.error(`[AutoVoice] تعذر تنظيف الردهة ${channel.id}:`, cleanupError.message);
        });
        throw error;
    }
}

async function handleVoiceStateUpdate(oldState, newState) {
    if (oldState.channelId === newState.channelId) return;

    await removeEmptyAutoRoom(oldState.channel);

    const guild = newState.guild;
    const member = newState.member;
    if (!guild || !member || !newState.channel) return;

    const guildData = db.getGuildData(guild.id);
    const lobby = resolveLobby(guild, guildData);
    if (newState.channel.id !== lobby?.id) return;

    try {
        await createTemporaryVoiceRoom(member, lobby);
    } catch (error) {
        appLogger.error(`[AutoVoice] فشل إنشاء ردهة للعضو ${member.id}:`, error.message);
    }
}

module.exports = {
    AUTO_VOICE_TOPIC_MARKER,
    buildAutoVoiceName,
    cleanupEmptyAutoRooms,
    createTemporaryVoiceRoom,
    ensureAutoVoiceLobby,
    handleVoiceStateUpdate,
    removeEmptyAutoRoom,
    resolveLobby,
};
