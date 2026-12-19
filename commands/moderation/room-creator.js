'use strict';
const appLogger = require('../../utils/app-logger');

/**
 * ╔══════════════════════════════════════════════════════════════════╗
 * ║   🏠 ROOM CREATOR v3.0 — نظام الغرف المخصصة 2060             ║
 * ║   إنشاء غرف بأزرار تفاعلية + Mobile Legends + 8 ألعاب        ║
 * ╚══════════════════════════════════════════════════════════════════╝
 */

const {
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
    ChannelType, PermissionFlagsBits, MessageFlags, ModalBuilder,
    TextInputBuilder, TextInputStyle
} = require('discord.js');
const config = require('../../config');
const db = require('../../utils/database');
const { buildRoomChannelName } = require('../../utils/room-naming');
const fs = require('fs');
const path = require('path');

// ملف الغرف
const ROOMS_FILE = path.join(__dirname, '../../data/custom-rooms.json');
let _rooms = null;
let _dirty = false;

function _loadRooms() {
    if (_rooms) return _rooms;
    try {
        if (fs.existsSync(ROOMS_FILE)) {
            _rooms = JSON.parse(fs.readFileSync(ROOMS_FILE, 'utf8'));
        }
    } catch { /* ignore */ }
    if (!_rooms || typeof _rooms !== 'object') _rooms = {};
    return _rooms;
}

