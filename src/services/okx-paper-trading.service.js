'use strict';

const axios = require('axios');
const db = require('../../utils/database');

const OKX_TICKER_URL = 'https://www.okx.com/api/v5/market/ticker';
const STARTING_CASH_USDT = 10_000;
const PAPER_FEE_RATE = 0.001;
const MAX_OPEN_POSITIONS = 10;
const MAX_TRADE_HISTORY = 50;
const TICKER_CACHE_TTL_MS = 3_000;
const tickerCache = new Map();

function normalizeInstrumentId(value) {
    if (typeof value !== 'string') throw new Error('اكتب زوج تداول فوري بصيغة BTC-USDT.');
    const instrumentId = value.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,20}-USDT$/.test(instrumentId)) {
        throw new Error('حالياً المحاكاة تدعم أزواج السوق الفوري المنتهية بـ `-USDT` فقط.');
    }
    return instrumentId;
}

function parseQuantity(value) {
    if (typeof value !== 'string' || !/^\d+(?:\.\d{1,8})?$/.test(value)) return null;
    const quantity = Number(value);
    return Number.isFinite(quantity) && quantity > 0 ? quantity : null;
}

function round(value, digits = 8) {
    return Number(value.toFixed(digits));
}

async function getSpotTicker(value) {
    const instrumentId = normalizeInstrumentId(value);
    const cached = tickerCache.get(instrumentId);
    if (cached && Date.now() - cached.cachedAt < TICKER_CACHE_TTL_MS) {
        return { ...cached };
    }

    const response = await axios.get(OKX_TICKER_URL, {
        params: { instId: instrumentId },
        timeout: 5000,
    });
    const ticker = response.data?.data?.[0];
    const lastPrice = Number(ticker?.last);
    if (response.data?.code !== '0' || ticker?.instId !== instrumentId
        || !Number.isFinite(lastPrice) || lastPrice <= 0) {
        throw new Error('OKX ما رجّع سعراً صالحاً لهذا الزوج.');
    }

    const result = {
        instrumentId,
        lastPrice,
        timestamp: Number(ticker.ts) || Date.now(),
        cachedAt: Date.now(),
    };
    tickerCache.set(instrumentId, result);
    if (tickerCache.size > 200) tickerCache.delete(tickerCache.keys().next().value);
    return { ...result };
}

function getPaperAccount(userId) {
    const account = db.getUserData(userId).paperTrading;
    if (!account) {
        return { cashUsdt: STARTING_CASH_USDT, positions: {}, realizedPnl: 0, trades: [] };
    }
    if (typeof account !== 'object'
        || !Number.isFinite(account.cashUsdt) || account.cashUsdt < 0
        || !Number.isFinite(account.realizedPnl)
        || !account.positions || typeof account.positions !== 'object' || Array.isArray(account.positions)
        || !Array.isArray(account.trades)) {
        throw new Error('بيانات محفظة المحاكاة غير صالحة؛ تواصل ويا مالك البوت.');
    }
    return {
        cashUsdt: account.cashUsdt,
        positions: { ...account.positions },
        realizedPnl: account.realizedPnl,
        trades: account.trades.slice(0, MAX_TRADE_HISTORY),
    };
}

async function executePaperTrade(userId, side, value, quantity) {
    if (!['buy', 'sell'].includes(side)) throw new Error('نوع الصفقة مو صالح.');
    if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error('الكمية لازم تكون رقم موجب وبحد أقصى 8 منازل عشرية.');
    }

    const ticker = await getSpotTicker(value);
    const account = getPaperAccount(userId);
    const existing = account.positions[ticker.instrumentId];
    if (existing && (!Number.isFinite(existing.quantity) || existing.quantity <= 0
        || !Number.isFinite(existing.averageEntryPrice) || existing.averageEntryPrice < 0)) {
        throw new Error('بيانات المركز غير صالحة؛ تواصل ويا مالك البوت.');
    }
    const notional = round(ticker.lastPrice * quantity);
    const fee = round(notional * PAPER_FEE_RATE);
    if (!Number.isFinite(notional) || notional <= 0 || !Number.isFinite(fee)) {
        throw new Error('قيمة الصفقة خارج النطاق المسموح.');
    }

    let realizedPnl = 0;
    if (side === 'buy') {
        const totalCost = round(notional + fee);
        if (account.cashUsdt < totalCost) {
            throw new Error(`رصيد المحاكاة ما يكفي؛ تحتاج ${totalCost.toFixed(2)} USDT مع الرسم.`);
        }
        if (!existing && Object.keys(account.positions).length >= MAX_OPEN_POSITIONS) {
            throw new Error(`محفظة المحاكاة وصلت حد ${MAX_OPEN_POSITIONS} أزواج مفتوحة.`);
        }

        const previousQuantity = existing?.quantity || 0;
        const totalQuantity = round(previousQuantity + quantity);
        const previousCost = previousQuantity * (existing?.averageEntryPrice || 0);
        const averageEntryPrice = round((previousCost + totalCost) / totalQuantity);
        account.cashUsdt = round(account.cashUsdt - totalCost);
        account.positions[ticker.instrumentId] = { quantity: totalQuantity, averageEntryPrice };
    } else {
        if (!existing || !Number.isFinite(existing.quantity) || existing.quantity < quantity) {
            throw new Error('ما عندك كمية كافية بهذا الزوج بمحفظة المحاكاة.');
        }
        const proceeds = round(notional - fee);
        if (!Number.isFinite(existing.averageEntryPrice) || existing.averageEntryPrice < 0) {
            throw new Error('بيانات المركز غير صالحة؛ تواصل ويا مالك البوت.');
        }
        realizedPnl = round(proceeds - (existing.averageEntryPrice * quantity));
        account.cashUsdt = round(account.cashUsdt + proceeds);
        account.realizedPnl = round(account.realizedPnl + realizedPnl);

        const remainingQuantity = round(existing.quantity - quantity);
        if (remainingQuantity === 0) {
            delete account.positions[ticker.instrumentId];
        } else {
            account.positions[ticker.instrumentId] = { ...existing, quantity: remainingQuantity };
        }
    }

    const trade = {
        side,
        instrumentId: ticker.instrumentId,
        quantity,
        price: ticker.lastPrice,
        notional,
        fee,
        realizedPnl,
        timestamp: Date.now(),
    };
    account.trades.unshift(trade);
    account.trades = account.trades.slice(0, MAX_TRADE_HISTORY);
    db.updateUserData(userId, { paperTrading: account });

    return { ...trade, cashUsdt: account.cashUsdt };
}

module.exports = {
    STARTING_CASH_USDT,
    PAPER_FEE_RATE,
    normalizeInstrumentId,
    parseQuantity,
    getSpotTicker,
    getPaperAccount,
    executePaperTrade,
};
