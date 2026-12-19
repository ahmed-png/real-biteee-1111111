'use strict';
const appLogger = require('../../utils/app-logger');

/**
 * ╔══════════════════════════════════════════════════════════════════════╗
 * ║   🏆 NEXUS SERVER SETUP v4.0 — نظام بناء السيرفر الكامل 2060     ║
 * ║   يُفعَّل بكتابة: تفعيل سيرفر | اعادة تفعيل سيرفر | setup-server ║
 * ╚══════════════════════════════════════════════════════════════════════╝
 */

const {
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
    ChannelType, PermissionFlagsBits, PermissionsBitField
} = require('discord.js');
const config = require('../../config');
const db = require('../../utils/database');
const channelResolver = require('../../utils/channel-resolver');
const { resolveSetupAction } = require('../../utils/command-routing');

// الألوان
const C = {
    gold:   '#FFD700',
    cyan:   '#00FFFF',
    purple: '#9B59B6',
    green:  '#2ECC71',
    red:    '#E74C3C',
    blue:   '#3498DB',
    orange: '#FF8C00',
    pink:   '#FF69B4',
    dark:   '#2C3E50',
    neon:   '#39FF14',
    teal:   '#1ABC9C',
    indigo: '#6610F2',
};

// القوانين
const SERVER_RULES = [
    { num: '١', icon: '🚫', rule: 'ممنوع السب والتنمر بكل أشكاله وبأي لغة' },
    { num: '٢', icon: '🎵', rule: 'شارك روابط الأغاني والترفيه بالقنوات المخصصة إلها بس' },
    { num: '٣', icon: '👑', rule: 'لا تستغل صلاحياتك الإدارية ولا تستخدمها بشكل تعسفي' },
    { num: '٤', icon: '🕌', rule: 'ابتعدوا عن الطائفية والتعصب الديني أو القبلي؛ إحنا هنا حتى نلعب سوا' },
    { num: '٥', icon: '🛡️', rule: 'إذا عندك ملاحظة تخص أونر السيرفر، احچي وياه بالخاص وباحترام' },
    { num: '٦', icon: '☮️', rule: 'خلّونا نتعاون ونحافظ على جو هادي وممتع للجميع' },
    { num: '٧', icon: '📵', rule: 'لا تعلن عن سيرفر أو منتج أو خدمة بدون إذن الإدارة' },
    { num: '٨', icon: '🔞', rule: 'ممنوع نشر محتوى مسيء أو غير لائق أو مخصص للكبار' },
    { num: '٩', icon: '🤝', rule: 'احترموا كل الأعضاء، والتمييز العنصري ممنوع' },
];

