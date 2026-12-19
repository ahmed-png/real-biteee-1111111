'use strict';

function toEnglishSlug(value) {
    return String(value || '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48)
        .replace(/-+$/g, '');
}

function buildRoomChannelName(prefix, preferredName, fallbackName, userId) {
    const slug = toEnglishSlug(preferredName) || toEnglishSlug(fallbackName) || 'member';
    const suffix = String(userId || '').replace(/\D/g, '').slice(-4);
    return `${prefix}-${slug}${suffix ? `-${suffix}` : ''}`.slice(0, 100);
}

module.exports = { toEnglishSlug, buildRoomChannelName };
