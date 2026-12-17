const appLogger = require('../../utils/app-logger');
const db = require('../../utils/database');
const config = require('../../config');
const { PremiumEmbedBuilder, ICONS } = require('../../utils/embed-builder');

module.exports = {
    name: 'deposit',
    aliases: ['ايداع', 'ادخر', 'dep'],
    description: 'حوّل فلوسك من المحفظة للبنك',
    usage: 'deposit <amount | all>',

    async execute(message, args) {
        try {
            const userData = db.getUserData(message.author.id);
            let amount;
            const input = (args[0] || '').toLowerCase();
            const bal = userData.balance || 0;

            if (input === 'all' || input === 'كل' || input === 'كامل') {
                amount = bal;
            } else if (input === 'half' || input === 'نصف') {
                amount = Math.floor(bal / 2);
            } else if (input === 'quarter' || input === 'ربع') {
                amount = Math.floor(bal / 4);
            } else if (input === 'third' || input === 'ثلث') {
                amount = Math.floor(bal / 3);
            } else {
                amount = Number(args[0]);
            }

            // حماية صارمة من الثغرات
            if (isNaN(amount) || !Number.isFinite(amount) || amount <= 0 || amount % 1 !== 0) {
                return message.reply('❌ دخّل مبلغ صحيح! ما يصير كسور أو أرقام سالبة.');
            }
            if (bal < amount) return message.reply(`❌ رصيدك ما يكفي! بمحفظتك: **${bal.toLocaleString()}** ${config.currency}`);

            const bank = userData.bank || 0;
            const bankCap = Math.max(db.LIMITS.MAX_BANK, userData.bankCap || 0);
            if (amount > bankCap - bank) {
                return message.reply('❌ ما تمت عملية الإيداع كاملة؛ مساحة البنك ما تكفي.');
            }
            if (!db.transferToBank(message.author.id, amount)) {
                return message.reply('❌ ما گدرت أخصم المبلغ من المحفظة؛ ما تم الإيداع.');
            }

            const freshUserData = db.getUserData(message.author.id);
            const newBalance = freshUserData.balance || 0;
            const newBank = freshUserData.bank || 0;
            db.addTransaction(message.author.id, 'deposit', amount, 'إيداع بالبنك');

            const embed = PremiumEmbedBuilder.economy(
                '🏦 إيداع بالبنك',
                `حطّيت **${amount.toLocaleString()} ${config.currency}** بحسابك بالبنك.`,
                [
                    { name: '💰 المحفظة', value: `${newBalance.toLocaleString()} ${config.currency}`, inline: true },
                    { name: '🏦 البنك', value: `${newBank.toLocaleString()} ${config.currency}`, inline: true }
                ]
            );

            message.reply({ embeds: [embed] });
        } catch (error) {
            appLogger.error('[deposit error]:', error);
            message.reply('❌ صار خطأ بأمر الإيداع.').catch(() => { });
        }
    }
};
