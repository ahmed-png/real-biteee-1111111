'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildGamesPanel } = require('../commands/games/games-hub');

test('games hub includes snake and memory and stays within Discord component limits', () => {
    const panel = buildGamesPanel('Arcade Tester');
    const linkButtons = panel.components.flatMap(row =>
        row.components.filter(button => button.data.style === 5)
    );
    const urls = linkButtons.map(button => button.data.url);

    assert.ok(urls.some(url => url.includes('/games/snake.html')));
    assert.ok(urls.some(url => url.includes('/games/memory-match.html')));
    assert.ok(panel.components.every(row => row.components.length <= 5));
});