function _saveRooms() {
    if (!_dirty) return;
    try {
        const dir = path.dirname(ROOMS_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(ROOMS_FILE, JSON.stringify(_rooms, null, 2), 'utf8');
        _dirty = false;
    } catch { /* ignore */ }
}

async function normalizeExistingRoomNames(client) {
    let renamed = 0;
    for (const room of Object.values(_loadRooms())) {
        if (!room || typeof room !== 'object' || (room.expiresAt && room.expiresAt <= Date.now())) continue;
        const guild = client.guilds.cache.get(room.guildId);
        if (!guild) continue;

        const textName = buildRoomChannelName('room', room.name, room.gameDisplay || room.game, room.ownerId);
        const voiceName = buildRoomChannelName('voice', room.name, room.gameDisplay || room.game, room.ownerId);
        for (const [channelId, name] of [[room.channelId, textName], [room.voiceChannelId, voiceName]]) {
            const channel = channelId ? guild.channels.cache.get(channelId) : null;
            if (!channel || channel.name === name) continue;
            try {
                await channel.setName(name, 'توحيد أسماء الغرف بالإنجليزية');
                renamed++;
            } catch (error) {
                appLogger.error(`[RoomCreator] تعذر تحديث اسم القناة ${channel.id}:`, error.message);
            }
        }
    }
    return renamed;
}

setInterval(_saveRooms, 60_000).unref?.();
process.on('SIGINT', _saveRooms);
process.on('SIGTERM', _saveRooms);

// الثوابت
const ROOM_COST = 2500;
const ROOM_RENEW_COST = 1000;
const ROOM_DURATION = 7 * 24 * 60 * 60 * 1000;
const ROOM_INACTIVE_LIMIT = 48 * 60 * 60 * 1000;

// الألعاب المدعومة (8 ألعاب)
const SUPPORTED_GAMES = {
    // Among Us
    'امونق اص':       { emoji: '👾', color: '#FF0000', icon: '🔴', displayName: 'Among Us' },
    'امونج اس':       { emoji: '👾', color: '#FF0000', icon: '🔴', displayName: 'Among Us' },
    'among us':       { emoji: '👾', color: '#FF0000', icon: '🔴', displayName: 'Among Us' },
    // PUBG
    'ببجي':           { emoji: '🔫', color: '#FFD700', icon: '🟡', displayName: 'PUBG' },
    'pubg':           { emoji: '🔫', color: '#FFD700', icon: '🟡', displayName: 'PUBG' },
    // COD
    'كول اوف ديوتي': { emoji: '💥', color: '#00FF00', icon: '🟢', displayName: 'Call of Duty' },
    'كود':            { emoji: '💥', color: '#00FF00', icon: '🟢', displayName: 'Call of Duty' },
    'cod':            { emoji: '💥', color: '#00FF00', icon: '🟢', displayName: 'Call of Duty' },
    // Fortnite
    'فورتنايت':       { emoji: '🏗️', color: '#0099FF', icon: '🔵', displayName: 'Fortnite' },
    'fortnite':       { emoji: '🏗️', color: '#0099FF', icon: '🔵', displayName: 'Fortnite' },
    // Valorant
    'فالورانت':       { emoji: '🎯', color: '#9B59B6', icon: '🟣', displayName: 'Valorant' },
    'valorant':       { emoji: '🎯', color: '#9B59B6', icon: '🟣', displayName: 'Valorant' },
    // Minecraft
    'ماين كرافت':     { emoji: '⛏️', color: '#2ECC71', icon: '🟩', displayName: 'Minecraft' },
    'ماينكرافت':      { emoji: '⛏️', color: '#2ECC71', icon: '🟩', displayName: 'Minecraft' },
    'minecraft':      { emoji: '⛏️', color: '#2ECC71', icon: '🟩', displayName: 'Minecraft' },
    // Mobile Legends
    'موبايل ليجند':   { emoji: '🌟', color: '#FF6B35', icon: '🌟', displayName: 'Mobile Legends' },
    'موبايل ليجندز':  { emoji: '🌟', color: '#FF6B35', icon: '🌟', displayName: 'Mobile Legends' },
    'mobile legends': { emoji: '🌟', color: '#FF6B35', icon: '🌟', displayName: 'Mobile Legends' },
    'ml':             { emoji: '🌟', color: '#FF6B35', icon: '🌟', displayName: 'Mobile Legends' },
    'mlbb':           { emoji: '🌟', color: '#FF6B35', icon: '🌟', displayName: 'Mobile Legends' },
};

// أسماء الألعاب للأزرار السريعة
const QUICK_GAME_MAP = {
    'pubg':      { key: 'ببجي',           ...SUPPORTED_GAMES['ببجي'] },
    'cod':       { key: 'كول اوف ديوتي', ...SUPPORTED_GAMES['كول اوف ديوتي'] },
    'valorant':  { key: 'فالورانت',       ...SUPPORTED_GAMES['فالورانت'] },
    'ml':        { key: 'موبايل ليجند',   ...SUPPORTED_GAMES['موبايل ليجند'] },
    'fortnite':  { key: 'فورتنايت',       ...SUPPORTED_GAMES['فورتنايت'] },
    'among':     { key: 'امونق اص',       ...SUPPORTED_GAMES['امونق اص'] },
    'minecraft': { key: 'ماين كرافت',     ...SUPPORTED_GAMES['ماين كرافت'] },
    'custom':    { key: 'custom',          emoji: '🏠', color: '#9B59B6', icon: '🏠', displayName: 'غرفة خاصة' },
};

function detectGame(text) {
    if (!text) return { key: 'custom', emoji: '🏠', color: '#9B59B6', icon: '🏠', displayName: 'غرفة خاصة' };
    const lower = text.toLowerCase().trim();
    for (const [key, val] of Object.entries(SUPPORTED_GAMES)) {
        if (lower.includes(key)) return { key, ...val };
    }
    return { key: 'custom', emoji: '🏠', color: '#9B59B6', icon: '🏠', displayName: 'غرفة خاصة' };
}

// إنشاء غرفة جديدة
async function createRoom(message, roomName, gameName, interactionReply = null) {
    const guild = message?.guild || interactionReply?.guild;
    const userId = message?.author?.id || interactionReply?.user?.id;
    const replyFn = interactionReply ? 
        (opts) => interactionReply.followUp({ ...opts, flags: MessageFlags.Ephemeral }) :
        (opts) => message.reply(opts);

    if (!guild || !userId) return;

    const userData = db.getUserData(userId);

    // فحص الرصيد
    if ((userData.balance || 0) < ROOM_COST) {
        const embed = new EmbedBuilder()
            .setColor('#E74C3C')
            .setTitle('❌ رصيدك ما يكفي')
            .setDescription([
                `> 💰 **رصيدك هسه:** \`${(userData.balance || 0).toLocaleString()}\` 💰`,
                `> 💸 **سعر الغرفة:** \`${ROOM_COST.toLocaleString()}\` 💰`,
                `> 💔 **اللي ناقصك:** \`${(ROOM_COST - (userData.balance || 0)).toLocaleString()}\` 💰`,
                '',
                '> اكتب `عمل` أو `يومي` حتى تجمع عملات.',
            ].join('\n'))
            .setTimestamp();
        return replyFn({ embeds: [embed] });
    }

    // فحص إذا للمستخدم غرفة بالفعل
    const rooms = _loadRooms();
    const existingRoom = Object.values(rooms).find(r => r.ownerId === userId && r.guildId === guild.id);
    if (existingRoom) {
        const ch = guild.channels.cache.get(existingRoom.channelId);
        const embed = new EmbedBuilder()
            .setColor('#FF8C00')
            .setTitle('⚠️ عندك غرفة من قبل!')
            .setDescription([
                `> 🏠 **غرفتك الحالية:** ${ch ? ch.toString() : '(مو موجودة)'} — **${existingRoom.name}**`,
                '> اكتب `غرفتي` حتى تدير غرفتك.',
                '> أو اكتب `حذف غرفة` حتى تحذفها بالبداية.',
            ].join('\n'))
            .setTimestamp();
        return replyFn({ embeds: [embed] });
    }

    // كشف اللعبة
    const game = detectGame(gameName || '');
    const displayName = (roomName || '').trim() || `غرفة ${guild.members.cache.get(userId)?.displayName || 'العضو'}`;
    const channelName = buildRoomChannelName('room', roomName, game.displayName, userId);
    const voiceChannelName = buildRoomChannelName('voice', roomName, game.displayName, userId);

    // استخدم الفئة التي أنشأها إعداد السيرفر، مع دعم الفئات القديمة.
    const guildData = db.getGuildData(guild.id);
    let roomsCategory = guild.channels.cache.get(guildData.roomsCategoryId);
    if (roomsCategory?.type !== ChannelType.GuildCategory) roomsCategory = null;
    roomsCategory ||= guild.channels.cache.find(c =>
        c.type === ChannelType.GuildCategory &&
        (c.name.includes('PRIVATE ROOMS') || c.name.includes('الغرف المخصصة'))
    );

    if (!roomsCategory) {
        try {
            roomsCategory = await guild.channels.create({
                name: '07・PRIVATE ROOMS',
                type: ChannelType.GuildCategory,
                reason: 'إنشاء فئة الغرف الخاصة',
            });
        } catch (error) {
            appLogger.error('[RoomCreator] تعذر إنشاء فئة الغرف:', error.message);
            return replyFn({ content: 'ما گدرت أجهّز قسم الغرف. تأكد أن البوت عنده صلاحية إدارة القنوات.' });
        }
    }

    if (roomsCategory && guildData.roomsCategoryId !== roomsCategory.id) {
        guildData.roomsCategoryId = roomsCategory.id;
        db.updateGuildData(guild.id, { roomsCategoryId: roomsCategory.id });
    }

    const textOwnerPermissions = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.ManageChannels,
    ];
    const voiceOwnerPermissions = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.MuteMembers,
        PermissionFlagsBits.DeafenMembers,
        PermissionFlagsBits.MoveMembers,
    ];

    let textChannel = null;
    let voiceChannel = null;

    try {
        textChannel = await guild.channels.create({
            name: channelName,
            type: ChannelType.GuildText,
            parent: roomsCategory,
            topic: `🏠 غرفة **${displayName}** | 🎮 **${game.displayName}** | 👑 المالك: <@${userId}>`,
            permissionOverwrites: [
                {
                    id: guild.roles.everyone.id,
                    allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages],
                },
                {
                    id: userId,
                    allow: textOwnerPermissions,
                },
            ],
            reason: `غرفة جديدة — ${game.displayName}`,
        });

        voiceChannel = await guild.channels.create({
            name: voiceChannelName,
            type: ChannelType.GuildVoice,
            parent: roomsCategory,
            userLimit: 10,
            topic: `ردهة ${game.displayName} الصوتية الخاصة بـ ${displayName}.`,
            permissionOverwrites: [
                {
                    id: guild.roles.everyone.id,
                    allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect],
                },
                {
                    id: userId,
                    allow: voiceOwnerPermissions,
                },
            ],
            reason: `غرفة صوتية — ${game.displayName}`,
        });

    } catch (err) {
        appLogger.error('[RoomCreator] خطأ في إنشاء القناة:', err.message);
        for (const channel of [voiceChannel, textChannel].filter(Boolean).reverse()) {
            await channel.delete('إلغاء إنشاء الغرفة غير المكتملة').catch(cleanupError => {
                appLogger.error(`[RoomCreator] تعذر تنظيف القناة ${channel.id}:`, cleanupError.message);
            });
        }
        return replyFn({
            content: 'ما كدرت أكمّل إنشاء الغرفة. تأكد أن البوت عنده صلاحية إدارة القنوات، وحاول مرة ثانية.',
        });
    }

    // خصم الرصيد
    db.removeMoney(userId, ROOM_COST);
    db.addTransaction(userId, 'room_create', -ROOM_COST, `إنشاء غرفة: ${displayName}`);

    // حفظ بيانات الغرفة
    const roomId = `room_${guild.id}_${userId}_${Date.now()}`;
    rooms[roomId] = {
        id: roomId,
        name: displayName,
        game: game.key,
        gameDisplay: game.displayName,
        gameEmoji: game.emoji,
        gameColor: game.color,
        ownerId: userId,
        guildId: guild.id,
        channelId: textChannel.id,
        voiceChannelId: voiceChannel?.id || null,
        createdAt: Date.now(),
        expiresAt: Date.now() + ROOM_DURATION,
        lastActivity: Date.now(),
        cost: ROOM_COST,
        isLocked: false,
    };
    _dirty = true;

    // رسالة الترحيب داخل الغرفة
    const welcomeEmbed = new EmbedBuilder()
        .setColor(game.color)
        .setTitle(`${game.emoji} غرفة ${displayName}`)
        .setDescription([
            `> 🎮 **اللعبة:** ${game.displayName}`,
            `> 👑 **المالك:** <@${userId}>`,
            `> ⏰ **تنتهي:** <t:${Math.floor((Date.now() + ROOM_DURATION) / 1000)}:R>`,
            '',
            '**🔑 شتگدر تسوي بصفتك مالك الغرفة:**',
            '✅ تمسح رسائل الأعضاء',
            '✅ تكتم أعضاء بالروم الصوتي',
            '✅ تنقل أعضاء من الروم الصوتي',
            '✅ تقفل الغرفة أو تفتحها',
            '✅ تغيّر اسم الغرفة ووصفها',
        ].join('\n'))
        .setFooter({ text: `سعرها ${ROOM_COST.toLocaleString()} 💰 • صالحة لمدة 7 أيام` })
        .setTimestamp();

    const roomRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`room_renew_${roomId}`)
            .setLabel('🔄 جدّدها (+7 أيام)')
            .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId(`room_lock_${roomId}`)
            .setLabel('🔒 قفل الغرفة')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(`room_info_${roomId}`)
            .setLabel('ℹ️ معلومات')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(`room_delete_${roomId}`)
            .setLabel('🗑️ حذف')
            .setStyle(ButtonStyle.Danger),
    );

    await textChannel.send({ embeds: [welcomeEmbed], components: [roomRow] });

    // رسالة التأكيد للمستخدم
    const confirmEmbed = new EmbedBuilder()
        .setColor(game.color)
        .setTitle('🎉 انعملت غرفتك!')
        .setDescription([
            `> 🏠 **الغرفة النصية:** ${textChannel}`,
            `> 🎤 **الغرفة الصوتية:** ${voiceChannel}`,
            `> 🎮 **اللعبة:** ${game.emoji} ${game.displayName}`,
            `> 💰 **اللي اندفع:** \`${ROOM_COST.toLocaleString()}\` 💰`,
            `> 💰 **الباقي برصيدك:** \`${((userData.balance || 0) - ROOM_COST).toLocaleString()}\` 💰`,
            `> ⏰ **تنتهي:** <t:${Math.floor((Date.now() + ROOM_DURATION) / 1000)}:R>`,
        ].join('\n'))
        .setFooter({ text: 'روح لغرفتك هسه! 🚀' })
        .setTimestamp();

    if (interactionReply) {
        await interactionReply.followUp({ embeds: [confirmEmbed], flags: MessageFlags.Ephemeral });
    } else {
        await message.reply({ embeds: [confirmEmbed] });
    }
}

