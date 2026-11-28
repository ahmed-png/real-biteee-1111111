'use strict';

/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  💹 MARKET SYSTEM v3.0 — نظام الأسواق المالية الذكية من المستقبل       ║
 * ║  أسعار ديناميكية | تنبيهات السوق | محفظة استثمارية | رسوم بيانية       ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const db = require('../../utils/database');
const config = require('../../config');
const analytics = require('../../utils/analytics');
const achievementsCmd = require('../main/achievements-cmd');
const { parsePositiveInteger } = require('../../utils/validator');

// الأصول المتاحة للتداول
const ASSETS = {
    gold: {
        name: 'ذهب', emoji: '🥇',
        basePrice: 5000, volatility: 0.03,
        trend: 0.001, // ميل إيجابي طفيف
        category: 'commodities'
    },
    silver: {
        name: 'فضة', emoji: '🥈',
        basePrice: 1500, volatility: 0.04,
        trend: 0.0005,
        category: 'commodities'
    },
    oil: {
        name: 'نفط', emoji: '🛢️',
        basePrice: 8000, volatility: 0.06,
        trend: 0.002,
        category: 'commodities'
    },
    tech: {
        name: 'تقنية', emoji: '💻',
        basePrice: 12000, volatility: 0.08,
        trend: 0.003,
        category: 'stocks'
    },
    gaming: {
        name: 'ألعاب', emoji: '🎮',
        basePrice: 6000, volatility: 0.10,
        trend: 0.002,
        category: 'stocks'
    },
    crypto: {
        name: 'كريبتو', emoji: '₿',
        basePrice: 25000, volatility: 0.15,
        trend: 0.005,
        category: 'crypto'
    },
    defi: {
        name: 'ديفاي', emoji: '🔗',
        basePrice: 3000, volatility: 0.20,
        trend: 0.004,
        category: 'crypto'
    },
    realestate: {
        name: 'عقارات', emoji: '🏠',
        basePrice: 20000, volatility: 0.02,
        trend: 0.001,
        category: 'real_estate'
    }
};

// نظام الأسعار الديناميكي
let marketData = {};
let lastUpdate = 0;

function initMarketData() {
    for (const [key, asset] of Object.entries(ASSETS)) {
        if (!marketData[key]) {
            marketData[key] = {
                price: asset.basePrice,
                change24h: 0,
                history: [asset.basePrice],
                trend: asset.trend,
                lastShock: 0
            };
        }
    }
}

function updatePrices() {
    const now = Date.now();
    if (now - lastUpdate < 60000) return; // تحديث كل دقيقة كحد أدنى
    lastUpdate = now;

    initMarketData();

    for (const [key, asset] of Object.entries(ASSETS)) {
        const data = marketData[key];
        const prevPrice = data.price;

        // تذبذب عشوائي بناءً على الـ volatility
        const randomChange = (Math.random() - 0.45) * asset.volatility; // ميل طفيف للارتفاع
        const trendEffect = asset.trend;

        // صدمة سوقية عشوائية (نادرة)
        let shockEffect = 0;
        if (Math.random() < 0.02 && now - data.lastShock > 10 * 60 * 1000) { // 2% احتمال كل دقيقة
            shockEffect = (Math.random() - 0.5) * 0.3; // ±30% صدمة
            data.lastShock = now;
        }

        const totalChange = randomChange + trendEffect + shockEffect;
        data.price = Math.max(
            asset.basePrice * 0.2, // لا يقل عن 20% من السعر الأساسي
            Math.floor(prevPrice * (1 + totalChange))
        );

        data.change24h = ((data.price - prevPrice) / prevPrice) * 100;

        // حفظ السجل (آخر 50 سعر)
        data.history.push(data.price);
        if (data.history.length > 50) data.history.shift();
    }
}

function getPrice(assetKey) {
    updatePrices();
    return marketData[assetKey]?.price || ASSETS[assetKey]?.basePrice || 1000;
}

function getMarketStatus() {
    updatePrices();
    return Object.entries(marketData).map(([key, data]) => ({
        key,
        ...ASSETS[key],
        ...data
    }));
}