// بنية السيرفر الكاملة
function buildServerStructure(guild) {
    return {
        categories: [
            {
                name: '01・WELCOME & INFO',
                emoji: '📌',
                locked: true,       // الفئة كلها للقراءة فقط
                channels: [
                    {
                        name: 'rules',
                        type: ChannelType.GuildText,
                        topic: '⚖️ القوانين الرسمية للسيرفر؛ اقروها والتزموا بيها حتى تبقى الأجواء حلوة.',
                        readOnly: true,
                        botPost: 'rules',   // البوت ينشر هنا
                    },
                    {
                        name: 'announcements',
                        type: ChannelType.GuildText,
                        topic: '📢 هنا تنزل الإدارة آخر الأخبار والتنبيهات المهمة.',
                        readOnly: true,
                        dbKey: 'announcementsChannel',
                    },
                    {
                        name: 'welcome',
                        type: ChannelType.GuildText,
                        topic: '🌟 رحّبوا بالأعضاء الجدد وخلوهم يحسون إنهم بين أهلهم.',
                        readOnly: true,
                        dbKey: 'welcomeChannel',
                    },
                    {
                        name: 'bot-commands',
                        type: ChannelType.GuildText,
                        topic: '⚙️ جرّب أوامر البوت هنا؛ اكتب «مساعدة» حتى تشوف الدليل الكامل.',
                        readOnly: false,
                        dbKey: 'botChannel',
                        botPost: 'botGuide',
                    },
                ]
            },
            {
                name: '02・COMMUNITY',
                emoji: '💬',
                channels: [
                    {
                        name: 'general-chat',
                        type: ChannelType.GuildText,
                        topic: '🗣️ سوالفكم العامة ومشاركاتكم اليومية مكانها هنا.',
                    },
                    {
                        name: 'media-share',
                        type: ChannelType.GuildText,
                        topic: '🎭 شارك الصور والميمز والمقاطع اللي تضحّككم.',
                    },
                    {
                        name: 'social-feed',
                        type: ChannelType.GuildText,
                        topic: '📱 شارك المقاطع والمنشورات الحلوة من منصات التواصل.',
                    },
                    {
                        name: 'birthdays',
                        type: ChannelType.GuildText,
                        topic: '🎂 عايدوا أعضاء السيرفر بأعياد ميلادهم وشاركوهم الفرحة.',
                        dbKey: 'birthdaysChannel',
                    },
                    {
                        name: 'ai-chat',
                        type: ChannelType.GuildText,
                        topic: '🧠 احچي ويا البوت الذكي؛ منشنه أو اكتب رسالتك وياه.',
                        dbKey: 'aiChannel',
                    },
                ]
            },
            {
                name: '03・ECONOMY',
                emoji: '💰',
                channels: [
                    {
                        name: 'bank',
                        type: ChannelType.GuildText,
                        topic: '🏦 تابع رصيدك، خذ مكافأتك اليومية، وجرّب أوامر الاقتصاد.',
                        dbKey: 'bankChannel',
                    },
                    {
                        name: 'shop',
                        type: ChannelType.GuildText,
                        topic: '🛍️ تفقد المتجر واكتشف الأغراض والعروض المتوفرة.',
                    },
                    {
                        name: 'investments',
                        type: ChannelType.GuildText,
                        topic: '💹 تابع السوق واستثمر بحسابك الافتراضي؛ المخاطرة عليك.',
                    },
                    {
                        name: 'leaderboard',
                        type: ChannelType.GuildText,
                        topic: '👑 شوف ترتيب الأعضاء وتحدّى أصحاب المراكز الأولى.',
                        dbKey: 'leaderboardChannel',
                        botPost: 'leaderboard',
                    },
                ]
            },
            {
                name: '04・BOT GAMES',
                emoji: '🎮',
                channels: [
                    {
                        name: 'mini-games',
                        type: ChannelType.GuildText,
                        topic: '🎲 العب الألعاب السريعة وتحدّى أصدقاءك.',
                        dbKey: 'gamesChannel',
                    },
                    {
                        name: 'trivia',
                        type: ChannelType.GuildText,
                        topic: '🧠 اختبر معلوماتك بتحديات وأسئلة متنوعة.',
                    },
                    {
                        name: 'casino',
                        type: ChannelType.GuildText,
                        topic: '🎲 ألعاب ترفيهية برصيد البوت الافتراضي؛ العب بمسؤولية.',
                    },
                    {
                        name: 'achievements',
                        type: ChannelType.GuildText,
                        topic: '⭐ تابع إنجازاتك ومستواك وتقدمك داخل البوت.',
                    },
                ]
            },
            {
                name: '05・GAMING HUB',
                emoji: '🕹️',
                channels: [
                    {
                        name: 'gaming-chat',
                        type: ChannelType.GuildText,
                        topic: '🎮 سوالف الألعاب ومشاركة اللقطات والنتائج.',
                    },
                    {
                        name: 'among-us',
                        type: ChannelType.GuildText,
                        topic: '👀 دور على لاعبين لـ Among Us؛ اكتب «غرفة جديدة» حتى تسوي غرفة.',
                        game: 'AmongUs',
                    },
                    {
                        name: 'pubg',
                        type: ChannelType.GuildText,
                        topic: '🔫 نسّق مباريات PUBG وسوّوا غرفة خاصة للعب.',
                        game: 'PUBG',
                    },
                    {
                        name: 'call-of-duty',
                        type: ChannelType.GuildText,
                        topic: '💥 دور على فريق لـ Call of Duty أو أنشئ غرفة خاصة.',
                        game: 'COD',
                    },
                    {
                        name: 'fortnite',
                        type: ChannelType.GuildText,
                        topic: '🏗️ اجمع فريق Fortnite ورتّبوا لعبتكم.',
                        game: 'Fortnite',
                    },
                    {
                        name: 'valorant',
                        type: ChannelType.GuildText,
                        topic: '🎯 نسّق مباريات Valorant وابحث عن أعضاء لفريقك.',
                        game: 'Valorant',
                    },
                    {
                        name: 'minecraft',
                        type: ChannelType.GuildText,
                        topic: '⛏️ شارك عوالم Minecraft وسوّوا غرفة للبناء والاستكشاف.',
                        game: 'Minecraft',
                    },
                    {
                        name: 'mobile-legends',
                        type: ChannelType.GuildText,
                        topic: '⚔️ كوّن فريق Mobile Legends ورتّبوا وقت اللعب.',
                        game: 'MobileLegends',
                    },
                    {
                        name: 'looking-for-group',
                        type: ChannelType.GuildText,
                        topic: '📣 دور على أعضاء للعب أو أعلن عن مجموعتك.',
                    },
                ]
            },
            {
                name: '06・COLOR STUDIO',
                emoji: '🎨',
                channels: [
                    {
                        name: 'color-roles',
                        type: ChannelType.GuildText,
                        topic: '🌈 اختار اللون اللي يعجبك من الأزرار وخلي حسابك على ذوقك.',
                        readOnly: true,
                        dbKey: 'colorsChannel',
                        dbKeys: ['colorChannelId'],
                        botPost: 'colors',
                    },
                ]
            },
            {
                name: '07・PRIVATE ROOMS',
                aliases: ['🏠 الغرف المخصصة', 'الغرف المخصصة'],
                dbKey: 'roomsCategoryId',
                emoji: '🏠',
                channels: [
                    {
                        name: 'room-guide',
                        type: ChannelType.GuildText,
                        topic: '💡 كل التفاصيل عن إنشاء غرفتك الخاصة وإدارتها موجودة هنا.',
                        readOnly: true,
                        dbKey: 'roomsChannel',
                        botPost: 'roomsGuide',
                    },
                ]
            },
            {
                name: '08・MODERATION',
                emoji: '⚖️',
                privateAdmin: true,
                channels: [
                    {
                        name: 'mod-actions',
                        type: ChannelType.GuildText,
                        topic: '📋 سجل إجراءات الإشراف والعقوبات داخل السيرفر.',
                        privateAdmin: true,
                        dbKey: 'punishmentsChannel',
                    },
                    {
                        name: 'member-reports',
                        type: ChannelType.GuildText,
                        topic: '📝 قناة خاصة لمتابعة بلاغات الأعضاء من قبل الإدارة.',
                        privateAdmin: true,
                        dbKey: 'reportsChannel',
                    },
                    {
                        name: 'security-logs',
                        type: ChannelType.GuildText,
                        topic: '🔒 سجلات الحماية والتنبيهات الأمنية الخاصة بالسيرفر.',
                        privateAdmin: true,
                        dbKey: 'securityLogChannelId',
                    },
                ]
            },
            {
                name: '09・TIMEOUT',
                emoji: '🔒',
                isJail: true,
                channels: [
                    {
                        name: 'timeout-room',
                        type: ChannelType.GuildText,
                        topic: '⛓️ مساحة الأعضاء الموقوفين مؤقتاً؛ تواصلوا مع الإدارة للاستفسار.',
                        dbKey: 'jailChannel',
                    },
                ]
            },
            {
                name: '10・STAFF',
                emoji: '👑',
                privateAdmin: true,
                channels: [
                    {
                        name: 'owner-panel',
                        type: ChannelType.GuildText,
                        topic: '🔐 قناة خاصة بمالك السيرفر؛ اكتب «داشبورد» لفتح لوحة التحكم.',
                        privateAdmin: true,
                        dbKey: 'ownerChannel',
                    },
                    {
                        name: 'staff-chat',
                        type: ChannelType.GuildText,
                        topic: '🛠️ مساحة الإدارة للنقاشات والتنسيق الداخلي.',
                        privateAdmin: true,
                        dbKey: 'adminChannel',
                    },
                    {
                        name: 'audit-logs',
                        type: ChannelType.GuildText,
                        topic: '📊 سجل أحداث السيرفر لمراجعة النشاط والتغييرات.',
                        privateAdmin: true,
                        dbKey: 'logChannel',
                        dbKeys: ['logChannelId'],
                    },
                ]
            },
            {
                name: '11・VOICE LOUNGE',
                emoji: '🔊',
                voice: true,
                channels: [
                    {
                        name: 'create-your-room',
                        type: ChannelType.GuildVoice,
                        topic: 'ادخل هنا حتى ينشئ لك البوت ردهة صوتية خاصة وينقلك إلها.',
                        dbKey: 'autoVoiceChannelId',
                    },
                    { name: 'community-lounge-01', aliases: ['general-voice-01'], type: ChannelType.GuildVoice, topic: 'ردهة صوتية عامة للسوالف والتعارف.' },
                    { name: 'community-lounge-02', aliases: ['general-voice-02'], type: ChannelType.GuildVoice, topic: 'ردهة إضافية للمجتمع إذا زاد الزحام.' },
                    { name: 'among-us-voice', aliases: ['voice-among-us'], type: ChannelType.GuildVoice, topic: 'اجتمعوا هنا ونسّقوا جولة Among Us.' },
                    { name: 'pubg-voice', aliases: ['voice-pubg'], type: ChannelType.GuildVoice, topic: 'ردهة فريق PUBG والتنسيق قبل اللعب.' },
                    { name: 'call-of-duty-voice', aliases: ['voice-call-of-duty'], type: ChannelType.GuildVoice, topic: 'تواصلوا ونسّقوا مباريات Call of Duty.' },
                    { name: 'fortnite-voice', aliases: ['voice-fortnite'], type: ChannelType.GuildVoice, topic: 'ردهة فريق Fortnite.' },
                    { name: 'valorant-voice', aliases: ['voice-valorant'], type: ChannelType.GuildVoice, topic: 'نسّقوا اللعب والتواصل في Valorant.' },
                    { name: 'mobile-legends-voice', aliases: ['voice-mobile-legends'], type: ChannelType.GuildVoice, topic: 'ردهة فريق Mobile Legends.' },
                    { name: 'music-lounge', type: ChannelType.GuildVoice, topic: 'ردهة هادئة للموسيقى والسوالف.' },
                    { name: 'afk-lounge', type: ChannelType.GuildVoice, topic: 'مكان مؤقت للأعضاء الغايبين.' },
                ]
            },
        ]
    };
}