// عرض قائمة الغرف
async function listRooms(message) {
    const rooms = _loadRooms();
    const guildRooms = Object.values(rooms).filter(r =>
        r.guildId === message.guild.id && Date.now() < r.expiresAt
    );

    if (guildRooms.length === 0) {
        const embed = new EmbedBuilder()
            .setColor('#9B59B6')
            .setTitle('🏠 الغرف المخصصة')
            .setDescription([
                '> ماكو غرف شغّالة حالياً.',
                '',
                '> اكتب `غرفة جديدة [اسم] [لعبة]` حتى تسوي غرفتك!',
                `> 💰 **السعر:** \`${ROOM_COST.toLocaleString()}\` 💰`,
            ].join('\n'))
            .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('quickroom_pubg').setLabel('🔫 ببجي').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('quickroom_ml').setLabel('🌟 موبايل ليجند').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('quickroom_valorant').setLabel('🎯 فالورانت').setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId('quickroom_custom').setLabel('🏠 غرفة خاصة').setStyle(ButtonStyle.Secondary),
        );
        return message.reply({ embeds: [embed], components: [row] });
    }

    const embed = new EmbedBuilder()
        .setColor('#9B59B6')
        .setTitle(`🏠 الغرف المخصصة النشطة (${guildRooms.length} غرفة)`)
        .setTimestamp();

    for (const room of guildRooms.slice(0, 12)) {
        const ch = message.guild.channels.cache.get(room.channelId);
        const remaining = Math.max(0, room.expiresAt - Date.now());
        const days = Math.floor(remaining / 86400000);
        const hours = Math.floor((remaining % 86400000) / 3600000);

        embed.addFields({
            name: `${room.gameEmoji || '🏠'} ${room.name}`,
            value: [
                `> 📣 ${ch ? ch.toString() : '(محذوفة)'}`,
                `> 👑 <@${room.ownerId}>`,
                `> 🎮 ${room.gameDisplay || room.game}`,
                `> ⏰ باقي ${days} يوم و${hours} ساعة`,
            ].join('\n'),
            inline: true,
        });
    }

    await message.reply({ embeds: [embed] });
}

