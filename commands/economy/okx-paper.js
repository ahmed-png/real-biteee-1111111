'use strict';

const { EmbedBuilder } = require('discord.js');
const okxPaperTrading = require('../../src/services/okx-paper-trading.service');

const DISCLAIMER = 'محاكاة فقط — ماكو أوامر حقيقية ولا أرباح مضمونة.';

module.exports = {
    name: 'okx-paper',
    aliases: ['okx', 'تداول-تجريبي', 'تداول_تجريبي'],
    description: 'تداول تجريبي فوري بأسعار OKX العامة، بدون أموال حقيقية',
    usage: 'okx سعر BTC-USDT | شراء BTC-USDT 0.01 | بيع BTC-USDT 0.01 | محفظتي',

    async execute(message, args) {
        const action = args[0]?.toLowerCase();
        if (!action || ['help', 'مساعدة'].includes(action)) {
            return message.reply([
                '**محاكي OKX الورقي**',
                '`okx سعر BTC-USDT` — يجيب آخر سعر عام.',
                '`okx شراء BTC-USDT 0.01` — يشتري من رصيد محاكاة افتراضي.',
                '`okx بيع BTC-USDT 0.01` — يبيع من مركز المحاكاة.',
                '`okx محفظتي` — يعرض رصيد USDT والمراكز.',
                '',
                `${DISCLAIMER} العمولة المحسوبة 0.1% لكل صفقة.`,
            ].join('\n'));
        }

        if (['محفظتي', 'portfolio', 'balance'].includes(action)) {
            try {
                const account = okxPaperTrading.getPaperAccount(message.author.id);
                const positions = Object.entries(account.positions);
                const embed = new EmbedBuilder()
                    .setColor('#00A8E8')
                    .setTitle('🧪 محفظة OKX التجريبية')
                    .setDescription([
                        `**الرصيد النقدي:** ${account.cashUsdt.toFixed(2)} USDT`,
                        `**الربح/الخسارة المحققة:** ${account.realizedPnl.toFixed(2)} USDT`,
                        '',
                        positions.length
                            ? positions.map(([instrumentId, position]) =>
                                `• **${instrumentId}** — ${position.quantity} @ متوسط ${position.averageEntryPrice} USDT`
                            ).join('\n')
                            : 'ما عندك مراكز مفتوحة.',
                        '',
                        DISCLAIMER,
                    ].join('\n'))
                    .setTimestamp();
                return message.reply({ embeds: [embed] });
            } catch (error) {
                return message.reply(error.message);
            }
        }

        const instrumentId = args[1];
        if (['سعر', 'price'].includes(action)) {
            try {
                const ticker = await okxPaperTrading.getSpotTicker(instrumentId);
                return message.reply(`📊 سعر **${ticker.instrumentId}** من OKX: **${ticker.lastPrice} USDT**.\n${DISCLAIMER}`);
            } catch (error) {
                return message.reply(`❌ ${error.message}`);
            }
        }

        if (!['شراء', 'buy', 'بيع', 'sell'].includes(action)) {
            return message.reply('❌ استخدم `okx مساعدة` حتى تشوف الأوامر المتاحة.');
        }

        const quantity = okxPaperTrading.parseQuantity(args[2]);
        if (quantity === null) {
            return message.reply('❌ الكمية لازم تكون موجبة وبحد أقصى 8 منازل عشرية.');
        }

        try {
            const side = ['شراء', 'buy'].includes(action) ? 'buy' : 'sell';
            const trade = await okxPaperTrading.executePaperTrade(
                message.author.id,
                side,
                instrumentId,
                quantity
            );
            const actionLabel = side === 'buy' ? 'شراء تجريبي' : 'بيع تجريبي';
            const details = [
                `**${trade.instrumentId}** — ${trade.quantity} @ ${trade.price} USDT`,
                `القيمة: ${trade.notional.toFixed(4)} USDT | الرسم: ${trade.fee.toFixed(4)} USDT`,
                `رصيد المحاكاة: ${trade.cashUsdt.toFixed(2)} USDT`,
            ];
            if (side === 'sell') details.push(`الربح/الخسارة المحققة: ${trade.realizedPnl.toFixed(4)} USDT`);
            details.push(DISCLAIMER);

            const embed = new EmbedBuilder()
                .setColor('#00A8E8')
                .setTitle(`🧪 ${actionLabel}`)
                .setDescription(details.join('\n'))
                .setTimestamp();
            return message.reply({ embeds: [embed] });
        } catch (error) {
            return message.reply(`❌ ${error.message}`);
        }
    },
};
