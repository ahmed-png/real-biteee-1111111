'use strict';

/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  🎯 MINI-GAMES HUB v2.0 — ألعاب مصغرة من المستقبل                     ║
 * ║  Snake | Memory+ | Word Chain | Number Bomb | Speed Challenge           ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const db = require('../../utils/database');
const config = require('../../config');
const achievementsCmd = require('../main/achievements-cmd');
const appLogger = require('../../utils/app-logger');
const { normalizeIraqiText } = require('../../utils/iraqi-responses');

function isCorrectSpeedAnswer(answer, expected) {
    return normalizeIraqiText(answer) === normalizeIraqiText(expected);
}

function chargeGamePenalty(userId, requestedAmount) {
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) return 0;
    const balance = Number(db.getUserData(userId)?.balance) || 0;
    const amount = Math.min(balance, requestedAmount);
    return amount > 0 && db.removeMoney(userId, amount) ? amount : 0;
}

function awardGameReward(userId, requestedAmount, type, description) {
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) return 0;
    const amount = db.addMoney(userId, requestedAmount);
    if (amount > 0) db.addTransaction(userId, type, amount, description);
    return amount;
}

// ─── لعبة تسلسل الأرقام (Number Bomb) ──────────────────────────────────────
const activeBombs = new Map(); // channelId -> { target, current, players }

async function playNumberBomb(message) {
    if (activeBombs.has(message.channel.id)) {
        return message.reply('⚠️ أكو لعبة **قنبلة الأرقام** شغّالة بهالقناة!');
    }

    const target = Math.floor(Math.random() * 50) + 20; // 20-70
    const betAmount = 200;

    const embed = new EmbedBuilder()
        .setColor('#FF6B6B')
        .setTitle('💣 قنبلة الأرقام!')
        .setDescription([
            '> ضيف رقم من **1 إلى 5** بكل دور!',
            '> **اللي يوصل للرقم المحدد يخسر ويدفع 200 عملة!**',
            '',
            '> يلا، اكتب رقم (1-5)...',
            '> المجموع هسه: **0**',
        ].join('\n'))
        .addFields({ name: '🎯 الهدف', value: `||**${target}**|| (يبقى مخفي لآخر لحظة!)`, inline: true })
        .setFooter({ text: '⏰ اللعبة تستمر 5 دقائق' });

    const gameState = { target, current: 0, isActive: true };
    activeBombs.set(message.channel.id, gameState);
    try {
        await message.reply({ embeds: [embed] });
    } catch (error) {
        activeBombs.delete(message.channel.id);
        throw error;
    }

    let current = 0;
    const players = new Map();
    let lastPlayer = null;
    let isActive = true;

    let collector;
    try {
        collector = message.channel.createMessageCollector({
            time: 5 * 60 * 1000, // 5 دقائق
            filter: (m) => !m.author.bot && /^[1-5]$/.test(m.content.trim())
        });
    } catch (error) {
        activeBombs.delete(message.channel.id);
        throw error;
    }

    collector.on('collect', async (msg) => {
        try {
            if (!isActive) return;

            const num = parseInt(msg.content.trim());
            const userId = msg.author.id;

            // لا يمكن اللاعب أن يلعب مرتين متتاليتين
            if (userId === lastPlayer) {
                const warn = await msg.reply('⚠️ ما يصير تلعب دورين ورا بعض! خلي غيرك يلعب 😄').catch(() => null);
                if (warn) setTimeout(() => warn.delete().catch(() => {}), 3000);
                return;
            }

            current += num;
            gameState.current = current;
            lastPlayer = userId;
            players.set(userId, (players.get(userId) || 0) + 1);

            if (current >= target) {
                // هذا اللاعب خسر!
                isActive = false;
                gameState.isActive = false;
                activeBombs.delete(message.channel.id);
                collector.stop();

                const fine = chargeGamePenalty(userId, betAmount);
                if (fine > 0) db.addTransaction(userId, 'number_bomb', -fine, 'خسارة لعبة قنبلة الأرقام');

                const loseEmbed = new EmbedBuilder()
                    .setColor('#FF0000')
                    .setTitle('💥 بوم! انفجرت القنبلة!')
                    .setDescription([
                        `> 💣 ${msg.author} **وصل للـ ${current} وفجّر القنبلة!**`,
                        `> 🎯 الهدف المخفي جان: **${target}**`,
                        `> 💸 خسر **${fine.toLocaleString()} ${config.currency}**`,
                    ].join('\n'))
                    .addFields({
                        name: '📊 إحصائيات اللعب',
                        value: [...players.entries()]
                            .sort((a, b) => b[1] - a[1])
                            .map(([uid, turns]) => `<@${uid}> — ${turns} دور`)
                            .join('\n') || '*لاعب واحد بس*'
                    })
                    .setTimestamp();

                await message.channel.send({ embeds: [loseEmbed] });
            } else {
                // متابعة
                const safeEmbed = new EmbedBuilder()
                    .setColor(current > target * 0.8 ? '#FF6B6B' : current > target * 0.5 ? '#FFD700' : '#00FF88')
                    .setTitle(`💣 قنبلة الأرقام — المجموع: ${current}`)
                    .setDescription([
                        `> ${msg.author} ضاف **${num}** → المجموع: **${current}**`,
                        `> ${current > target * 0.8 ? '🔴 **خطر! القنبلة قربت تنفجر!**' : current > target * 0.5 ? '🟡 **دير بالك!**' : '🟢 آمن'}`,
                        '',
                        '> اكتب رقم من 1 لـ 5...',
                    ].join('\n'));

                await msg.reply({ embeds: [safeEmbed] });
            }
        } catch (error) {
            appLogger.error('[MiniGames:NumberBomb] Failed to process a move:', error);
        }
    });

    collector.on('end', () => {
        activeBombs.delete(message.channel.id);
        if (isActive) {
            message.channel.send('⏰ **خلص وقت لعبة قنبلة الأرقام!**')
                .catch(error => appLogger.error('[MiniGames:NumberBomb] Failed to announce timeout:', error));
        }
    });
}