// إدارة الغرفة
async function manageRoom(message) {
    const rooms = _loadRooms();
    const myRoom = Object.values(rooms).find(r =>
        r.ownerId === message.author.id && r.guildId === message.guild.id
    );

    if (!myRoom) {
        const embed = new EmbedBuilder()
            .setColor('#E74C3C')
            .setTitle('❌ ما عندك غرفة')
            .setDescription([
                '> ما عندك غرفة شغّالة حالياً.',
                '',
                '> اكتب `غرفة جديدة [اسم] [لعبة]` حتى تسوي وحدة.',
                `> 💰 **السعر:** \`${ROOM_COST.toLocaleString()}\` 💰`,
            ].join('\n'))
            .setTimestamp();
        return message.reply({ embeds: [embed] });
    }

    const ch = message.guild.channels.cache.get(myRoom.channelId);
    const vc = myRoom.voiceChannelId ? message.guild.channels.cache.get(myRoom.voiceChannelId) : null;
    const remaining = Math.max(0, myRoom.expiresAt - Date.now());
    const days = Math.floor(remaining / 86400000);
    const hours = Math.floor((remaining % 86400000) / 3600000);
    const userData = db.getUserData(message.author.id);

    const embed = new EmbedBuilder()
        .setColor(myRoom.gameColor || '#9B59B6')
        .setTitle(`${myRoom.gameEmoji || '🏠'} إدارة غرفتك — ${myRoom.name}`)
        .addFields(
            { name: '📣 القناة النصية',  value: ch ? ch.toString() : '(مو موجودة)', inline: true },
            { name: '🎤 القناة الصوتية', value: vc ? vc.toString() : '(مو موجودة)', inline: true },
            { name: '🎮 اللعبة',          value: myRoom.gameDisplay || myRoom.game, inline: true },
            { name: '⏰ باقي',          value: `${days} يوم و ${hours} ساعة`, inline: true },
            { name: '💰 رصيدك',           value: `\`${(userData.balance || 0).toLocaleString()}\` 💰`, inline: true },
            { name: '🔄 التجديد',           value: `\`${ROOM_RENEW_COST.toLocaleString()}\` 💰 (+7 أيام)`, inline: true },
            { name: '🔒 الحالة',           value: myRoom.isLocked ? '🔒 مقفلة' : '🔓 مفتوحة', inline: true },
            { name: '📅 انعملت',          value: `<t:${Math.floor(myRoom.createdAt / 1000)}:R>`, inline: true },
        )
        .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`room_renew_${myRoom.id}`)
            .setLabel('🔄 جدّدها 7 أيام')
            .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId(`room_lock_${myRoom.id}`)
            .setLabel(myRoom.isLocked ? '🔓 فتح الغرفة' : '🔒 قفل الغرفة')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(`room_info_${myRoom.id}`)
            .setLabel('ℹ️ تفاصيل')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(`room_delete_${myRoom.id}`)
            .setLabel('🗑️ حذف الغرفة')
            .setStyle(ButtonStyle.Danger),
    );

    await message.reply({ embeds: [embed], components: [row] });
}

