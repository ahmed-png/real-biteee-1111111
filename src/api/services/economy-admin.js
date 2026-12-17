'use strict';

const db = require('../../database/db');

function adjustUserBalance({ userId, amount, action } = {}) {
    if (typeof userId !== 'string' || !/^\d{17,20}$/.test(userId)
        || amount === undefined || !['add', 'remove', 'set'].includes(action)) {
        return { status: 400, error: 'Missing or invalid data' };
    }
    if (typeof amount !== 'number' && (typeof amount !== 'string' || !/^\d+$/.test(amount))) {
        return { status: 400, error: 'Invalid amount' };
    }

    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value < 0
        || (action !== 'set' && value === 0)
        || value > db.LIMITS.MAX_WALLET) {
        return { status: 400, error: 'Invalid amount' };
    }

    const user = db.getUserData(userId);
    const balance = user.balance ?? 0;
    if (!Number.isSafeInteger(balance) || balance < 0) {
        return { status: 409, error: 'User wallet data is invalid' };
    }

    if (action === 'add') {
        if (value > db.LIMITS.MAX_WALLET - balance) {
            return { status: 400, error: 'Amount exceeds the wallet limit' };
        }
        if (db.addMoney(userId, value) !== value) {
            return { status: 409, error: 'Could not add the full amount' };
        }
    } else if (action === 'remove') {
        if (value > balance || !db.removeMoney(userId, value)) {
            return { status: 400, error: 'Insufficient balance' };
        }
    } else {
        db.updateUserData(userId, { balance: value });
    }

    db.addTransaction(userId, `bot_owner_${action}`, value, `Bot owner ${action} balance`);
    return { status: 200, balance: db.getUserData(userId).balance };
}

module.exports = { adjustUserBalance };