async function upsertBotMessage(channel, payload, title, guild) {
    const botId = guild.client?.user?.id;
    if (botId) {
        const messages = await channel.messages.fetch({ limit: 100 });
        const existing = messages.find(message =>
            message.author.id === botId &&
            message.embeds.some(embed => embed.title === title)
        );
        if (existing) {
            await existing.edit(payload);
            return existing;
        }
    }
    return channel.send(payload);
}

// نشر القوانين
async function postRules(guild, rulesChannel) {
    try {
        // Embed القوانين الرئيسي
        const rulesEmbed = new EmbedBuilder()
            .setColor(C.gold)
            .setTitle('⚖️ قوانين السيرفر')
            .setDescription([
                '```ansi',
                '\u001b[1;33m══════════════════════════════════════════\u001b[0m',
                '\u001b[1;33m       قوانين لازم الكل يلتزم بيها       \u001b[0m',
                '\u001b[1;33m══════════════════════════════════════════\u001b[0m',
                '```',
                '',
                '> 📌 **كل الأعضاء لازم يقروها ويلتزمون بيها**',
                '> ⚠️ **مخالفة القوانين ممكن يترتب عليها إجراء إشرافي**',
            ].join('\n'))
            .setThumbnail(guild.iconURL({ size: 256 }) || null)
            .setTimestamp()
            .setFooter({ text: `${guild.name} • نظام القوانين الرسمي`, iconURL: guild.iconURL() || undefined });

        SERVER_RULES.forEach(r => {
            rulesEmbed.addFields({
                name: `${r.icon} القانون ${r.num}`,
                value: `> ${r.rule}`,
                inline: false,
            });
        });

        // Embed الإقرار
        const acceptEmbed = new EmbedBuilder()
            .setColor(C.green)
            .setTitle('✅ موافقتك على القوانين')
            .setDescription([
                '**بانضمامك للسيرفر، إنت توافق على:**',
                '',
                '• 📖 تقرا كل القوانين المذكورة فوق',
                '• ✅ تلتزم بيها بكل الأوقات',
                '• ⚖️ تتعاون ويّا الإدارة إذا صارت مخالفة',
                '• 🤝 تساعدنا نخلي المكان إيجابي ومحترم',
                '',
                '```',
                'نتمنى لك وقت حلو بسيرفرنا! 🎮✨',
                '```',
            ].join('\n'))
            .setTimestamp();

        await upsertBotMessage(rulesChannel, { embeds: [rulesEmbed] }, rulesEmbed.data.title, guild);
        await upsertBotMessage(rulesChannel, { embeds: [acceptEmbed] }, acceptEmbed.data.title, guild);
        appLogger.info('[ServerSetup] تم نشر القوانين');
        return true;
    } catch (err) {
        appLogger.error('[ServerSetup] خطأ في نشر القوانين:', err.message);
        return false;
    }
}

// نشر شرح نظام الغرف
async function postRoomsGuide(guild, roomsChannel) {
    try {
        const embed = new EmbedBuilder()
            .setColor(C.purple)
            .setTitle('🏠 دليل الغرف الخاصة')
            .setDescription([
                '```ansi',
                '\u001b[1;35m═══════════════════════════════════════\u001b[0m',
                '\u001b[1;35m       سوّي غرفتك الخاصة هسه! 🏠      \u001b[0m',
                '\u001b[1;35m═══════════════════════════════════════\u001b[0m',
                '```',
            ].join('\n'))
            .addFields(
                {
                    name: '🎮 الألعاب المتوفرة',
                    value: [
                        '> **👾 امونق اص** (Among Us)',
                        '> **🔫 ببجي** (PUBG)',
                        '> **💥 كول اوف ديوتي** (COD)',
                        '> **🏗️ فورتنايت** (Fortnite)',
                        '> **🎯 فالورانت** (Valorant)',
                        '> **⛏️ ماين كرافت** (Minecraft)',
                        '> **🌟 موبايل ليجند** (Mobile Legends)',
                    ].join('\n'),
                    inline: false,
                },
                {
                    name: '🏠 تسوي غرفة خاصة',
                    value: [
                        '```',
                        'الأمر: غرفة جديدة [اسم الغرفة] [اللعبة]',
                        'مثال: غرفة جديدة غرفة الصقور ببجي',
                        'مثال: غرفة جديدة عشيرة النور موبايل ليجند',
                        '```',
                        '💰 **السعر:** **2,500** عملة من البنك',
                        '⏰ **المدة:** 7 أيام (وتگدر تجدّدها)',
                        '👑 **الصلاحيات:** تتحكم بالغرفة',
                    ].join('\n'),
                    inline: false,
                },
                {
                    name: '⚙️ شتگدر تسوي بصفتك المالك',
                    value: [
                        '✅ تغيّر اسم الغرفة',
                        '✅ تنقل أعضاء من الروم الصوتي',
                        '✅ تكتم الأعضاء',
                        '✅ تقفل الغرفة أو تفتحها',
                        '✅ تجدّد الغرفة (+1000 عملة)',
                        '✅ تحذف الغرفة بأي وقت',
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '⚠️ قواعد الغرف',
                    value: [
                        '❌ قوانين السيرفر تنطبق عليها',
                        '❌ لا تسيء للأعضاء',
                        '❌ لا تنشر إعلانات تجارية',
                        '❌ الغرف اللي ما تنستخدم لمدة 48 ساعة تنحذف',
                        '❌ لكل شخص غرفة وحدة بس',
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '📋 أوامر الغرف',
                    value: [
                        '`غرفة جديدة [اسم] [لعبة]` — تسوي غرفة',
                        '`غرف` — تشوف الغرف الشغّالة',
                        '`غرفتي` — تدير غرفتك بالأزرار',
                        '`تجديد غرفة` — تجدّدها 7 أيام (1000 💰)',
                        '`حذف غرفة` — تحذف غرفتك',
                    ].join('\n'),
                    inline: false,
                }
            )
            .setFooter({ text: '💡 الغرف تنحذف وحدها إذا انتهت مدتها أو ما استخدمها أحد' })
            .setTimestamp();

        // أزرار إنشاء غرفة سريع
        const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('quickroom_pubg').setLabel('🔫 ببجي').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('quickroom_cod').setLabel('💥 COD').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('quickroom_valorant').setLabel('🎯 فالورانت').setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId('quickroom_ml').setLabel('🌟 موبايل ليجند').setStyle(ButtonStyle.Secondary),
        );
        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('quickroom_fortnite').setLabel('🏗️ فورتنايت').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('quickroom_among').setLabel('👾 أموك اص').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('quickroom_minecraft').setLabel('⛏️ ماين كرافت').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('quickroom_custom').setLabel('🏠 غرفة خاصة').setStyle(ButtonStyle.Danger),
        );

        await upsertBotMessage(roomsChannel, { embeds: [embed], components: [row1, row2] }, embed.data.title, guild);
        appLogger.info('[ServerSetup] تم نشر دليل الغرف');
        return true;
    } catch (err) {
        appLogger.error('[ServerSetup] خطأ في نشر شرح الغرف:', err.message);
        return false;
    }
}

