'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const config = require('../config');
const { buildRoomChannelName, toEnglishSlug } = require('../utils/room-naming');
const colorRoleNames = require('../utils/color-role-names');
const colorRoles = require('../commands/moderation/color-roles');

test('room channel names use a readable English fallback and omit emoji and Arabic input', () => {
    assert.equal(toEnglishSlug('Player One!'), 'player-one');
    assert.equal(buildRoomChannelName('voice', 'غرفة خاصة', 'Call of Duty', '12345678'), 'voice-call-of-duty-5678');
    assert.match(buildRoomChannelName('room', 'My Lounge', 'PUBG', '1234'), /^room-my-lounge-1234$/);
});

test('color selection and role creation share the same English palette', () => {
    assert.equal(colorRoles.COLORS, config.availableColors);
    assert.equal(colorRoles.COLOR_ROLE_PREFIX, config.colorRolePrefix);
    assert.ok(Object.values(config.availableColors).every(color => /^[A-Za-z -]+$/.test(color.name)));
});

test('legacy color roles are recognized and normalized to the English naming style', async () => {
    const color = config.availableColors.blue;
    const legacyRole = {
        name: '🎨 أزرق',
        hexColor: color.hex,
        setName: async name => { legacyRole.name = name; },
    };

    assert.equal(colorRoleNames.findColorRole([legacyRole], color), legacyRole);
    await colorRoleNames.normalizeColorRole(legacyRole, color);
    assert.equal(legacyRole.name, 'Color | Sapphire');
});
