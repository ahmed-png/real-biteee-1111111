const appLogger = require('../utils/app-logger');
const { Events, ActivityType } = require('discord.js');
const autoTasks = require('../utils/auto-tasks');
const ghostPing = require('../utils/ghost-ping');
const logger = require('../utils/logger');
const autoRole = require('../utils/auto-role');

// الأنظمة الاختيارية
let analytics = null;
let botEvents = null;
try { analytics = require('../utils/analytics'); } catch {}
try { ({ botEvents } = require('../utils/event-system')); } catch {}

module.exports = {
    name: Events.ClientReady,
    once: true,

    async execute(client) {
        // تسجيل معرف البوت في Logger و Security Monitor (لمنع تسجيل أفعاله كمخالفات)
        try { 
            logger.setBotId(client.user.id); 
            const securityMonitor = require('../utils/security-monitor');
            securityMonitor.setBotId(client.user.id);
        } catch (e) {
            appLogger.error('[Ready] Failed to set bot ID:', e);
        }

        const guildCount   = client.guilds.cache.size;
        const userCount    = client.users.cache.size;
        const commandCount = client.commands?.size ?? '?';

        // رسالة الترحيب في الـ console
        const LINE = '═'.repeat(48);
        appLogger.info(`\n╔${LINE}╗`);
        appLogger.info(`║    ${client.user.tag.padEnd(42)}║`);
        appLogger.info(`╠${LINE}╣`);
        appLogger.info(`║    السيرفرات : ${String(guildCount).padEnd(29)}║`);
        appLogger.info(`║    المستخدمون: ${String(userCount).padEnd(29)}║`);
        appLogger.info(`║    الأوامر   : ${String(commandCount).padEnd(29)}║`);
        appLogger.info(`║    الحالة    : Online & Ready!               ║`);
        appLogger.info(`╚${LINE}╝\n`);

        // تحميل الحالة المحفوظة (من MongoDB عبر bot-settings)
        try {
            const botSettings = require('../utils/bot-settings');
            const savedStatus = botSettings.get('botStatus'); // { type, text, status }

            const typeMap = {
                PLAYING:   ActivityType.Playing,
                WATCHING:  ActivityType.Watching,
                LISTENING: ActivityType.Listening,
                COMPETING: ActivityType.Competing,
            };

            if (savedStatus && typeof savedStatus === 'object' && savedStatus.text) {
                const actType = typeMap[savedStatus.type] ?? ActivityType.Watching;
                client.user.setPresence({
                    activities: [{ name: savedStatus.text, type: actType }],
                    status: savedStatus.status || 'online',
                });
                appLogger.info(`[Status] ${savedStatus.type}: ${savedStatus.text}`);
            } else {
                client.user.setPresence({
                    activities: [{ name: '!help • اكتب help', type: ActivityType.Watching }],
                    status: 'online',
                });
            }
        } catch (e) {
            appLogger.error('[Ready] خطأ في تحميل الحالة:', e.message);
            client.user.setPresence({
                activities: [{ name: 'help • للمساعدة', type: ActivityType.Watching }],
                status: 'online',
            });
        }

        // المهام التلقائية
        try {
            autoTasks.initializeAutoTasks(client);
            appLogger.info('[AutoTasks] المهام التلقائية مفعّلة');
        } catch (err) {
            appLogger.error('[AutoTasks] خطأ:', err.message);
        }

        try {
            const autoVoiceRooms = require('../utils/auto-voice-rooms');
            const removedRooms = await autoVoiceRooms.cleanupEmptyAutoRooms(client);
            const lobbies = await Promise.all(
                client.guilds.cache.map(guild => autoVoiceRooms.ensureAutoVoiceLobby(guild))
            );
            appLogger.info(`[AutoVoice] تم التحقق من ردهات الإنشاء في ${lobbies.filter(Boolean).length} سيرفر`);
            if (removedRooms > 0) appLogger.info(`[AutoVoice] تم تنظيف ${removedRooms} ردهة مؤقتة فارغة`);
        } catch (err) {
            appLogger.error('[AutoVoice] تعذر تجهيز ردهات الإنشاء:', err.message);
        }

        try {
            const roomCreator = require('../commands/moderation/room-creator');
            const renamedRooms = await roomCreator.normalizeExistingRoomNames(client);
            if (renamedRooms > 0) appLogger.info(`[RoomCreator] تم توحيد أسماء ${renamedRooms} قناة غرفة`);
        } catch (err) {
            appLogger.error('[RoomCreator] تعذر توحيد أسماء الغرف القديمة:', err.message);
        }

        try {
            const resumedBackfills = autoRole.resumeInterruptedBackfills(client);
            if (resumedBackfills > 0) {
                appLogger.info(`[AutoRole] استئناف فحص الأعضاء في ${resumedBackfills} سيرفر`);
            }
        } catch (err) {
            appLogger.error('[AutoRole] تعذر استئناف فحص الأعضاء:', err);
        }

        // المنشن الوهمي
        try {
            ghostPing.initialize(client);
            appLogger.info('[GhostPing] مفعّل');
        } catch (e) {
            appLogger.warn('[GhostPing] خطأ:', e.message);
        }

        // تحديث قنوات الشركات (بعد 3 ثوانٍ)
        setTimeout(async () => {
            try {
                const companyModule = require('../commands/economy/company');
                for (const guild of client.guilds.cache.values()) {
                    await companyModule.refreshCompaniesChannel(guild).catch(() => {});
                }
                appLogger.info('[Companies] قنوات الشركات محدَّثة');
            } catch (err) {
                appLogger.warn('[Companies] خطأ:', err.message);
            }
        }, 3_000);

        // استعادة Color Channels (بعد 7 ثوانٍ — بدون إعادة إرسال إذا موجودة)
        setTimeout(async () => {
            try {
                const colorSystem = require('../utils/color-system');
                let restored = 0;
                for (const guild of client.guilds.cache.values()) {
                    await colorSystem.checkAndRestoreColorChannel(guild).catch(() => {});
                    restored++;
                }
                appLogger.info(`[ColorSystem] فحص ${restored} سيرفر — استعادة إذا لزم`);
            } catch (err) {
                appLogger.warn('[ColorSystem] خطأ في الاستعادة:', err.message);
            }
        }, 7_000);

        // إشعار المالك عبر DM (بعد 5 ثوانٍ)
        setTimeout(async () => {
            try {
                const ownerDashboard = require('../commands/main/owner-dashboard');
                await ownerDashboard.notifyOwnerOnStartup(client);
                appLogger.info('[Owner] تم إرسال إشعار البدء');
            } catch (e) {
                appLogger.warn('[Owner] لم يتم إرسال إشعار البدء:', e.message);
            }
        }, 5_000);

        // تحديث المتصدرين تلقائياً (بعد 10 ثوانٍ)
        setTimeout(async () => {
            try {
                const leaderboard = require('../commands/main/leaderboard');
                leaderboard.startAutoUpdate(client, 30); // كل 30 دقيقة
                appLogger.info('[Leaderboard] التحديث التلقائي كل 30 دقيقة');
            } catch (e) {
                appLogger.warn('[Leaderboard] خطأ:', e.message);
            }
        }, 10_000);

        // تهيئة الأنظمة المتقدمة (بعد 15 ثانية)
        setTimeout(() => {
            try {
                analytics?.trackEvent?.('bot_start', {
                    guilds:   client.guilds.cache.size,
                    users:    client.users.cache.size,
                    commands: client.commands?.size ?? 0,
                    tag:      client.user.tag,
                });

                botEvents?.fire?.('bot:ready', { client });

                appLogger.info('[Systems] الأنظمة المتقدمة:');
                appLogger.info('Analytics Engine  ');
                appLogger.info('Advanced Security ');
                appLogger.info('Event System      ');
            } catch (e) {
                appLogger.warn('[Systems] خطأ:', e.message);
            }
        }, 15_000);
    },
};