// نشر شرح الألوان
async function postColorsGuide(guild, colorsChannel) {
    try {
        const colorSystem = require('../../utils/color-system');
        await colorSystem.setupColorChannel(guild, colorsChannel, null);
        return true;
    } catch (err) {
        appLogger.error('[ServerSetup] خطأ في إعداد قناة الألوان:', err.message);
        return false;
    }
}

// نشر دليل البوت
async function postBotGuide(guild, botChannel) {
    try {
        const embed = new EmbedBuilder()
            .setColor(C.cyan)
            .setTitle('🤖 دليل البوت — إصدار 2060')
            .setDescription([
                '```ansi',
                '\u001b[1;36m══════════════════════════════════════════════\u001b[0m',
                '\u001b[1;36m     هلا بيك بأذكى بوت ديسكورد! 🧠🚀     \u001b[0m',
                '\u001b[1;36m══════════════════════════════════════════════\u001b[0m',
                '```',
                '> **البوت يشتغل بدون بادئة — اكتب الأمر دغري!**',
            ].join('\n'))
            .addFields(
                {
                    name: '💰 الاقتصاد',
                    value: [
                        '`رصيد` — تعرف على رصيدك',
                        '`يومي` — مكافأتك اليومية',
                        '`عمل` — اجمع عملات',
                        '`متجر` — تسوّق',
                        '`استثمار` — استثمر عملاتك',
                        '`بنك` — خدمات البنك',
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '🎮 الألعاب',
                    value: [
                        '`العاب` — قائمة الألعاب',
                        '`xo @شخص` — XO',
                        '`رحجة @شخص` — حجرة، ورقة',
                        '`تريفيا` — جرّب معلوماتك',
                        '`كازينو` — ألعاب الكازينو',
                        '`سباق` — سباق الألعاب',
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '📊 حسابك',
                    value: [
                        '`بروفايل` — حسابك',
                        '`مستوى` — مستواك وXP',
                        '`إنجازات` — إنجازاتك',
                        '`تحديات` — تحدياتك اليومية',
                        '`سمعة @شخص` — سمعتك',
                        '`rep @شخص` — زيد سمعة عضو',
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '🏠 الغرف',
                    value: [
                        '`غرفة جديدة [اسم] [لعبة]`',
                        '`غرف` — كل الغرف',
                        '`غرفتي` — تدير غرفتك',
                        '`تجديد غرفة` — تجدّدها',
                        '`حذف غرفة` — تحذفها',
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '🎨 التخصيص',
                    value: [
                        '`ألوان` — ألوان حسابك',
                        '`لون [اسم]` — تغيّر لونك',
                        '`بول [سؤال]` — تسوي استطلاع',
                        '`كلان` — تدير الكلان',
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '🛡️ الإدارة',
                    value: [
                        '`مساعدة` — قائمة الأوامر',
                        '`تقرير @شخص` — بلّغ عن عضو',
                        '`عقوبات` — إجراءات الإشراف',
                        '`بان @شخص` — حظر',
                        '`ميوت @شخص` — كتم',
                    ].join('\n'),
                    inline: true,
                },
                {
                    name: '🧠 الذكاء الاصطناعي',
                    value: [
                        '> 💬 **احچي ويا البوت بقناة البوت-الذكي**',
                        '> 🤖 يتذكر محادثاتك السابقة',
                        '> 📚 يتعلم من الأعضاء باستمرار',
                        '> 🌟 يتأقلم ويا أسلوبك',
                    ].join('\n'),
                    inline: false,
                }
            )
            .setFooter({ text: '🚀 بوت 2060 — الذكاء الاصطناعي بإصدار أحدث' })
            .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('bot_guide_economy').setLabel('💰 الاقتصاد').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('bot_guide_games').setLabel('🎮 الألعاب').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('bot_guide_rooms').setLabel('🏠 الغرف').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('bot_guide_ai').setLabel('🧠 الذكاء').setStyle(ButtonStyle.Danger),
        );

        await upsertBotMessage(botChannel, { embeds: [embed], components: [row] }, embed.data.title, guild);
        appLogger.info('[ServerSetup] تم نشر دليل البوت');
        return true;
    } catch (err) {
        appLogger.error('[ServerSetup] خطأ في نشر دليل البوت:', err.message);
        return false;
    }
}

// Embed شريط التقدم
function buildProgressEmbed(status, percent, isReset) {
    const filled = Math.floor(percent / 5);
    const empty = 20 - filled;
    const bar = '█'.repeat(filled) + '░'.repeat(empty);

    return new EmbedBuilder()
        .setColor(percent === 100 ? C.green : C.cyan)
        .setTitle(isReset ? '♻️ إعادة تجهيز السيرفر' : '🚀 تجهيز السيرفر')
        .setDescription([
            '```ansi',
            '\u001b[1;36m[' + bar + ']\u001b[0m',
            `\u001b[1;33m${percent}%\u001b[0m`,
            '```',
            `> **${status}**`,
        ].join('\n'))
        .setTimestamp();
}

// Embed النتيجة النهائية
function buildSuccessEmbed(guild, results, isReset) {
    const hasIssues = results.errors > 0;
    const cleanupFailures = results.cleanupFailures || [];
    return new EmbedBuilder()
        .setColor(hasIssues ? C.orange : C.gold)
        .setTitle(isReset
            ? hasIssues ? '⚠️ اكتملت إعادة التجهيز مع ملاحظات' : '✅ رجعنا جهّزنا السيرفر!'
            : hasIssues ? '⚠️ اكتمل التجهيز مع ملاحظات' : '🚀 السيرفر صار جاهز!')
        .setDescription([
            '```ansi',
            '\u001b[1;32m══════════════════════════════════════\u001b[0m',
            '\u001b[1;32m    السيرفر صار جاهز ومترتّب! 🎮     \u001b[0m',
            '\u001b[1;32m══════════════════════════════════════\u001b[0m',
            '```',
            `> 🏠 **السيرفر:** ${guild.name}`,
            `> 📅 **الوقت:** <t:${Math.floor(Date.now() / 1000)}:f>`,
            ...(isReset ? [] : ['> 🔄 **تم فحص الموجود وإضافة الناقص بدون حذف القنوات.**']),
            ...(hasIssues ? ['', '> ⚠️ بعض الخطوات ما اكتملت؛ راجع تفاصيل المشاكل أدناه.'] : []),
        ].join('\n'))
        .addFields(
            {
                name: '📁 الأقسام',
                value: `**${results.categories}** جديدة • **${results.existingCategories || 0}** موجودة`,
                inline: true,
            },
            {
                name: '📣 القنوات',
                value: `**${results.channels}** جديدة • **${results.existingChannels || 0}** موجودة`,
                inline: true,
            },
            {
                name: '🔄 التحديثات',
                value: `**${(results.categoriesUpdated || 0) + (results.channelsUpdated || 0)}** تحديث`,
                inline: true,
            },
            { name: '❌ المشاكل', value: `**${results.errors}** مشكلة`,      inline: true },
            {
                name: '📋 شنو صار',
                value: [
                    '✅ قنوات المعلومات والإعلانات',
                    '✅ قنوات الدردشة العامة',
                    '✅ قنوات البنك والاقتصاد',
                    '✅ قنوات ألعاب البوت',
                    '✅ غرف لـ 8 ألعاب شهيرة وMobile Legends',
                    '✅ نظام ألوان تفاعلي بالأزرار',
                    '✅ نظام غرف خاصة بالأزرار',
                    '✅ قنوات خاصة للإدارة',
                    '✅ ردهات صوتية للألعاب والمجتمع + ردهة تلقائية',
                    '✅ نشر القوانين تلقائياً ✨',
                    '✅ نشر الأدلة تلقائياً ✨',
                ].join('\n'),
                inline: false,
            },
            ...(cleanupFailures.length > 0 ? [{
                name: '⚠️ قنوات تعذر حذفها',
                value: cleanupFailures.slice(0, 10)
                    .map(channel => `• ${channel.name} (${channel.id})`)
                    .join('\n')
                    .slice(0, 1024),
                inline: false,
            }] : [])
        )
        .setThumbnail(guild.iconURL({ size: 256 }) || null)
        .setTimestamp()
        .setFooter({ text: '🤖 بوت 2060 — كلشي جاهز للخدمة' });
}

function normalizeChannelName(name) {
    return String(name || '').normalize('NFKC').toLowerCase().trim();
}

function findExistingChannel(channels, definition, type, guildData, parentId = null) {
    const keys = [definition.dbKey, ...(Array.isArray(definition.dbKeys) ? definition.dbKeys : [])]
        .filter(Boolean);
    for (const key of keys) {
        const savedChannel = guildData[key] ? channels.get(guildData[key]) : null;
        if (savedChannel?.type === type) return savedChannel;
    }

    const names = new Set([definition.name, ...(definition.aliases || [])].map(normalizeChannelName));
    const matches = [...channels.values()].filter(channel =>
        channel.type === type && names.has(normalizeChannelName(channel.name))
    );
    matches.sort((a, b) => Number(b.parentId === parentId) - Number(a.parentId === parentId));
    return matches[0] || null;
}

function getOverwriteOptions(overwrite) {
    const options = {};
    for (const permission of new PermissionsBitField(overwrite.allow || []).toArray()) {
        options[permission] = true;
    }
    for (const permission of new PermissionsBitField(overwrite.deny || []).toArray()) {
        options[permission] = false;
    }
    return options;
}

async function reconcilePermissionOverwrites(channel, overwrites, reason) {
    const manager = channel.permissionOverwrites;
    if (typeof manager?.edit !== 'function') return false;

    let updated = false;
    for (const overwrite of overwrites) {
        const options = getOverwriteOptions(overwrite);
        const current = manager.cache?.get(overwrite.id);
        const alreadyMatches = current && Object.entries(options).every(([permission, allowed]) =>
            allowed
                ? current.allow.has(permission)
                : current.deny.has(permission)
        );
        if (alreadyMatches) continue;

        await manager.edit(overwrite.id, options, { reason });
        updated = true;
    }
    return updated;
}

async function updateExistingChannel(channel, definition, parent, overwrites, results, kind) {
    let updated = false;
    const apply = async (label, action) => {
        try {
            const result = await action();
            if (result) channel = result;
            updated = true;
        } catch (error) {
            results.errors++;
            appLogger.error(`[ServerSetup] تعذر تحديث ${label} (${channel.id}):`, error.message);
        }
    };

    if (channel.name !== definition.name && typeof channel.setName === 'function') {
        await apply(`اسم ${definition.name}`, () => channel.setName(definition.name, 'تحديث هيكل السيرفر'));
    }
    if (parent && channel.parentId !== parent.id && typeof channel.setParent === 'function') {
        await apply(`قسم ${definition.name}`, () =>
            channel.setParent(parent, { lockPermissions: false, reason: 'تحديث هيكل السيرفر' })
        );
    }
    if (definition.topic && channel.topic !== definition.topic && typeof channel.setTopic === 'function') {
        await apply(`وصف ${definition.name}`, () => channel.setTopic(definition.topic, 'تحديث وصف القناة'));
    }
    try {
        if (await reconcilePermissionOverwrites(channel, overwrites, 'تحديث صلاحيات هيكل السيرفر')) {
            updated = true;
        }
    } catch (error) {
        results.errors++;
        appLogger.error(`[ServerSetup] تعذر تحديث صلاحيات ${definition.name} (${channel.id}):`, error.message);
    }

    if (updated) results[`${kind}Updated`]++;
    return channel;
}

// دالة البناء الرئيسية
async function buildServer(guild, progressMsg, isReset = false) {
    const structure = buildServerStructure(guild);
    const guildData = db.getGuildData(guild.id);
    const hadWelcomeChannel = Boolean(guildData.welcomeChannel);
    const results = {
        categories: 0,
        channels: 0,
        categoriesUpdated: 0,
        channelsUpdated: 0,
        existingCategories: 0,
        existingChannels: 0,
        errors: 0,
        cleanupFailures: [],
    };
    const botMember = guild.members.me;

    // خريطة لحفظ مراجع القنوات المنشأة
    const channelRefs = {};

    // الخطوة 1: حذف البنية القديمة
    await progressMsg.edit({ embeds: [buildProgressEmbed('🗑️ دا أحذف البنية القديمة...', 5, isReset)] }).catch(() => {});

    if (isReset) {
        await deleteExistingChannels(guild, progressMsg.channel, results);
        assertCleanupComplete(results);
    }

    await progressMsg.edit({ embeds: [buildProgressEmbed('🏗️ دا أنشئ الرتب الأساسية...', 12, isReset)] }).catch(() => {});

    // الخطوة 2: إنشاء الرتب
    let adminRole = guild.roles.cache.find(r => r.name === '🛡️ إدارة');
    if (!adminRole) {
        adminRole = await guild.roles.create({
            name: '🛡️ إدارة',
            color: '#E74C3C',
            hoist: true,
            permissions: [PermissionFlagsBits.Administrator],
            reason: '⚙️ إعداد السيرفر التلقائي',
        }).catch(() => null);
    }

    // رتبة السجن
    const jailRoleName = config.jailRoleName || '🔒┃سجين';
    let jailRole = guild.roles.cache.find(r =>
        r.name === jailRoleName || r.name === config.jailRoleName ||
        r.name.toLowerCase().includes('سجين') || r.name.toLowerCase().includes('jail')
    );
    if (!jailRole) {
        jailRole = await guild.roles.create({
            name: jailRoleName,
            color: '#000000',
            reason: '⚙️ إعداد السيرفر التلقائي - رتبة السجن',
        }).catch(() => null);
    }
    if (jailRole) {
        guildData.jailRole = jailRole.id;
    }

    // رتبة الكتم
    const muteRoleName = config.muteRoleName || '🔇┃مكتوم';
    let muteRole = guild.roles.cache.find(r =>
        r.name === muteRoleName || r.name === config.muteRoleName ||
        r.name.toLowerCase().includes('مكتوم') || r.name.toLowerCase().includes('muted')
    );
    if (!muteRole) {
        muteRole = await guild.roles.create({
            name: muteRoleName,
            color: '#808080',
            reason: '⚙️ إعداد السيرفر التلقائي - رتبة الكتم',
        }).catch(() => null);
    }
    if (muteRole) {
        guildData.muteRole = muteRole.id;
    }

    const everyoneRole = guild.roles.everyone;
    const botChannelPermissions = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.AddReactions,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
        PermissionFlagsBits.MoveMembers,
    ];
    const totalCats = structure.categories.length;
    let progress = 15;
    const channelCollection = !isReset && typeof guild.channels.fetch === 'function'
        ? (await guild.channels.fetch()) || guild.channels.cache
        : guild.channels.cache;

    // الخطوة 3: استعادة الهيكل الموجود وإضافة الناقص
    for (let i = 0; i < structure.categories.length; i++) {
        const catDef = structure.categories[i];
        progress = 15 + Math.floor((i / totalCats) * 65);

        await progressMsg.edit({
            embeds: [buildProgressEmbed(`🏗️ مراجعة: ${catDef.name}`, progress, isReset)]
        }).catch(() => {});

        try {
            // صلاحيات الفئة
            const catPermissions = [];
            if (jailRole) {
                if (catDef.isJail) {
                    catPermissions.push({ id: jailRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
                } else {
                    catPermissions.push({ id: jailRole.id, deny: [PermissionFlagsBits.ViewChannel] });
                }
            }

            if (catDef.isJail) {
                catPermissions.push({ id: everyoneRole.id, deny: [PermissionFlagsBits.ViewChannel] });
                if (adminRole) {
                    catPermissions.push({ id: adminRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] });
                }
            } else if (catDef.privateAdmin) {
                catPermissions.push({ id: everyoneRole.id, deny: [PermissionFlagsBits.ViewChannel] });
                if (adminRole) {
                    catPermissions.push({ id: adminRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] });
                }
            } else if (catDef.locked) {
                catPermissions.push({
                    id: everyoneRole.id,
                    allow: [PermissionFlagsBits.ViewChannel],
                    deny: [PermissionFlagsBits.SendMessages],
                });
                if (adminRole) {
                    catPermissions.push({ id: adminRole.id, allow: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages] });
                }
            }
            if (botMember) {
                catPermissions.push({ id: botMember.id, allow: botChannelPermissions });
            }

            let category = findExistingChannel(
                channelCollection,
                catDef,
                ChannelType.GuildCategory,
                guildData
            );
            const categoryCreated = !category;
            if (category) {
                category = await updateExistingChannel(
                    category,
                    catDef,
                    null,
                    catPermissions,
                    results,
                    'categories'
                );
                results.existingCategories++;
            } else {
                category = await guild.channels.create({
                    name: catDef.name,
                    type: ChannelType.GuildCategory,
                    permissionOverwrites: catPermissions,
                    reason: '⚙️ إعداد السيرفر',
                });
                results.categories++;
                channelCollection.set?.(category.id, category);
            }
            if (catDef.dbKey) {
                guildData[catDef.dbKey] = category.id;
                channelRefs[catDef.dbKey] = category;
            }

            // إنشاء القنوات داخل الفئة
            for (const chDef of catDef.channels) {
                try {
                    const chPermissions = [];

                    if (catDef.privateAdmin || chDef.privateAdmin) {
                        // قنوات الإدارة السرية
                        chPermissions.push({ id: everyoneRole.id, deny: [PermissionFlagsBits.ViewChannel] });
                        if (adminRole) {
                            chPermissions.push({ id: adminRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] });
                        }
                    } else if (chDef.adminOnly) {
                        // مرئية للجميع لكن الكتابة للإدارة فقط
                        chPermissions.push({
                            id: everyoneRole.id,
                            allow: [PermissionFlagsBits.ViewChannel],
                            deny: [PermissionFlagsBits.SendMessages],
                        });
                        if (adminRole) {
                            chPermissions.push({ id: adminRole.id, allow: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages] });
                        }
                    } else if (chDef.readOnly || catDef.locked) {
                        // للقراءة فقط
                        chPermissions.push({
                            id: everyoneRole.id,
                            allow: [PermissionFlagsBits.ViewChannel],
                            deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.AddReactions],
                        });
                        if (adminRole) {
                            chPermissions.push({ id: adminRole.id, allow: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.AddReactions] });
                        }
                    }
                    if (botMember && (chDef.type || ChannelType.GuildText) === ChannelType.GuildText) {
                        chPermissions.push({ id: botMember.id, allow: botChannelPermissions });
                    }

                    const channelType = chDef.type || ChannelType.GuildText;
                    let channel = findExistingChannel(
                        channelCollection,
                        chDef,
                        channelType,
                        guildData,
                        category.id
                    );
                    const channelCreated = !channel;
                    if (channel) {
                        channel = await updateExistingChannel(
                            channel,
                            chDef,
                            category,
                            chPermissions,
                            results,
                            'channels'
                        );
                        results.existingChannels++;
                    } else {
                        channel = await guild.channels.create({
                            name: chDef.name,
                            type: channelType,
                            parent: category,
                            topic: chDef.topic || null,
                            permissionOverwrites: chPermissions,
                            reason: '⚙️ إعداد السيرفر',
                        });
                        results.channels++;
                        channelCollection.set?.(channel.id, channel);
                    }

                    // حفظ معرف القنوات المهمة
                    const settingKeys = [
                        ...(chDef.dbKey ? [chDef.dbKey] : []),
                        ...(Array.isArray(chDef.dbKeys) ? chDef.dbKeys : []),
                    ];
                    for (const key of settingKeys) {
                        guildData[key] = channel.id;
                        channelRefs[key] = channel;
                    }
                    if (chDef.name === 'general-chat') channelRefs.completionChannel = channel;

                    // تسجيل مرجع للنشر لاحقاً
                    if (chDef.botPost) {
                        channelRefs[`post_${chDef.botPost}`] = channel;
                    }

                    if (channelCreated) await _sleep(350);
                } catch (err) {
                    results.errors++;
                    appLogger.error(`[ServerSetup] فشل إنشاء ${chDef.name}:`, err.message);
                }
            }

            if (categoryCreated) await _sleep(400);
        } catch (err) {
            results.errors++;
            appLogger.error(`[ServerSetup] فشل إنشاء فئة ${catDef.name}:`, err.message);
        }
    }

    // الخطوة 4: حفظ البيانات + مسح cache القنوات
    if (!hadWelcomeChannel && guildData.welcomeChannel) guildData.welcomeEnabled = true;
    guildData.setupComplete = true;
    guildData.setupDate = Date.now();
    db.updateGuildData(guild.id, guildData);

    // مسح cache channel-resolver وإعادة بنائه بناءً على القنوات المنشأة
    channelResolver.invalidate(guild.id);
    // حفظ القنوات المعروفة من channelRefs مباشرة
    for (const [key, ch] of Object.entries(channelRefs)) {
        if (Object.hasOwn(channelResolver.CHANNEL_NAMES, key) && ch && ch.id) {
            channelResolver.save(guild.id, key, ch.id);
        }
    }

    // الخطوة 5: نشر المحتوى
    await progressMsg.edit({ embeds: [buildProgressEmbed('📝 دا أنشر القوانين والأدلة...', 88, isReset)] }).catch(() => {});

    // نشر القوانين
    if (channelRefs['post_rules']) {
        if (!await postRules(guild, channelRefs['post_rules'])) results.errors++;
    }

    // نشر دليل الغرف
    if (channelRefs['post_roomsGuide']) {
        if (!await postRoomsGuide(guild, channelRefs['post_roomsGuide'])) results.errors++;
    }

    // نشر دليل الألوان
    if (channelRefs['post_colors']) {
        try {
            const colorRoles = require('./color-roles');
            await colorRoles.createGuildColorRoles(guild);
        } catch (err) {
            appLogger.error('[ServerSetup] خطأ في إنشاء رتب الألوان:', err.message);
        }
        if (!await postColorsGuide(guild, channelRefs['post_colors'])) results.errors++;
    }

    // نشر دليل البوت
    if (channelRefs['post_botGuide']) {
        if (!await postBotGuide(guild, channelRefs['post_botGuide'])) results.errors++;
    }

    // نشر لوحة المتصدرين الأولية
    if (channelRefs['post_leaderboard']) {
        try {
            const leaderboard = require('../main/leaderboard');
            await leaderboard.sendLeaderboardToChannel(
                channelRefs['post_leaderboard'],
                guild.client,
                guild.id
            );
            appLogger.info('[ServerSetup] تم نشر لوحة المتصدرين');
        } catch (err) {
            appLogger.warn('[ServerSetup] تعذر نشر لوحة المتصدرين:', err.message);
        }
    }

    await progressMsg.edit({ embeds: [buildProgressEmbed('✅ خلص تجهيز السيرفر!', 100, isReset)] }).catch(() => {});

    let sourceChannelDeleted = false;
    if (isReset && progressMsg.channel) {
        try {
            await progressMsg.channel.delete('♻️ إعادة تفعيل');
            sourceChannelDeleted = true;
        } catch (error) {
            results.errors++;
            results.cleanupFailures.push({
                name: progressMsg.channel.name,
                id: progressMsg.channel.id,
                reason: error.message || 'تعذر حذف القناة',
            });
            appLogger.error(`[ServerSetup] تعذر حذف قناة تنفيذ إعادة التفعيل ${progressMsg.channel.id}:`, error.message);
        }
    }

    return { results, channelRefs, sourceChannelDeleted };
}