// رسم بياني نصي للسعر
function drawPriceChart(history) {
    const relevant = history.slice(-20);
    const max = Math.max(...relevant);
    const min = Math.min(...relevant);
    const range = max - min || 1;
    const height = 5;

    const rows = [];
    for (let row = height; row >= 1; row--) {
        const threshold = min + (range * row / height);
        const line = relevant.map(p => p >= threshold ? '█' : '░').join('');
        rows.push(line);
    }
    return rows.join('\n');
}

// أمر السوق الرئيسي
module.exports = {
    name: 'market', aliases: ['سوق', 'بورصة-جديدة', 'تداول', ],
    description: 'سوق مالي متطور وأسعاره تتغير باستمرار',
    usage: 'سوق [شراء|بيع|محفظة|أسعار] [أصل] [كمية]',

    async execute(message, args) {
        initMarketData();
        const sub = (args[0] || 'prices').toLowerCase();

        if (sub === 'أسعار' || sub === 'prices' || sub === 'سوق' || !args[0]) {
            return await showMarket(message);
        } else if (sub === 'شراء' || sub === 'buy') {
            const quantity = args[2] === undefined ? 1 : parsePositiveInteger(args[2]);
            if (quantity === null) return message.reply('❌ الكمية لازم تكون عدد صحيح موجب.');
            return await buyAsset(message, args[1], quantity);
        } else if (sub === 'بيع' || sub === 'sell') {
            const quantity = args[2] === undefined || ['all', 'كل', 'الكل'].includes(args[2].toLowerCase())
                ? 'all'
                : parsePositiveInteger(args[2]);
            if (quantity === null) return message.reply('❌ الكمية لازم تكون عدد صحيح موجب أو `all`.');
            return await sellAsset(message, args[1], quantity);
        } else if (sub === 'محفظة' || sub === 'portfolio') {
            return await showPortfolio(message);
        } else if (sub === 'رسم' || sub === 'chart') {
            return await showChart(message, args[1]);
        } else {
            return await showMarket(message);
        }
    }
};

async function showMarket(message) {
    updatePrices();
    const markets = getMarketStatus();

    const formatChange = (change) => {
        const sign = change >= 0 ? '+' : '';
        const icon = change >= 0 ? '📈' : '📉';
        return `${icon} \`${sign}${change.toFixed(2)}%\``;
    };

    const embed = new EmbedBuilder()
        .setColor('#00D2FF')
        .setTitle('📊 السوق المالي — أسعار مباشرة')
        .setDescription([
            '> الأسعار تتغير كل دقيقة!',
            '> اشتري من ينزل السعر وبيع من يرتفع 📈',
        ].join('\n'));

    const categories = {
        commodities: { name: '🌍 السلع', items: [] },
        stocks: { name: '📈 الأسهم', items: [] },
        crypto: { name: '₿ الكريبتو', items: [] },
        real_estate: { name: '🏠 العقارات', items: [] }
    };

    for (const m of markets) {
        const cat = categories[m.category];
        if (cat) {
            cat.items.push(
                `${m.emoji} **${m.name}** — \`${m.price.toLocaleString()} ${config.currency}\` ${formatChange(m.change24h)}`
            );
        }
    }

    for (const [, cat] of Object.entries(categories)) {
        if (cat.items.length > 0) {
            embed.addFields({ name: cat.name, value: cat.items.join('\n'), inline: false });
        }
    }

    embed.addFields({
        name: '💡 شلون تتداول',
        value: '`سوق شراء [أصل] [كمية]` — اشتري أصل\n`سوق بيع [أصل] [كمية]` — بيع أصل\n`سوق محفظة` — شوف محفظتك\n\n**أمثلة للأصول:** `gold` `tech` `crypto` `oil` `gaming`',
        inline: false
    });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('market_refresh')
            .setLabel('🔄 حدّث الأسعار')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId('market_portfolio')
            .setLabel('💼 محفظتي')
            .setStyle(ButtonStyle.Secondary)
    );

    const reply = await message.reply({ embeds: [embed], components: [row] });
    const collector = reply.createMessageComponentCollector({ time: 60000 });

    collector.on('collect', async (interaction) => {
        if (interaction.user.id !== message.author.id) {
            return interaction.reply({ content: '❌ هالزر مو إلك.', flags: MessageFlags.Ephemeral });
        }
        if (interaction.customId === 'market_refresh') {
            updatePrices();
            embed.setTimestamp();
            await interaction.update({ embeds: [embed] });
        } else if (interaction.customId === 'market_portfolio') {
            await showPortfolioInteraction(interaction);
        }
    });
}