// ─── تحدي السرعة (Speed Challenge) ───────────────────────────────────────────
const speedChallenges = new Map();

const SPEED_CHALLENGES = {
    math: () => {
        const a = Math.floor(Math.random() * 20) + 5;
        const b = Math.floor(Math.random() * 20) + 5;
        const ops = ['+', '-', '*'];
        const op = ops[Math.floor(Math.random() * ops.length)];
        const ans = op === '+' ? a + b : op === '-' ? a - b : a * b;
        return { question: `${a} ${op} ${b} = ?`, answer: String(ans) };
    },
    capital: () => {
        const countries = [
            { q: 'عاصمة اليابان؟', a: 'طوكيو' },
            { q: 'عاصمة فرنسا؟', a: 'باريس' },
            { q: 'عاصمة البرازيل؟', a: 'برازيليا' },
            { q: 'عاصمة استراليا؟', a: 'كانبرا' },
            { q: 'عاصمة كندا؟', a: 'أوتاوا' },
            { q: 'عاصمة مصر؟', a: 'القاهرة' },
            { q: 'عاصمة تركيا؟', a: 'أنقرة' },
        ];
        const c = countries[Math.floor(Math.random() * countries.length)];
        return { question: c.q, answer: c.a };
    },
    arabic: () => {
        const words = [
            { q: 'كلمة فيها 7 حروف تبدأ بـ ب؟ (مثال: بطيخة)', a: 'بطيخة' },
            { q: 'ما هو عكس كلمة "كبير"؟', a: 'صغير' },
            { q: 'ما هو جمع كلمة "كتاب"؟', a: 'كتب' },
        ];
        const w = words[Math.floor(Math.random() * words.length)];
        return { question: w.q, answer: w.a };
    }
};