// تجديد الغرفة
async function renewRoom(interaction, roomId) {
    const rooms = _loadRooms();
    const room = rooms[roomId];

    if (!room || room.ownerId !== interaction.user.id) {
        return interaction.reply({ content: '❌ هذي مو غرفتك.', flags: MessageFlags.Ephemeral });
    }

    const userData = db.getUserData(interaction.user.id);
    if ((userData.balance || 0) < ROOM_RENEW_COST) {
        return interaction.reply({
            content: `❌ رصيدك ما يكفي. تحتاج \`${ROOM_RENEW_COST.toLocaleString()}\` 💰 حتى تجدّد.\n> رصيدك: \`${(userData.balance || 0).toLocaleString()}\` 💰`,
            flags: MessageFlags.Ephemeral,
        });
    }

    db.removeMoney(interaction.user.id, ROOM_RENEW_COST);
    db.addTransaction(interaction.user.id, 'room_renew', -ROOM_RENEW_COST, `تجديد غرفة: ${room.name}`);

    room.expiresAt = Math.max(room.expiresAt, Date.now()) + ROOM_DURATION;
    _dirty = true;

    await interaction.reply({
        embeds: [new EmbedBuilder()
            .setColor('#2ECC71')
            .setTitle('✅ تجددت الغرفة!')
            .setDescription([
                `> 🏠 **الغرفة:** ${room.name}`,
                `> ⏰ **تنتهي:** <t:${Math.floor(room.expiresAt / 1000)}:R>`,
                `> 💰 **انخصم:** \`${ROOM_RENEW_COST.toLocaleString()}\` 💰`,
            ].join('\n'))
            .setTimestamp()
        ],
        flags: MessageFlags.Ephemeral,
    });
}

