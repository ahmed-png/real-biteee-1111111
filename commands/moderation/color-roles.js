const appLogger = require('../../utils/app-logger');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, MessageFlags } = require('discord.js');
const config = require('../../config');
const { findColorRole, getColorRoleName, normalizeColorRole } = require('../../utils/color-role-names');

const COLORS = config.availableColors;
const COLOR_ROLE_PREFIX = config.colorRolePrefix;

// تفعيل نظام الألوان (للإدمن فقط)
async function setupColors(message) {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return message.reply('❌ هالأمر للإدارة بس.');
    }

    const msg = await message.reply('⏳ دا أنشئ رتب الألوان...');

    try {
        let created = 0;
        let existing = 0;

        for (const [id, color] of Object.entries(COLORS)) {
            const roleName = getColorRoleName(color);

            let role = findColorRole(message.guild.roles.cache, color);

            if (!role) {
                role = await message.guild.roles.create({
                    name: roleName,
                    color: color.hex,
                    permissions: [],
                    mentionable: false,
                    reason: 'إعداد نظام رتب الألوان'
                });
                created++;
            } else {
                await normalizeColorRole(role, color);
                existing++;
            }
        }

        const embed = new EmbedBuilder()
            .setColor('#00FF00')
            .setTitle('✅ نظام الألوان صار جاهز!')
            .setDescription(`انضافت **${created} رتبة** جديدة\nالرتب الموجودة: **${existing}**\n\nهسه الأعضاء يگدرون يستخدمون \`الوان\` ويختارون لونهم.`)
            .addFields({ name: '📝 ملاحظة', value: 'تأكد رتبة البوت تكون فوق رتب الألوان بإعدادات السيرفر.' })
            .setTimestamp();

        await msg.edit({ content: null, embeds: [embed] });

    } catch (error) {
        appLogger.error('خطأ في إنشاء الرتب:', error);
        await msg.edit('❌ صار خطأ. تأكد إن البوت عنده صلاحية إدارة الرتب.');
    }
}

// عرض الألوان (للجميع)
async function showColors(message) {
    const embed = new EmbedBuilder()
        .setColor('#9B59B6')
        .setTitle('🎨 اختار لونك!')
        .setDescription('اضغط الزر حتى تغيّر لون اسمك بالسيرفر\n**20 لون** متوفر للاختيار.')
        .setFooter({ text: 'تگدر تغيّر لونك بأي وقت' })
        .setTimestamp();

    // صف أزرار (5x4 = 20 زر)
    const rows = [];
    const colorEntries = Object.entries(COLORS);

    for (let i = 0; i < 4; i++) {
        const row = new ActionRowBuilder();
        const startIndex = i * 5;

        for (let j = 0; j < 5 && (startIndex + j) < colorEntries.length; j++) {
            const [id, color] = colorEntries[startIndex + j];

            row.addComponents(
                new ButtonBuilder()
                    .setCustomId(`color_${id}`)
                    .setLabel(color.name)
                    .setEmoji(color.emoji)
                    .setStyle(getButtonStyle(i * 5 + j))
            );
        }

        rows.push(row);
    }

    await message.reply({ embeds: [embed], components: rows });
}

// اختيار ستايل الزر حسب الترتيب
function getButtonStyle(index) {
    const styles = [
        ButtonStyle.Danger,    // أحمر
        ButtonStyle.Danger,    // برتقالي
        ButtonStyle.Primary,   // أصفر
        ButtonStyle.Success,   // أخضر ليموني
        ButtonStyle.Success,   // أخضر
        ButtonStyle.Primary,   // سماوي
        ButtonStyle.Primary,   // أزرق
        ButtonStyle.Primary,   // أزرق غامق
        ButtonStyle.Primary,   // بنفسجي
        ButtonStyle.Danger,    // ماجنتا
        ButtonStyle.Danger,    // وردي
        ButtonStyle.Secondary, // بني
        ButtonStyle.Secondary, // أسود
        ButtonStyle.Secondary, // أبيض
        ButtonStyle.Primary,   // ذهبي
        ButtonStyle.Secondary, // فضي
        ButtonStyle.Danger,    // وردي فاتح
        ButtonStyle.Primary,   // أزرق مخضر
        ButtonStyle.Danger,    // مرجاني
        ButtonStyle.Primary    // لافندر
    ];
    return styles[index] || ButtonStyle.Secondary;
}

// معالج الزر
async function handleColorButton(interaction) {
    const colorId = interaction.customId.replace('colorole_', '').replace('color_', '');
    return assignColorRole(interaction, colorId);
}