async function playSpeedChallenge(message) {
    const channelId = message.channel.id;

    if (speedChallenges.has(channelId)) {
        return message.reply('⚠️ أكو تحدي سرعة شغّال أصلاً!');
    }

    const types = Object.keys(SPEED_CHALLENGES);
    const type = types[Math.floor(Math.random() * types.length)];
    const challenge = SPEED_CHALLENGES[type]();
    const prize = Math.floor(Math.random() * 400) + 200; // 200-600

    speedChallenges.set(channelId, { answer: challenge.answer, prize });

    const embed = new EmbedBuilder()
        .setColor('#9B59B6')
        .setTitle('⚡ تحدي السرعة!')
        .setDescription([
            `> **${challenge.question}**`,
            '',
            `> 🎁 الجائزة: **${prize.toLocaleString()} ${config.currency}**`,
            '> ⏰ **عندك 20 ثانية!**',
        ].join('\n'))
        .setFooter({ text: 'أول واحد يجاوب يفوز!' });

    try {
        await message.reply({ embeds: [embed] });
    } catch (error) {
        speedChallenges.delete(channelId);
        throw error;
    }

    let collector;
    try {
        collector = message.channel.createMessageCollector({
            time: 20000,
            filter: (m) => !m.author.bot
        });
    } catch (error) {
        speedChallenges.delete(channelId);
        throw error;
    }

    let won = false;

    collector.on('collect', async (msg) => {
        try {
            if (isCorrectSpeedAnswer(msg.content, challenge.answer)) {
                won = true;
                collector.stop();

                const userId = msg.author.id;
                const paid = awardGameReward(userId, prize, 'speed_challenge', `تحدي السرعة: ${challenge.question}`);

                await achievementsCmd.checkAchievements(userId, 'win', { amount: paid }, msg);

                const winEmbed = new EmbedBuilder()
                    .setColor('#00FF88')
                    .setTitle('✅ جواب صحيح!')
                    .setDescription([
                        `> 🏆 ${msg.author} **فاز بتحدي السرعة!**`,
                        `> ✅ الجواب الصح: **${challenge.answer}**`,
                        `> 💰 وصلتك **+${paid.toLocaleString()} ${config.currency}**${paid < prize ? ` (المبلغ المتاح من الجائزة ${prize.toLocaleString()})` : ''}`,
                    ].join('\n'));

                await msg.reply({ embeds: [winEmbed] });
            }
        } catch (error) {
            appLogger.error('[MiniGames:Speed] Failed to process an answer:', error);
        }
    });

    collector.on('end', () => {
        speedChallenges.delete(channelId);
        if (!won) {
            message.channel.send([
                `⏰ **خلص الوقت!**`,
                `> الجواب الصح جان: **${challenge.answer}**`
            ].join('\n')).catch(error => appLogger.error('[MiniGames:Speed] Failed to announce timeout:', error));
        }
    });
}

// ─── لعبة تسلسل الكلمات (Word Chain) ─────────────────────────────────────────
const wordChains = new Map(); // channelId -> { lastWord, usedWords, players }

async function playWordChain(message) {
    const channelId = message.channel.id;

    if (wordChains.has(channelId)) {
        return message.reply('⚠️ أكو لعبة **تسلسل الكلمات** شغّالة! العب بيها أو انتظرها تخلص.');
    }

    const startWord = ['شمس', 'قمر', 'نجم', 'بحر', 'جبل'][Math.floor(Math.random() * 5)];
    wordChains.set(channelId, {
        lastWord: startWord,
        usedWords: new Set([startWord]),
        players: new Map(),
        lastPlayer: null,
        prize: 0
    });

    const embed = new EmbedBuilder()
        .setColor('#3498DB')
        .setTitle('🔗 تسلسل الكلمات')
        .setDescription([
            '> القاعدة: كل كلمة تبدي بآخر حرف من الكلمة اللي قبلها!',
            '',
            `> 🎯 أول كلمة: **"${startWord}"**`,
            `> آخر حرف: **"${startWord[startWord.length - 1]}"**`,
            '',
            '> اكتب كلمة تبدي بهالحرف. كل كلمة صحيحة = **+50 عملة!**',
            '> اللي يكتب كلمة مكررة أو غلط عليه غرامة توصل لـ **100 عملة حسب رصيده**.',
        ].join('\n'));

    try {
        await message.reply({ embeds: [embed] });
    } catch (error) {
        wordChains.delete(channelId);
        throw error;
    }

    const chain = wordChains.get(channelId);

    let collector;
    try {
        collector = message.channel.createMessageCollector({
            time: 3 * 60 * 1000,
            filter: (m) => !m.author.bot && /^[\u0600-\u06FF]+$/.test(m.content.trim())
        });
    } catch (error) {
        wordChains.delete(channelId);
        throw error;
    }

    collector.on('collect', async (msg) => {
        try {
            const word = msg.content.trim().toLowerCase();
            const userId = msg.author.id;
            const c = wordChains.get(channelId);
            if (!c) return;

            const lastChar = c.lastWord[c.lastWord.length - 1];

            if (userId === c.lastPlayer) {
                await msg.react('⛔').catch(() => {});
                return;
            }

            if (word[0] !== lastChar) {
                // حرف خاطئ
                await msg.react('❌').catch(() => {});
                const fine = chargeGamePenalty(userId, 100);
                if (fine > 0) db.addTransaction(userId, 'word_chain', -fine, 'غرامة كلمة غير صحيحة');
                await msg.reply(`❌ الكلمة لازم تبدي بـ **"${lastChar}"**!${fine ? ` (-${fine} ${config.currency})` : ''}`);
            } else if (c.usedWords.has(word)) {
                // كلمة مكررة
                await msg.react('🔄').catch(() => {});
                const fine = chargeGamePenalty(userId, 100);
                if (fine > 0) db.addTransaction(userId, 'word_chain', -fine, 'غرامة كلمة مكررة');
                await msg.reply(`🔄 الكلمة **"${word}"** مستخدمة من قبل!${fine ? ` (-${fine} ${config.currency})` : ''}`);
            } else {
                // صحيح!
                c.lastWord = word;
                c.usedWords.add(word);
                c.lastPlayer = userId;
                const earned = awardGameReward(userId, 50, 'word_chain', 'مكافأة كلمة صحيحة');
                if (earned > 0) c.players.set(userId, (c.players.get(userId) || 0) + earned);
                else await msg.reply(`✅ كلمة صحيحة، بس محفظتك واصلة حدها وما انضافت عملات.`);
                await msg.react('✅').catch(() => {});
            }
        } catch (error) {
            appLogger.error('[MiniGames:WordChain] Failed to process a word:', error);
        }
    });

    collector.on('end', () => {
        wordChains.delete(channelId);
        const c = chain;
        const topPlayer = [...c.players.entries()].sort((a, b) => b[1] - a[1])[0];

        const endEmbed = new EmbedBuilder()
            .setColor('#95A5A6')
            .setTitle('🔗 خلصت لعبة تسلسل الكلمات!')
            .setDescription([
                topPlayer
                    ? `> 🏆 **أكثر واحد جمع:** <@${topPlayer[0]}> بـ **${topPlayer[1]} عملة**`
                    : '> محد فاز!',
                `> 📝 **الكلمات اللي انكتبت:** ${c.usedWords.size} كلمة`,
            ].join('\n'));

        message.channel.send({ embeds: [endEmbed] })
            .catch(error => appLogger.error('[MiniGames:WordChain] Failed to announce the result:', error));
    });
}