// حذف الغرفة
async function deleteRoom(message) {
    const rooms = _loadRooms();
    const myRoom = Object.values(rooms).find(r =>
        r.ownerId === message.author.id && r.guildId === message.guild.id
    );

    if (!myRoom) {
        return message.reply('❌ ما عندك غرفة حتى تحذفها.');
    }

    const ch = message.guild.channels.cache.get(myRoom.channelId);
    const vc = myRoom.voiceChannelId ? message.guild.channels.cache.get(myRoom.voiceChannelId) : null;

    if (ch) await ch.delete('حذف غرفة المستخدم').catch(() => {});
    if (vc) await vc.delete('حذف غرفة المستخدم').catch(() => {});

    delete rooms[myRoom.id];
    _dirty = true;

    await message.reply({
        embeds: [new EmbedBuilder()
            .setColor('#E74C3C')
            .setTitle('🗑️ انحذفت الغرفة')
            .setDescription(`> **انحذفت غرفة \"${myRoom.name}\".**`)
            .setTimestamp()
        ]
    });
}

// تنظيف الغرف المنتهية
async function cleanupExpiredRooms(client) {
    const rooms = _loadRooms();
    const now = Date.now();
    let deleted = 0;

    for (const [id, room] of Object.entries(rooms)) {
        if (now > room.expiresAt) {
            try {
                const guild = client.guilds.cache.get(room.guildId);
                if (guild) {
                    const ch = guild.channels.cache.get(room.channelId);
                    const vc = room.voiceChannelId ? guild.channels.cache.get(room.voiceChannelId) : null;
                    if (ch) await ch.delete('انتهت مدة الغرفة').catch(() => {});
                    if (vc) await vc.delete('انتهت مدة الغرفة').catch(() => {});

                    // إشعار المالك
                    const owner = await guild.members.fetch(room.ownerId).catch(() => null);
                    if (owner) {
                        owner.send({
                            embeds: [new EmbedBuilder()
                                .setColor('#E74C3C')
                                .setTitle('⏰ انتهت مدة غرفتك')
                                .setDescription([
                                    `> 🏠 **غرفتك:** ${room.name} بـ **${guild.name}** انتهت مدتها وانحذفت.`,
                                    '> اكتب `غرفة جديدة` حتى تسوي غرفة ثانية.',
                                ].join('\n'))
                                .setTimestamp()
                            ]
                        }).catch(() => {});
                    }
                }
                delete rooms[id];
                _dirty = true;
                deleted++;
            } catch { /* ignore */ }
        }
    }

    if (deleted > 0) appLogger.info(`[RoomCreator] تم حذف ${deleted} غرفة منتهية`);
    return deleted;
}

// معالج الغرف السريعة (من أزرار شرح الغرف)
async function handleQuickRoomButton(interaction) {
    const gameKey = interaction.customId.replace('quickroom_', '');
    const gameData = QUICK_GAME_MAP[gameKey];

    if (!gameData) return interaction.reply({ content: '❌ ما أعرف هاللعبة.', flags: MessageFlags.Ephemeral });

    // نافذة Modal لكتابة اسم الغرفة
    const modal = new ModalBuilder()
        .setCustomId(`quickroom_modal_${gameKey}`)
        .setTitle(`🎮 إنشاء غرفة ${gameData.displayName}`);

    const nameInput = new TextInputBuilder()
        .setCustomId('room_name_input')
        .setLabel('اسم الغرفة')
        .setPlaceholder(`مثال: غرفة الصقور — ${gameData.displayName}`)
        .setStyle(TextInputStyle.Short)
        .setMinLength(2)
        .setMaxLength(30)
        .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(nameInput));
    await interaction.showModal(modal);
}

