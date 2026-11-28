'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const axios = require('axios');
const config = require('../config');
const dailyChallenges = require('../utils/daily-challenges');
const { handleAIReply } = require('../src/services/ai.service');

test('AI service uses the configured Gemini key and parses its text response', async t => {
    const previousKeys = {
        gemini: config.geminiApiKey,
        nvidia: config.nvidiaApiKey,
        openrouter: config.openrouterApiKey,
    };
    t.after(() => {
        config.geminiApiKey = previousKeys.gemini;
        config.nvidiaApiKey = previousKeys.nvidia;
        config.openrouterApiKey = previousKeys.openrouter;
    });

    config.geminiApiKey = 'test-gemini-key';
    config.nvidiaApiKey = '';
    config.openrouterApiKey = '';
    t.mock.method(dailyChallenges, 'updateProgress', async () => {});

    let request;
    t.mock.method(axios, 'post', async (url, body, options) => {
        request = { url, body, options };
        return {
            data: {
                candidates: [{
                    content: {
                        parts: [
                            { thought: true, text: 'محتوى داخلي لا يظهر للمستخدم' },
                            { text: 'هلا بيك، شلونك؟' },
                        ],
                    },
                }],
            },
        };
    });

    const replies = [];
    const message = {
        author: { id: `gemini-test-${Date.now()}`, username: 'Tester' },
        client: { user: { username: 'Bot' } },
        content: 'شلونك؟',
        channel: {
            id: 'gemini-test-channel',
            async sendTyping() {},
        },
        async reply(content) { replies.push(content); },
    };

    await handleAIReply(message);

    assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    assert.equal(request.options.headers['x-goog-api-key'], 'test-gemini-key');
    assert.equal(new URL(request.url).search, '');
    assert.equal(request.body.contents[0].parts[0].text, 'شلونك؟');
    assert.deepEqual(replies, [{
        content: 'هلا بيك، شلونك؟',
        allowedMentions: { parse: [], repliedUser: false },
    }]);
});
