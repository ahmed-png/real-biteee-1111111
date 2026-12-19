const { Events } = require('discord.js');
const logger = require('../utils/logger');
const autoVoiceRooms = require('../utils/auto-voice-rooms');

module.exports = {
    name: Events.VoiceStateUpdate,
    async execute(oldState, newState) {
        await autoVoiceRooms.handleVoiceStateUpdate(oldState, newState);
        await logger.logVoiceState(oldState, newState);
    },
};