// ─── الأمر الرئيسي ────────────────────────────────────────────────────────────
module.exports = {
    name: 'minigames',
    aliases: ['ألعاب-مصغرة', 'mini', 'bomb', 'قنبلة', 'سرعة', 'speed', 'chain', 'تسلسل'],
    description: 'ألعاب مصغّرة سريعة',
    usage: 'mini [bomb|speed|chain]',

    async execute(message, args) {
        const sub = (args[0] || '').toLowerCase();

        if (sub === 'bomb' || sub === 'قنبلة') {
            return await playNumberBomb(message);
        } else if (sub === 'speed' || sub === 'سرعة') {
            return await playSpeedChallenge(message);
        } else if (sub === 'chain' || sub === 'تسلسل') {
            return await playWordChain(message);
        } else {
            // عرض القائمة
            const embed = new EmbedBuilder()
                .setColor('#E74C3C')
                .setTitle('🎮 الألعاب المصغّرة')
                .setDescription('> اختار لعبة ويلا نلعب!')
                .addFields(
                    { name: '💣 قنبلة الأرقام', value: '`mini bomb` — اجمع أرقام ولا توصل للهدف!', inline: false },
                    { name: '⚡ تحدي السرعة', value: '`mini speed` — جاوب على السؤال، أول واحد يفوز!', inline: false },
                    { name: '🔗 تسلسل الكلمات', value: '`mini chain` — كل كلمة تبدي بآخر حرف!', inline: false },
                )
                .setFooter({ text: `💰 كل الألعاب بيها جوائز! البادئة: ${config.prefix}` });

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('mg_bomb').setLabel('💣 قنبلة').setStyle(ButtonStyle.Danger),
                new ButtonBuilder().setCustomId('mg_speed').setLabel('⚡ سرعة').setStyle(ButtonStyle.Primary),
                new ButtonBuilder().setCustomId('mg_chain').setLabel('🔗 كلمات').setStyle(ButtonStyle.Secondary),
            );

            const reply = await message.reply({ embeds: [embed], components: [row] });
            const collector = reply.createMessageComponentCollector({ time: 30000 });
            collector.on('collect', async (i) => {
                if (i.user.id !== message.author.id) return i.reply({ content: '❌ مو إلك!', flags: MessageFlags.Ephemeral });
                await i.deferUpdate();
                if (i.customId === 'mg_bomb') await playNumberBomb(message);
                else if (i.customId === 'mg_speed') await playSpeedChallenge(message);
                else if (i.customId === 'mg_chain') await playWordChain(message);
            });
        }
    },
    isCorrectSpeedAnswer,
    chargeGamePenalty,
    awardGameReward,
};