async function buyAsset(message, assetKey, quantity) {
    if (!assetKey || !ASSETS[assetKey]) {
        const assetList = Object.keys(ASSETS).join(', ');
        return message.reply(`❌ اسم الأصل مو صحيح! تگدر تختار من: \`${assetList}\``);
    }
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        return message.reply('❌ الكمية لازم تكون عدد صحيح موجب.');
    }

    const userId = message.author.id;
    const userData = db.getUserData(userId);
    const price = getPrice(assetKey);
    const totalCost = price * quantity;
    if (!Number.isSafeInteger(totalCost) || totalCost <= 0) {
        return message.reply('❌ قيمة العملية أكبر من الحد المسموح.');
    }

    if ((userData.balance || 0) < totalCost) {
        return message.reply(`❌ رصيدك ما يكفي! تحتاج: **${totalCost.toLocaleString()} ${config.currency}**`);
    }

    const currentHolding = userData.portfolio?.[assetKey] || {};
    const existingQuantity = Number(currentHolding.quantity || 0);
    if (!Number.isSafeInteger(existingQuantity) || existingQuantity < 0) {
        return message.reply('❌ بيانات محفظتك غير صالحة؛ تواصل ويا مالك البوت.');
    }
    const totalQuantity = existingQuantity + quantity;
    if (!Number.isSafeInteger(totalQuantity)) {
        return message.reply('❌ وصلت للحد الأعلى المسموح من الوحدات.');
    }
    const existingAverage = Number(currentHolding.avgBuyPrice || 0);
    const existingInvested = Number(currentHolding.totalInvested ?? (existingAverage * existingQuantity));
    const newAverage = ((existingAverage * existingQuantity) + totalCost) / totalQuantity;
    const newInvested = existingInvested + totalCost;
    if (!Number.isFinite(existingAverage) || existingAverage < 0
        || !Number.isSafeInteger(existingInvested) || existingInvested < 0
        || !Number.isSafeInteger(newInvested)) {
        return message.reply('❌ بيانات محفظتك غير صالحة؛ تواصل ويا مالك البوت.');
    }
    if (!db.removeMoney(userId, totalCost)) {
        return message.reply('❌ ما گدرت أخصم المبلغ؛ تأكد من رصيدك وجرب مرة ثانية.');
    }

    const portfolio = { ...(userData.portfolio || {}) };

    portfolio[assetKey] = {
        quantity: totalQuantity,
        avgBuyPrice: Math.floor(newAverage),
        totalInvested: newInvested
    };

    db.updateFields(userId, { portfolio });
    db.addTransaction(userId, 'market_buy', totalCost, `شراء ${quantity}x ${ASSETS[assetKey].name}`);
    analytics.trackEconomy('spend', totalCost, userId);
    const newBalance = db.getUserData(userId).balance || 0;

    const embed = new EmbedBuilder()
        .setColor('#00FF88')
        .setTitle(`✅ اشتريت — ${ASSETS[assetKey].emoji} ${ASSETS[assetKey].name}`)
        .addFields(
            { name: '📦 الكمية', value: `\`${quantity}\` وحدة`, inline: true },
            { name: '💵 سعر الوحدة', value: `\`${price.toLocaleString()}\` ${config.currency}`, inline: true },
            { name: '💸 المجموع', value: `\`${totalCost.toLocaleString()}\` ${config.currency}`, inline: true },
            { name: '📊 بمحفظتك هسه', value: `\`${totalQuantity}\` وحدة @ متوسط \`${Math.floor(newAverage).toLocaleString()}\``, inline: false },
            { name: '💰 رصيدك', value: `\`${newBalance.toLocaleString()} ${config.currency}\``, inline: true }
        )
        .setTimestamp();

    await message.reply({ embeds: [embed] });
    // تحقق من الإنجازات إذا كانت الدالة متاحة
    if (achievementsCmd?.checkAchievements) {
        await achievementsCmd.checkAchievements(userId, 'balance_check', {}, message);
    }
}