// معالج Modal إنشاء الغرفة
async function handleQuickRoomModal(interaction) {
    const gameKey = interaction.customId.replace('quickroom_modal_', '');
    const gameData = QUICK_GAME_MAP[gameKey];
    const roomName = interaction.fields.getTextInputValue('room_name_input');

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    await createRoom(null, roomName, gameData?.key || gameKey, interaction);
}

// معالج التفاعلات الرئيسي
async function handleRoomInteraction(interaction) {
    const id = interaction.customId;

    // أزرار الغرف السريعة
    if (id.startsWith('quickroom_') && !id.includes('modal')) {
        return handleQuickRoomButton(interaction);
    }

    if (id.startsWith('room_renew_')) {
        const roomId = id.replace('room_renew_', '');
        return renewRoom(interaction, roomId);
    }

    if (id.startsWith('room_delete_')) {
        const roomId = id.replace('room_delete_', '');
        const rooms = _loadRooms();
        const room = rooms[roomId];

        if (!room) return interaction.reply({ content: '❌ الغرفة مو موجودة.', flags: MessageFlags.Ephemeral });

        // التحقق من الملكية أو الإدارة
        const isOwner = room.ownerId === interaction.user.id;
        const isAdmin = interaction.member?.permissions.has(PermissionFlagsBits.Administrator);
        if (!isOwner && !isAdmin) {
            return interaction.reply({ content: '❌ هذي مو غرفتك.', flags: MessageFlags.Ephemeral });
        }

        // رسالة تأكيد الحذف
        const confirmRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`room_confirm_delete_${roomId}`)
                .setLabel('✅ إي، احذفها')
                .setStyle(ButtonStyle.Danger),
            new ButtonBuilder()
                .setCustomId('room_cancel_delete')
                .setLabel('❌ إلغاء')
                .setStyle(ButtonStyle.Secondary),
        );

        return interaction.reply({
            embeds: [new EmbedBuilder()
                .setColor('#E74C3C')
                .setTitle('⚠️ تأكيد الحذف')
                .setDescription(`> متأكد تريد تحذف غرفة **${room.name}**؟`)
            ],
            components: [confirmRow],
            flags: MessageFlags.Ephemeral,
        });
    }

    if (id.startsWith('room_confirm_delete_')) {
        const roomId = id.replace('room_confirm_delete_', '');
        const rooms = _loadRooms();
        const room = rooms[roomId];

        if (!room) return interaction.update({ content: '❌ الغرفة مو موجودة.', components: [] });

        const guild = interaction.guild;
        const ch = guild.channels.cache.get(room.channelId);
        const vc = room.voiceChannelId ? guild.channels.cache.get(room.voiceChannelId) : null;

        if (ch) await ch.delete('حذف الغرفة').catch(() => {});
        if (vc) await vc.delete('حذف الغرفة').catch(() => {});

        delete rooms[roomId];
        _dirty = true;

        return interaction.update({
            embeds: [new EmbedBuilder().setColor('#E74C3C').setTitle('🗑️ انحذفت الغرفة').setDescription(`> انحذفت **${room.name}**.`)],
            components: [],
        });
    }

    if (id === 'room_cancel_delete') {
        return interaction.update({ content: '❌ انلغى الحذف.', components: [], embeds: [] });
    }

    if (id.startsWith('room_lock_')) {
        const roomId = id.replace('room_lock_', '');
        const rooms = _loadRooms();
        const room = rooms[roomId];

        if (!room || room.ownerId !== interaction.user.id) {
            return interaction.reply({ content: '❌ هذي مو غرفتك.', flags: MessageFlags.Ephemeral });
        }

        const ch = interaction.guild.channels.cache.get(room.channelId);
        if (!ch) return interaction.reply({ content: '❌ القناة مو موجودة.', flags: MessageFlags.Ephemeral });

        const isLocked = room.isLocked || false;

        await ch.permissionOverwrites.edit(interaction.guild.roles.everyone.id, {
            SendMessages: isLocked ? true : false,
        });

        room.isLocked = !isLocked;
        _dirty = true;

        return interaction.reply({
            embeds: [new EmbedBuilder()
                .setColor(room.isLocked ? '#E74C3C' : '#2ECC71')
                .setTitle(room.isLocked ? '🔒 انقفلت الغرفة!' : '🔓 انفتحت الغرفة!')
                .setDescription(room.isLocked
                    ? '> هسه بس إنت تگدر تكتب بيها.'
                    : '> هسه الكل يگدر يكتب بيها.'
                )
                .setTimestamp()
            ],
            flags: MessageFlags.Ephemeral,
        });
    }

    if (id.startsWith('room_info_')) {
        const roomId = id.replace('room_info_', '');
        const rooms = _loadRooms();
        const room = rooms[roomId];

        if (!room) return interaction.reply({ content: '❌ الغرفة مو موجودة.', flags: MessageFlags.Ephemeral });

        const remaining = Math.max(0, room.expiresAt - Date.now());
        const days = Math.floor(remaining / 86400000);
        const hours = Math.floor((remaining % 86400000) / 3600000);

        const embed = new EmbedBuilder()
            .setColor(room.gameColor || '#9B59B6')
            .setTitle(`${room.gameEmoji || '🏠'} معلومات الغرفة`)
            .addFields(
                { name: '🏠 الاسم',    value: room.name, inline: true },
                { name: '🎮 اللعبة',  value: room.gameDisplay || room.game, inline: true },
                { name: '👑 المالك',   value: `<@${room.ownerId}>`, inline: true },
                { name: '⏰ باقي',  value: `${days} يوم و ${hours} ساعة`, inline: true },
                { name: '🔒 الحالة',  value: room.isLocked ? '🔒 مقفلة' : '🔓 مفتوحة', inline: true },
                { name: '📅 انعملت',  value: `<t:${Math.floor(room.createdAt / 1000)}:R>`, inline: true },
            )
            .setTimestamp();

        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }
}

