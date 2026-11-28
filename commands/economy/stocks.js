const { EmbedBuilder } = require('discord.js');
const db = require('../../utils/database');
const config = require('../../config');
const { PremiumEmbedBuilder } = require('../../utils/embed-builder');
const { parsePositiveInteger } = require('../../utils/validator');

const stocks = {
    'AAPL': { name: 'Apple Inc.', price: 150, volatility: 0.05, trend: 0.001 },
    'GOOGL': { name: 'Alphabet Inc.', price: 2800, volatility: 0.04, trend: 0.002 },
    'MSFT': { name: 'Microsoft', price: 300, volatility: 0.03, trend: 0.0015 },
    'TSLA': { name: 'Tesla', price: 700, volatility: 0.1, trend: 0.005 },
    'AMZN': { name: 'Amazon', price: 3300, volatility: 0.04, trend: 0.001 }
};

// Update prices every 10 minutes
const priceUpdateInterval = setInterval(() => {
    for (const [symbol, stock] of Object.entries(stocks)) {
        const change = (Math.random() - 0.5) * 2 * stock.volatility + stock.trend;
        stock.price = Math.max(10, stock.price * (1 + change));
    }
}, 10 * 60 * 1000);
priceUpdateInterval.unref?.();

module.exports = {
    name: 'stocks',
    aliases: ['بورصة', 'سهم', 'اسهم', 'أسهم'],
    description: 'تداول بالأسهم وتابع أسعارها',
    usage: 'بورصة [قائمة/شراء/بيع/محفظتي]',

    async execute(message, args) {
        const action = args[0]?.toLowerCase();

        if (!action || action === 'list' || action === 'قائمة') {
            const fields = Object.entries(stocks).map(([symbol, stock]) => ({
                name: `${symbol} - ${stock.name}`,
                value: `السعر: **${Math.floor(stock.price)}** ${config.currency}\nالتغيّر: ${(stock.volatility * 100).toFixed(0)}%`,
                inline: true
            }));

            const embed = PremiumEmbedBuilder.economy(
                '📈 سوق الأسهم',
                'استثمر بالأسهم وممكن تربح!',
                fields
            );

            embed.addFields({
                name: '💡 الأوامر',
                value: '`بورصة شراء <رمز> <عدد>`\n`بورصة بيع <رمز> <عدد>`\n`بورصة محفظتي`'
            });

            return message.reply({ embeds: [embed] });
        }

        const userData = db.getUserData(message.author.id);

        if (action === 'buy' || action === 'شراء') {
            const symbol = args[1]?.toUpperCase();
            const amount = parsePositiveInteger(args[2]);

            if (!symbol || !stocks[symbol]) {
                return message.reply('❌ رمز السهم مو صحيح! اكتب: `بورصة قائمة`');
            }

            if (amount === null) {
                return message.reply('❌ عدد الأسهم لازم يكون عدد صحيح موجب.');
            }

            const stock = stocks[symbol];
            const totalCost = Math.floor(stock.price * amount);
            if (!Number.isSafeInteger(totalCost) || totalCost <= 0) {
                return message.reply('❌ قيمة العملية أكبر من الحد المسموح.');
            }

            if (userData.balance < totalCost) {
                return message.reply(`❌ ما عندك ${totalCost} ${config.currency}! رصيدك: ${userData.balance}`);
            }

            const owned = Number(userData.stocks?.[symbol] || 0);
            const quantity = owned + amount;
            if (!Number.isSafeInteger(owned) || owned < 0 || !Number.isSafeInteger(quantity)) {
                return message.reply('❌ بيانات محفظتك غير صالحة؛ تواصل ويا مالك البوت.');
            }
            if (!db.removeMoney(message.author.id, totalCost)) {
                return message.reply('❌ ما گدرت أخصم المبلغ؛ تأكد من رصيدك وجرب مرة ثانية.');
            }
            const nextStocks = { ...(userData.stocks || {}), [symbol]: quantity };
            const newBalance = db.getUserData(message.author.id).balance || 0;
            db.updateUserData(message.author.id, { stocks: nextStocks });
            db.addTransaction(message.author.id, 'stocks_buy', totalCost, `شراء ${amount} سهم من ${symbol}`);

            const embed = PremiumEmbedBuilder.success(
                'اشتريت! 📈',
                `اشتريت **${amount}** سهم من ${stock.name}`,
                [
                    { name: 'السعر', value: `${Math.floor(stock.price)} ${config.currency}`, inline: true },
                    { name: 'الإجمالي', value: `${totalCost} ${config.currency}`, inline: true },
                    { name: 'رصيدك', value: `${newBalance} ${config.currency}`, inline: true }
                ]
            );

            return message.reply({ embeds: [embed] });
        }

        if (action === 'sell' || action === 'بيع') {
            const symbol = args[1]?.toUpperCase();
            const amount = parsePositiveInteger(args[2]);

            if (!symbol || !stocks[symbol]) {
                return message.reply('❌ رمز السهم مو صحيح!');
            }

            if (amount === null) {
                return message.reply('❌ عدد الأسهم لازم يكون عدد صحيح موجب.');
            }

            const owned = Number(userData.stocks?.[symbol] || 0);
            if (!Number.isSafeInteger(owned) || owned < amount) {
                return message.reply(`❌ ما عندك ${amount} سهم من ${symbol}!`);
            }

            const stock = stocks[symbol];
            const totalValue = Math.floor(stock.price * amount);
            if (!Number.isSafeInteger(totalValue) || totalValue <= 0) {
                return message.reply('❌ قيمة العملية أكبر من الحد المسموح.');
            }
            const walletSpace = Math.max(0, config.maxWalletBalance - (Number(userData.balance) || 0));
            if (totalValue > walletSpace) {
                return message.reply('❌ محفظتك قريبة من الحد الأعلى؛ اصرف أو أودع جزء من رصيدك قبل البيع.');
            }

            const credited = db.addMoney(message.author.id, totalValue);
            if (credited !== totalValue) {
                if (credited > 0) db.removeMoney(message.author.id, credited);
                return message.reply('❌ ما گدرت أضيف المبلغ كامل لمحفظتك؛ ما تمت عملية البيع.');
            }

            const nextStocks = { ...userData.stocks, [symbol]: owned - amount };
            if (nextStocks[symbol] === 0) delete nextStocks[symbol];
            const newBalance = db.getUserData(message.author.id).balance || 0;
            db.updateUserData(message.author.id, { stocks: nextStocks });
            db.addTransaction(message.author.id, 'stocks_sell', totalValue, `بيع ${amount} سهم من ${symbol}`);

            const embed = PremiumEmbedBuilder.success(
                'بعت! 💰',
                `بعت **${amount}** سهم من ${stock.name}`,
                [
                    { name: 'السعر', value: `${Math.floor(stock.price)} ${config.currency}`, inline: true },
                    { name: 'الإجمالي', value: `${totalValue} ${config.currency}`, inline: true },
                    { name: 'رصيدك', value: `${newBalance} ${config.currency}`, inline: true }
                ]
            );

            return message.reply({ embeds: [embed] });
        }

        if (action === 'portfolio' || action === 'محفظتي') {
            if (!userData.stocks || Object.keys(userData.stocks).length === 0) {
                return message.reply('❌ ما عندك أسهم!');
            }

            const fields = [];
            let totalValue = 0;

            for (const [symbol, amount] of Object.entries(userData.stocks)) {
                const stock = stocks[symbol];
                const value = Math.floor(stock.price * amount);
                totalValue += value;

                fields.push({
                    name: `${symbol} - ${stock.name}`,
                    value: `العدد: **${amount}**\nالقيمة: **${value}** ${config.currency}`,
                    inline: true
                });
            }

            const embed = PremiumEmbedBuilder.economy(
                '💼 محفظة الأسهم',
                `القيمة الإجمالية: **${totalValue}** ${config.currency}`,
                fields
            );

            return message.reply({ embeds: [embed] });
        }
    }
};