async function sellAsset(message, assetKey, quantityInput) {
    if (!assetKey || !ASSETS[assetKey]) {
        return message.reply(`❌ اسم الأصل مو صحيح!`);
    }

    const userId = message.author.id;
    const userData = db.getUserData(userId);
    const portfolio = userData.portfolio || {};
    const holding = portfolio[assetKey];

    if (!holding || !Number.isSafeInteger(holding.quantity) || holding.quantity <= 0) {
        return message.reply(`❌ ما عندك ${ASSETS[assetKey].emoji} **${ASSETS[assetKey].name}** حتى تبيع!`);
    }

    if (quantityInput !== 'all' && (!Number.isSafeInteger(quantityInput) || quantityInput <= 0)) {
        return message.reply('❌ الكمية لازم تكون عدد صحيح موجب أو `all`.');
    }
    const quantity = quantityInput === 'all' ? holding.quantity : Math.min(quantityInput, holding.quantity);
    const price = getPrice(assetKey);
    const totalEarned = price * quantity;
    if (!Number.isSafeInteger(totalEarned) || totalEarned <= 0) {
        return message.reply('❌ قيمة العملية أكبر من الحد المسموح.');
    }
    const walletBalance = Math.max(0, Number(userData.balance) || 0);
    const walletSpace = Math.max(0, config.maxWalletBalance - walletBalance);
    if (totalEarned > walletSpace) {
        return message.reply(`❌ ما تگدر تبيع هالكمية؛ محفظتك تتحمل بس **${Math.floor(walletSpace / price)}** وحدة قبل ما توصل للحد الأعلى.`);
    }
    const averagePrice = Number(holding.avgBuyPrice || 0);
    if (!Number.isFinite(averagePrice) || averagePrice < 0) {
        return message.reply('❌ بيانات محفظتك غير صالحة؛ تواصل ويا مالك البوت.');
    }
    const profitLoss = totalEarned - (averagePrice * quantity);
    const credited = db.addMoney(userId, totalEarned);
    if (credited !== totalEarned) {
        if (credited > 0) db.removeMoney(userId, credited);
        return message.reply('❌ ما گدرت أضيف المبلغ كامل لمحفظتك؛ ما تمت عملية البيع.');
    }

    const nextPortfolio = { ...portfolio };
    nextPortfolio[assetKey] = { ...holding, quantity: holding.quantity - quantity };
    if (nextPortfolio[assetKey].quantity === 0) {
        delete nextPortfolio[assetKey];
    }

    db.updateFields(userId, { portfolio: nextPortfolio });
    db.addTransaction(userId, 'market_sell', totalEarned, `بيع ${quantity}x ${ASSETS[assetKey].name}`);
    analytics.trackEconomy('earn', totalEarned, userId);

    const isProfit = profitLoss >= 0;
    const embed = new EmbedBuilder()
        .setColor(isProfit ? '#00FF88' : '#FF4444')
        .setTitle(`${isProfit ? '✅' : '📉'} بعت — ${ASSETS[assetKey].emoji} ${ASSETS[assetKey].name}`)
        .addFields(
            { name: '📦 الكمية المباعة', value: `\`${quantity}\` وحدة`, inline: true },
            { name: '💵 سعر البيع', value: `\`${price.toLocaleString()}\` ${config.currency}`, inline: true },
            { name: '💰 المبلغ اللي حصلته', value: `\`${totalEarned.toLocaleString()}\` ${config.currency}`, inline: true },
            { name: isProfit ? '📈 الربح' : '📉 الخسارة', value: `\`${isProfit ? '+' : ''}${profitLoss.toLocaleString()}\` ${config.currency}`, inline: false }
        )
        .setTimestamp();

    await message.reply({ embeds: [embed] });
}

