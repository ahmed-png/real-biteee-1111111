'use strict';
const appLogger = require('../../utils/app-logger');

const config = require('../../config');
const { isOwner } = require('../../utils/permissions');
const dailyChallenges = require('../../utils/daily-challenges');
const { resolveSetupAction } = require('../../utils/command-routing');
const { createPresentedMessage } = require('../../utils/command-presentation');

let analytics = null;
try { analytics = require('../../utils/analytics'); } catch { }

const MUSIC_CMDS_MULTI = ['تكرار قائمة', 'ايش يشتغل'];
const MUSIC_CMDS = [
    'ش', 'شغّل', 'play',
    'وقف', 'stop', 'اطلع',
    'بوز', 'توقف', 'pause',
    'كمّل', 'كمل', 'resume',
    'تخطي', 'سكيب', 'skip', 'ياي',
    'طابور', 'قائمة', 'queue',
    'صوت', 'vol',
    'تكرار', 'loop',
    'الحين', 'np',
];

const ROOM_COMMANDS = [
    'غرفة جديدة', 'غرف', 'غرفتي', 'حذف غرفة', 'تجديد غرفة',
    'new-room', 'rooms', 'my-room', 'delete-room', 'renew-room',
];

const NUKE_CLAN_TRIGGERS = ['حذف كلانات', 'حذف كلان', 'إلغاء كلانات', 'إلغاء كلان', 'nuke-clans', 'nuke_clans', 'reset-clans'];
const CLAN_TRIGGERS = ['تفعيل كلان', 'تفعيل-كلان', 'setup clans', 'setup-clans', 'كلان', 'كلانات', 'قبائل', 'clan', 'clans'];
const POLL_PREFIXES = ['بول ', 'poll ', 'استطلاع ', 'تصويت '];
const REP_TRIGGERS = ['+rep', 'rep ', 'سمعة ', 'سمعة', 'صدارة سمعة'];

function _lookupCommand(name, client) {
    return client.commands.get(name) ||
        client.commands.get(client.aliases.get(name)) ||
        null;
}

function _resolveCommand(tokens, client) {
    for (let wordCount = Math.min(tokens.length, 4); wordCount >= 1; wordCount--) {
        const key = tokens.slice(0, wordCount).join(' ').toLowerCase();
        const cmd = _lookupCommand(key, client);
        if (cmd) return { command: cmd, wordCount };
    }
    return { command: null, wordCount: 0 };
}

async function _canExecuteCommand(message, command) {
    const botSettings = require('../../utils/bot-settings');
    const owner = isOwner(message.author.id);

    if (botSettings.isCommandDisabled(command.name) && !owner) {
        await message.reply('هالأمر موقف حالياً من الإدارة.').catch(() => {});
        return false;
    }

    if (command.ownerOnly && !owner) {
        await message.reply('هالأمر خاص بمالك البوت.').catch(() => {});
        return false;
    }

    if (command.permissions) {
        if (!message.member || (!owner && !(Array.isArray(command.permissions)
            ? command.permissions.every(permission => message.member.permissions.has(permission))
            : message.member.permissions.has(command.permissions)))) {
            await message.reply('ما عندك صلاحية تستخدم هالأمر.').catch(() => {});
            return false;
        }
    }

    return true;
}

async function _runCommand(message, command, execute) {
    const presentedMessage = createPresentedMessage(message, command.name);
    if (!await _canExecuteCommand(presentedMessage, command)) return false;
    await execute(presentedMessage);
    return true;
}