// تصدير الوحدة
module.exports = {
    name: 'room-creator',
    aliases: ['غرفة جديدة', 'غرفة-جديدة', 'new-room', 'create-room'],
    description: 'يسوي غرفة خاصة',
    category: 'غرف',

    async execute(message, args) {
        if (!message.guild) return;

        const content = message.content.toLowerCase().trim();

        if (content === 'غرف' || content === 'rooms') return listRooms(message);
        if (content === 'غرفتي' || content === 'my-room') return manageRoom(message);
        if (content === 'حذف غرفة' || content === 'delete-room') return deleteRoom(message);

        if (content.startsWith('تجديد غرفة') || content.startsWith('renew-room')) {
            const rooms = _loadRooms();
            const myRoom = Object.values(rooms).find(r =>
                r.ownerId === message.author.id && r.guildId === message.guild.id
            );
            if (!myRoom) return message.reply('❌ ما عندك غرفة حتى تجدّدها.');

            const userData = db.getUserData(message.author.id);
            if ((userData.balance || 0) < ROOM_RENEW_COST) {
                return message.reply(`❌ تحتاج \`${ROOM_RENEW_COST.toLocaleString()}\` 💰 حتى تجدّدها. رصيدك: \`${(userData.balance || 0).toLocaleString()}\` 💰`);
            }

            db.removeMoney(message.author.id, ROOM_RENEW_COST);
            db.addTransaction(message.author.id, 'room_renew', -ROOM_RENEW_COST, `تجديد غرفة: ${myRoom.name}`);
            myRoom.expiresAt = Math.max(myRoom.expiresAt, Date.now()) + ROOM_DURATION;
            _dirty = true;

            return message.reply({
                embeds: [new EmbedBuilder()
                    .setColor('#2ECC71')
                    .setTitle('✅ تجددت الغرفة!')
                    .setDescription([
                        `> 🏠 **الغرفة:** ${myRoom.name}`,
                        `> ⏰ **تنتهي:** <t:${Math.floor(myRoom.expiresAt / 1000)}:R>`,
                    ].join('\n'))
                    .setTimestamp()
                ]
            });
        }

        // إنشاء غرفة جديدة
        const fullText = args.join(' ');
        let roomName = fullText;
        let gameName = '';

        for (const key of Object.keys(SUPPORTED_GAMES)) {
            if (fullText.toLowerCase().includes(key)) {
                gameName = key;
                roomName = fullText.toLowerCase().replace(key, '').trim();
                break;
            }
        }

        if (!roomName.trim()) roomName = `غرفة ${message.author.displayName}`;
        await createRoom(message, roomName, gameName);
    },

    // دوال مُصدَّرة
    createRoom,
    listRooms,
    manageRoom,
    deleteRoom,
    renewRoom,
    handleRoomInteraction,
    handleQuickRoomModal,
    cleanupExpiredRooms,
    normalizeExistingRoomNames,
    ROOM_COST,
    ROOM_RENEW_COST,
    SUPPORTED_GAMES,
    QUICK_GAME_MAP,
};
