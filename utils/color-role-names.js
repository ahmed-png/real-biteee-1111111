'use strict';

const config = require('../config');

function getColorRoleName(color) {
    return `${config.colorRolePrefix}${color.name}`;
}

function findColorRole(roles, color) {
    const roleName = getColorRoleName(color);
    const legacyNames = color.legacyNames || [];
    const namedRole = roles.find(role =>
        role.name === roleName ||
        role.name === color.name ||
        role.name === `🎨 ${color.name}` ||
        legacyNames.some(name => role.name === name || role.name === `🎨 ${name}`)
    );
    if (namedRole) return namedRole;

    return roles.find(role =>
        role.name.startsWith('🎨 ') &&
        role.hexColor?.toUpperCase() === color.hex.toUpperCase()
    ) || null;
}

async function normalizeColorRole(role, color) {
    const roleName = getColorRoleName(color);
    if (role && role.name !== roleName) {
        await role.setName(roleName, 'توحيد اسم رتبة اللون بالإنجليزية');
    }
    return role;
}

module.exports = { findColorRole, getColorRoleName, normalizeColorRole };
