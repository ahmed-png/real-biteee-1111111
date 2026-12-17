'use strict';

const { EmbedBuilder } = require('discord.js');

const TONES = {
    success: { color: 0x55B78D, title: 'تمت العملية' },
    error: { color: 0xD56E75, title: 'تعذر تنفيذ الطلب' },
    warning: { color: 0xD6A74F, title: 'تنبيه' },
    info: { color: 0x6399A2, title: 'معلومة' },
};

function getTone(content) {
    const text = content.trimStart();
    if (/^(?:❌|🚫|⛔|🛑)/u.test(text)) return TONES.error;
    if (/^(?:⚠️|⏳)/u.test(text)) return TONES.warning;
    if (/^(?:✅|🎉|🏆)/u.test(text)) return TONES.success;
    return TONES.info;
}

function getBotIdentity(message) {
    const bot = message.client?.user;
    return {
        name: bot?.username || 'بوت السيرفر',
        avatarURL: bot?.displayAvatarURL?.() || null,
    };
}

function brandEmbed(embed, message, commandName, fallbackColor) {
    const builder = new EmbedBuilder(embed instanceof EmbedBuilder ? embed.toJSON() : embed);
    const identity = getBotIdentity(message);
    if (!builder.data.color) builder.setColor(fallbackColor);
    if (!builder.data.author) {
        builder.setAuthor({
            name: identity.name,
            ...(identity.avatarURL ? { iconURL: identity.avatarURL } : {}),
        });
    }

    const footer = builder.data.footer;
    const footerParts = [footer?.text, identity.name, commandName].filter(Boolean);
    builder.setFooter({
        text: footerParts.join(' · ').slice(0, 2048),
        ...(footer?.icon_url
            ? { iconURL: footer.icon_url }
            : identity.avatarURL ? { iconURL: identity.avatarURL } : {}),
    });
    if (!builder.data.timestamp) builder.setTimestamp();
    return builder;
}

function createTextEmbed(message, commandName, content) {
    const tone = getTone(content);
    const embed = new EmbedBuilder()
        .setColor(tone.color)
        .setTitle(tone.title)
        .setDescription(content)
        .setTimestamp();
    return brandEmbed(embed, message, commandName, tone.color);
}

function presentReply(message, commandName, payload) {
    if (typeof payload === 'string') {
        return {
            embeds: [createTextEmbed(message, commandName, payload)],
            allowedMentions: { parse: [] },
        };
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload;

    if (Array.isArray(payload.embeds) && payload.embeds.length > 0) {
        return {
            ...payload,
            embeds: payload.embeds.map(embed => brandEmbed(
                embed,
                message,
                commandName,
                getTone(payload.content || '').color,
            )),
        };
    }

    if (typeof payload.content !== 'string' || !payload.content.trim()) return payload;

    const { content, ...options } = payload;
    return {
        ...options,
        embeds: [createTextEmbed(message, commandName, content)],
        allowedMentions: payload.allowedMentions || { parse: [] },
    };
}

function createPresentedMessage(message, commandName) {
    return new Proxy(message, {
        get(target, property) {
            const value = Reflect.get(target, property, target);
            if (property === 'reply' && typeof value === 'function') {
                return (...args) => {
                    if (args.length > 0) args[0] = presentReply(target, commandName, args[0]);
                    return Reflect.apply(value, target, args);
                };
            }
            return typeof value === 'function' ? value.bind(target) : value;
        },
        set(target, property, value) {
            return Reflect.set(target, property, value, target);
        },
    });
}

module.exports = { createPresentedMessage, presentReply };