module.exports = async function commandsMiddleware(message) {
    const content = message.content.trim();
    const lowMsg = content.toLowerCase().trim();
    const prefix = config.prefix;

    // حذف الكلانات
    if (NUKE_CLAN_TRIGGERS.some(t => lowMsg === t || lowMsg.startsWith(t + ' '))) {
        try {
            const nukeClanCmd = require('../../commands/social/nuke-clans');
            await _runCommand(message, nukeClanCmd, presented => nukeClanCmd.execute(presented));
        } catch (e) { appLogger.error('[NukeClans]', e.message); }
        return false;
    }

    // أوامر الكلانات
    if (CLAN_TRIGGERS.some(t => lowMsg === t || lowMsg.startsWith(t + ' '))) {
        try {
            const clansCmd = require('../../commands/social/clans');
            const clanArgs = content.trim().split(/ +/).slice(1);
            await _runCommand(message, clansCmd, presented => clansCmd.execute(
                presented,
                lowMsg.startsWith('تفعيل كلان') || lowMsg.startsWith('تفعيل-كلان') ? ['setup'] : clanArgs
            ));
        } catch (e) { appLogger.error('[Clans]', e.message); }
        return false;
    }

    // أوامر الإعداد لها مطابقة متعددة الكلمات وتسبق حلّ أسماء الأوامر ذات الكلمة الواحدة.
    const setupAction = resolveSetupAction(content, prefix);
    if (setupAction === 'reset-server') {
        try {
            const serverSetup = require('../../commands/moderation/server-setup');
            await _runCommand(message, serverSetup, presented => serverSetup.execute(presented, [], { isReset: true }));
        } catch (e) { appLogger.error('[ResetServer]', e.message); }
        return false;
    }

    if (setupAction === 'server') {
        try {
            const serverSetup = require('../../commands/moderation/server-setup');
            await _runCommand(message, serverSetup, presented => serverSetup.execute(presented, []));
        } catch (e) { appLogger.error('[ServerSetup]', e.message); }
        return false;
    }

    if (setupAction === 'roles') {
        try {
            const setupCmd = require('../../commands/moderation/setup');
            await _runCommand(message, setupCmd, presented => setupCmd.execute(presented, []));
        } catch (e) { appLogger.error('[Setup]', e.message); }
        return false;
    }

    // غرف
    if (ROOM_COMMANDS.some(cmd => lowMsg === cmd || lowMsg.startsWith(cmd + ' '))) {
        try {
            const roomCreator = require('../../commands/moderation/room-creator');
            const roomArgs = content.split(/ +/).slice(lowMsg.startsWith('غرفة جديدة') ? 2 : 1);
            await _runCommand(message, roomCreator, presented => roomCreator.execute(presented, roomArgs));
        } catch (e) { appLogger.error('[RoomCreator]', e.message); }
        return false;
    }

    // استطلاع
    if (POLL_PREFIXES.some(p => lowMsg.startsWith(p))) {
        try {
            const pollCmd = require('../../commands/social/poll');
            const pollArgs = content.split(/ +/).slice(1);
            await _runCommand(message, pollCmd, presented => pollCmd.execute(presented, pollArgs));
        } catch (e) { appLogger.error('[Poll]', e.message); }
        return false;
    }

    // سمعة
    if (REP_TRIGGERS.some(t => lowMsg === t || lowMsg.startsWith(t + ' ') || lowMsg.startsWith(t))) {
        if (lowMsg === 'سمعة' || (lowMsg.startsWith('سمعة') && !message.mentions.users.size)) {
            // pass
        } else if (message.mentions.users.size > 0) {
            try {
                const repCmd = require('../../commands/social/reputation');
                const repArgs = content.split(/ +/).slice(1);
                await _runCommand(message, repCmd, presented => repCmd.execute(presented, repArgs));
            } catch (e) { appLogger.error('[Reputation]', e.message); }
            return false;
        }
    }

    // تحديات
    if (lowMsg === 'تحديات' || lowMsg === 'تحدياتي' || lowMsg === 'challenges') {
        try {
            const challengesCmd = require('../../commands/main/challenges');
            await _runCommand(message, challengesCmd, presented => challengesCmd.execute(presented, []));
        } catch (e) { appLogger.error('[Challenges]', e.message); }
        return false;
    }

    // قول
    if (lowMsg.startsWith('قول ') || lowMsg.startsWith('قل ')) {
        const sayCmd = message.client.commands.get('say');
        if (sayCmd) {
            const sayArgs = content.trim().split(/ +/).slice(1);
            await _runCommand(message, sayCmd, presented => sayCmd.execute(presented, sayArgs));
            return false;
        }
    }

    let isCommand = false;
    let commandName = '';
    let args = [];

    if (content.startsWith(prefix)) {
        args = content.slice(prefix.length).trim().split(/ +/);
        commandName = args.shift().toLowerCase();
        isCommand = true;
    } else {
        const tokens = content.split(/ +/);
        
        let musicCmd = null;
        try { musicCmd = require('../../commands/fun/music'); } catch {}

        if (musicCmd) {
            let musicHandled = false;
            let musicArgs = [];
            const cmdToken = tokens[0].toLowerCase();
            for (const mc of MUSIC_CMDS_MULTI) {
                if (lowMsg.startsWith(mc)) {
                    musicArgs = content.slice(mc.length).trim().split(/ +/);
                    musicHandled = true;
                    break;
                }
            }
            if (!musicHandled && MUSIC_CMDS.includes(cmdToken)) {
                musicArgs = tokens.slice(1);
                musicHandled = true;
            }
            if (musicHandled) {
                await _runCommand(message, musicCmd, presented => musicCmd.execute(presented, musicArgs));
                return false;
            }
        }

        const { command: found, wordCount } = _resolveCommand(tokens, message.client);
        if (found) {
            commandName = tokens.slice(0, wordCount).join(' ').toLowerCase();
            args = tokens.slice(wordCount);
            isCommand = true;
        }
    }

    if (isCommand) {
        const command = _lookupCommand(commandName, message.client);
        if (command) {
            await _runCommand(message, command, async presented => {
                try {
                    const startTime = Date.now();
                    await command.execute(presented, args);

                    try {
                        analytics?.trackCommand(commandName, message.author.id, message.guild?.id);
                        const responseMs = Date.now() - startTime;
                        analytics?.trackResponseTime(responseMs);
                    } catch {}

                    await dailyChallenges.updateProgress(message.author.id, 'messages', 1, message).catch(() => { });
                } catch (error) {
                    appLogger.error(`[Command:${commandName}]`, error);
                    analytics?.trackError(error, commandName);
                    await presented.reply('صار خلل غير متوقع وإني أنفّذ الأمر. جرّبه مرة ثانية، وإذا تكرر خبر الإدارة.').catch(() => { });
                }
            });
            return false; // Handled as command, don't pass to AI/XP etc if not needed? Wait, XP shouldn't be blocked.
            // Actually, in the old file, `if (isCommand) { ... return; }`. So yes, command stops the chain.
        }
    }

    return true; // Continue if not a command
};