async function deleteExistingChannels(guild, preservedChannel, results) {
    const botMember = guild.members?.me
        || (typeof guild.members?.fetchMe === 'function' ? await guild.members.fetchMe() : null);
    if (botMember && !botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
        throw new Error('البوت ما عنده صلاحية Manage Channels (إدارة القنوات). أضفها له ثم أعد المحاولة؛ ما حذفت أي قناة.');
    }

    const channelManager = guild.channels;
    const channels = typeof channelManager.fetch === 'function'
        ? await channelManager.fetch()
        : channelManager.cache;
    if (!channels || typeof channels.values !== 'function') {
        throw new Error('تعذر جلب قنوات السيرفر؛ ألغيت إعادة التفعيل حتى ما تنبني بنية مكررة.');
    }

    const orderedChannels = [...channels.values()]
        .filter(channel => channel?.id && channel.id !== preservedChannel?.id)
        .sort((left, right) => Number(left.type === ChannelType.GuildCategory) - Number(right.type === ChannelType.GuildCategory));

    for (const channel of orderedChannels) {
        try {
            await channel.delete('♻️ إعادة تفعيل');
        } catch (error) {
            results.errors++;
            results.cleanupFailures.push({
                name: channel.name,
                id: channel.id,
                reason: error.message || 'تعذر حذف القناة',
            });
            appLogger.error(`[ServerSetup] تعذر حذف القناة القديمة ${channel.name} (${channel.id}):`, error.message);
        }
    }
}