// دالة إسناد اللون وتخليق الرتبة ديناميكياً إذا اختفت
async function assignColorRole(interaction, identifier) {
    // التأجيل الفوري لتفادي خطأ "لم يستجب البوت في الوقت المحدد"
    if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ ephemeral: true }).catch(() => {});
    }

    // البحث عن اللون بالاسم الإنجليزي أو العربي
    let color = COLORS[identifier];
    if (!color) {
        color = Object.values(COLORS).find(c => c.name === identifier || c.name.replace('🎨 ', '') === identifier);
    }

    if (!color) {
        return interaction.editReply({ content: '❌ ما أعرف هاللون.' });
    }

    try {
        const roleName = getColorRoleName(color);
        let role = findColorRole(interaction.guild.roles.cache, color);

        if (!role) {
            // إنشاء الرتبة تلقائياً إذا حُذفت أو لم تُنشأ من قبل
            try {
                role = await interaction.guild.roles.create({
                    name: roleName,
                    color: color.hex,
                    permissions: [],
                    mentionable: false,
                    reason: 'إنشاء رتبة لون تلقائياً'
                });
            } catch (err) {
                return interaction.editReply({
                    content: '❌ هاللون مو متوفر، وما كدرت أنشئ رتبته تلقائياً. تأكد إن البوت عنده صلاحية إدارة الرتب.'
                });
            }
        } else {
            await normalizeColorRole(role, color);
        }

        // إزالة جميع الألوان السابقة للأعضاء
        const colorRoles = interaction.member.roles.cache.filter(r =>
            r.name.startsWith('🎨') || r.name.startsWith(COLOR_ROLE_PREFIX)
        );
        if (colorRoles.size > 0) {
            await interaction.member.roles.remove(colorRoles);
        }

        // إضافة اللون الجديد
        await interaction.member.roles.add(role);

        const embed = new EmbedBuilder()
            .setColor(color.hex)
            .setTitle(`${color.emoji} تغيّر لونك!`)
            .setDescription(`لونك هسه: **${color.name}**`)
            .setFooter({ text: 'تگدر تغيّر لونك بأي وقت!' })
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });

    } catch (error) {
        appLogger.error('خطأ في إسناد اللون:', error);
        await interaction.editReply({
            content: '❌ صار خطأ. تأكد إن رتبة البوت فوق رتب الألوان وعنده صلاحية إدارة الرتب.'
        });
    }
}

// دالة لإنشاء جميع الرتب تلقائياً أثناء التفعيل الكامل
async function createGuildColorRoles(guild) {
    let created = 0;
    for (const [id, color] of Object.entries(COLORS)) {
        const roleName = getColorRoleName(color);
        let role = findColorRole(guild.roles.cache, color);
        if (!role) {
            role = await guild.roles.create({
                name: roleName,
                color: color.hex,
                permissions: [],
                mentionable: false,
                reason: 'إعداد نظام رتب الألوان'
            });
            created++;
        } else {
            await normalizeColorRole(role, color);
        }
    }
    return created;
}

// أمر إزالة اللون
async function removeColor(message) {
    const colorRoles = message.member.roles.cache.filter(r =>
        r.name.startsWith('🎨') || r.name.startsWith(COLOR_ROLE_PREFIX)
    );

    if (colorRoles.size === 0) {
        return message.reply('❌ ما مختار أي لون حالياً.');
    }

    try {
        await message.member.roles.remove(colorRoles);
        message.reply('✅ انشال اللون من حسابك.');
    } catch (error) {
        message.reply('❌ صار خطأ وإني أشيل اللون.');
    }
}

module.exports = {
    // واجهة الأمر المطلوبة من commandHandler
    name: 'color-roles',
    aliases: ['الوان', 'ألوان', 'لوني', 'تفعيل-الوان'],
    description: 'نظام ألوان للأعضاء — اختار من 20 لون',
    usage: 'الوان | تفعيل-الوان (للإدمن)',

    async execute(message, args) {
        const sub = args[0]?.toLowerCase();
        if (sub === 'setup' || sub === 'تفعيل') return setupColors(message);
        if (sub === 'remove' || sub === 'ازالة') return removeColor(message);
        return showColors(message);
    },

    // export الدوال للاستخدام المباشر
    setupColors,
    showColors,
    handleColorButton,
    assignColorRole,
    createGuildColorRoles,
    removeColor,
    COLORS,
    COLOR_ROLE_PREFIX,
};