async function showPortfolio(message) {
    await showPortfolioForUser(message, message.author.id, (embed) => message.reply({ embeds: [embed] }));
}

async function showPortfolioInteraction(interaction) {
    await showPortfolioForUser(null, interaction.user.id, (embed) => interaction.update({ embeds: [embed] }));
}

async function showPortfolioForUser(message, userId, replyFn) {
    updatePrices();
    const userData = db.getUserData(userId);
    const portfolio = userData.portfolio || {};

    if (Object.keys(portfolio).length === 0) {
        const embed = new EmbedBuilder()
            .setColor('#95A5A6')
            .setTitle('💼 محفظتك بالسوق')
            .setDescription('> *محفظتك فارغة! تگدر تشتري أصول من السوق.*\n> اكتب `سوق شراء [أصل] [كمية]`');
        return replyFn(embed);
    }

    let totalValue = 0;
    let totalInvested = 0;
    const fields = [];

    for (const [key, holding] of Object.entries(portfolio)) {
        const asset = ASSETS[key];
        if (!asset) continue;
        const currentPrice = getPrice(key);
        const currentValue = currentPrice * holding.quantity;
        const invested = holding.avgBuyPrice * holding.quantity;
        const pnl = currentValue - invested;
        const pnlPct = ((pnl / invested) * 100).toFixed(1);

        totalValue += currentValue;
        totalInvested += invested;

        fields.push({
            name: `${asset.emoji} ${asset.name}`,
            value: [
                `> **الكمية:** \`${holding.quantity}\``,
                `> **معدل الشراء:** \`${holding.avgBuyPrice.toLocaleString()}\``,
                `> **السعر هسه:** \`${currentPrice.toLocaleString()}\``,
                `> **القيمة:** \`${currentValue.toLocaleString()}\``,
                `> **الربح/الخسارة:** \`${pnl >= 0 ? '+' : ''}${pnl.toLocaleString()}\` (${pnl >= 0 ? '📈' : '📉'} ${pnlPct}%)`,
            ].join('\n'),
            inline: true
        });
    }

    const totalPnL = totalValue - totalInvested;
    const embed = new EmbedBuilder()
        .setColor(totalPnL >= 0 ? '#00FF88' : '#FF4444')
        .setTitle('💼 محفظتك بالسوق')
        .setDescription([
            `> **إجمالي القيمة:** \`${totalValue.toLocaleString()} ${config.currency}\``,
            `> **إجمالي الاستثمار:** \`${totalInvested.toLocaleString()} ${config.currency}\``,
            `> **الربح/الخسارة:** \`${totalPnL >= 0 ? '+' : ''}${totalPnL.toLocaleString()} ${config.currency}\``,
        ].join('\n'))
        .addFields(...fields)
        .setTimestamp();

    return replyFn(embed);
}

async function showChart(message, assetKey) {
    if (!assetKey || !ASSETS[assetKey]) {
        return message.reply(`❌ اكتب اسم الأصل! مثال: \`سوق رسم gold\``);
    }

    updatePrices();
    const data = marketData[assetKey];
    const asset = ASSETS[assetKey];

    if (!data || data.history.length < 2) {
        return message.reply('❌ ماكو بيانات كافية لحد هسه. انتظر شوي!');
    }

    const chart = drawPriceChart(data.history);
    const firstPrice = data.history[0];
    const currentPrice = data.price;
    const totalChange = ((currentPrice - firstPrice) / firstPrice * 100).toFixed(1);

    const embed = new EmbedBuilder()
        .setColor(parseFloat(totalChange) >= 0 ? '#00FF88' : '#FF4444')
        .setTitle(`📈 رسم بياني — ${asset.emoji} ${asset.name}`)
        .setDescription([
            '```',
            chart,
            '```',
            `**السعر هسه:** \`${currentPrice.toLocaleString()} ${config.currency}\``,
            `**التغيير الكلي:** \`${parseFloat(totalChange) >= 0 ? '+' : ''}${totalChange}%\``,
        ].join('\n'))
        .setTimestamp();

    await message.reply({ embeds: [embed] });
}