function assertCleanupComplete(results) {
    if (!results.cleanupFailures?.length) return;

    const failures = results.cleanupFailures.slice(0, 5)
        .map(channel => `${channel.name} (${channel.id}): ${channel.reason}`)
        .join('\n');
    const omitted = results.cleanupFailures.length > 5
        ? `\nو ${results.cleanupFailures.length - 5} قناة أخرى.`
        : '';
    throw new Error(
        `ما اكتملت إعادة التفعيل: تعذر حذف ${results.cleanupFailures.length} قناة قديمة. ` +
        `تأكد أن البوت عنده Manage Channels وأنه يقدر يدير القنوات المتبقية.\n${failures}${omitted}\n` +
        'ما أنشأت هيكل جديد حتى ما تتكرر القنوات؛ عالج الصلاحيات ثم أعد المحاولة.'
    );
}

// مساعد: تأخير
function _sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

// تصدير الوحدة
module.exports = {
    name: 'server-setup',
    buildServerStructure,
    aliases: [
        'تفعيل-سيرفر',
        'اعداد-سيرفر',
        'اعادةتفعيل',
        'اعادة-تفعيل',
        'setup-server',
        'reset-server',
        'بناء-سيرفر',
        'بناءسيرفر',
    ],
    description: 'يفحص هيكل السيرفر ويضيف الناقص؛ إعادة التفعيل تعيد البناء',
    permissions: [PermissionFlagsBits.Administrator],
    category: 'إدارة',

    async execute(message, args, options = {}) {
        // فحص الصلاحيات
        if (!message.member?.permissions.has(PermissionFlagsBits.Administrator) &&
            message.author.id !== config.ownerId) {
            return message.reply('❌ هالأمر يحتاج صلاحية **Administrator**.');
        }

        // إصلاح isReset: نكتشف من اسم الأمر المُستخدَم أو من محتوى الرسالة
        const isReset = options.isReset === true ||
            resolveSetupAction(message.content, config.prefix) === 'reset-server';

        // رسالة التأكيد بأزرار
        const confirmEmbed = new EmbedBuilder()
            .setColor(C.orange)
            .setTitle(isReset ? '⚠️ تأكيد إعادة تجهيز السيرفر' : '🚀 تأكيد تجهيز السيرفر')
            .setDescription([
                isReset
                    ? '> **⚠️ راح تنحذف كل القنوات الحالية وينبني السيرفر من جديد!**'
                    : '> **راح أفحص الهيكل الحالي، أضيف الناقص، وأحدث الموجود بدون حذف القنوات.**',
                '',
                '**📋 شنو راح يصير:**',
                isReset ? '• 🗑️ تنحذف كل القنوات الحالية' : '• ✅ الموجود يبقى؛ تنضاف القنوات الناقصة فقط',
                isReset ? '• 📁 تنعمل الأقسام والقنوات من جديد' : '• 🔄 تتحدث أسماء القنوات وأوصافها وصلاحياتها',
                '• 🎮 تنجهز قنوات الألعاب والصوت التلقائي',
                '• 💰 ينضاف نظام البنك والاقتصاد',
                '• 📜 تننشر القوانين تلقائياً بقناتها',
                '• 🏠 يننشر دليل الغرف ويا أزرار الإنشاء السريع',
                '• 🎨 ينضاف نظام الألوان التفاعلي',
                '• 🤖 يننشر دليل البوت',
                '• 🔒 تنعمل قنوات خاصة للإدارة',
                '',
                '> **اضغط ✅ حتى تأكد أو ❌ حتى تلغي (30 ثانية)**',
            ].join('\n'))
            .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('setup_confirm')
                .setLabel(isReset ? '✅ إي، جهّز من جديد' : '✅ إي، جهّز')
                .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
                .setCustomId('setup_cancel')
                .setLabel('❌ إلغاء')
                .setStyle(ButtonStyle.Danger),
        );

        const confirmMsg = await message.reply({ embeds: [confirmEmbed], components: [row] });

        const filter = i => i.user.id === message.author.id;
        try {
            const response = await confirmMsg.awaitMessageComponent({ filter, time: 30_000 });

            // دالة استجابة آمنة تتأكد من حالة الـ interaction
            const safeAck = async (payload) => {
                if (response.deferred || response.replied) {
                    return await response.editReply(payload).catch(() => {});
                } else {
                    return await response.update(payload).catch(() => {});
                }
            };

            if (response.customId === 'setup_cancel') {
                await safeAck({
                    embeds: [new EmbedBuilder().setColor(C.red).setTitle('❌ انلغت العملية').setDescription('> ما صار أي تغيير.')],
                    components: []
                });
                return;
            }

            // بدء البناء
            await safeAck({
                embeds: [buildProgressEmbed('🚀 دا أبدي...', 0, isReset)],
                components: []
            });

            const { results, channelRefs, sourceChannelDeleted } = await buildServer(message.guild, confirmMsg, isReset);

            // رسالة النجاح
            const resultMessage = {
                embeds: [buildSuccessEmbed(message.guild, results, isReset)],
                components: [],
            };
            if (sourceChannelDeleted && channelRefs.completionChannel) {
                await channelRefs.completionChannel.send(resultMessage);
            } else {
                await confirmMsg.edit(resultMessage);
            }

        } catch (err) {
            if (err.message?.includes('time')) {
                await confirmMsg.edit({
                    embeds: [new EmbedBuilder().setColor(C.red).setTitle('⏰ خلص الوقت').setDescription('> ما وصلني تأكيد خلال 30 ثانية.')],
                    components: []
                }).catch(() => {});
            } else {
                appLogger.error('[ServerSetup] خطأ:', err.message);
                await confirmMsg.edit({
                    embeds: [new EmbedBuilder().setColor(C.red).setTitle('❌ صار خطأ').setDescription(`> ${err.message}`)],
                    components: []
                }).catch(() => {});
            }
        }
    },

    // تصدير للاستخدام الخارجي
    buildServer,
    deleteExistingChannels,
    assertCleanupComplete,
    postRules,
    postColorsGuide,
    postRoomsGuide,
    postBotGuide,
};
