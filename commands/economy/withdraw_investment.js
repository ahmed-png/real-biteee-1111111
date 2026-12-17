const { EmbedBuilder } = require('discord.js');
const db = require('../../utils/database');
const config = require('../../config');
const levels = require('../../utils/levels');

module.exports = {
    name: 'withdraw_investment',
    aliases: ['سحب_استثمار', 'wi'],
    description: 'اسحب رأس مال استثمارك',
    usage: '!سحب_استثمار',

    async execute(message, args) {
        const userData = db.getUserData(message.author.id);

        if (!userData.investment || userData.investment === 0) {
            return message.reply('❌ ما عندك استثمارات حتى تسحبها.');
        }

        const amount = userData.investment;
        const credited = db.addMoney(message.author.id, amount);
        if (credited <= 0) {
            return message.reply('❌ محفظتك واصلة للسقف؛ اصرف جزء من رصيدك قبل سحب الاستثمار.');
        }
        db.updateFields(message.author.id, { investment: amount - credited });
        db.addTransaction(message.author.id, 'withdraw_investment', credited, 'سحب الاستثمار');
        const newBalance = db.getUserData(message.author.id).balance || 0;

        const embed = new EmbedBuilder()
            .setColor('#FFD700')
            .setTitle('📉 سحب الاستثمار')
            .setDescription([
                `✅ سحبت **${credited.toLocaleString()} ${config.currency}** من رأس مال استثمارك!`,
                credited < amount ? 'باقي رأس المال بقى مستثمراً لأن محفظتك وصلت للسقف.' : '',
            ].filter(Boolean).join('\n'))
            .addFields(
                { name: '💰 المحفظة', value: `${newBalance.toLocaleString()} ${config.currency}`, inline: true }
            )
            .setFooter({ text: 'على فكرة: الاستثمار لفترة أطول ممكن يجيب ربح أكثر!' })
            .setTimestamp();

        message.reply({ embeds: [embed] });
    }
};
