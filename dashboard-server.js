'use strict';
const appLogger = require('./utils/app-logger');

require('dotenv').config();

/**
 * ╔══════════════════════════════════════════════════════════════════╗
 * ║     🎛️  لوحة تحكم البوت الاحترافية — Dashboard + Game Server   ║
 * ║  React (Vite) + Express API + Socket.io Real-time Game Engine   ║
 * ╚══════════════════════════════════════════════════════════════════╝
 */

const http = require('http');
const app = require('./src/api/server');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('./src/api/routes/auth');

const os = require('os');
const PORT = process.env.PORT || 3000;

function getLocalIp() {
    try {
        const interfaces = os.networkInterfaces();
        for (const name of Object.keys(interfaces)) {
            for (const iface of interfaces[name]) {
                if (iface.family === 'IPv4' && !iface.internal) {
                    return iface.address;
                }
            }
        }
    } catch {}
    return '127.0.0.1';
}

const EXTERNAL_URL = process.env.PUBLIC_URL || process.env.DASHBOARD_URL || process.env.RENDER_EXTERNAL_URL || null;
const BASE_URL = EXTERNAL_URL || `http://${getLocalIp()}:${PORT}`;

function getDashboardUrl() {
    return BASE_URL;
}
module.exports.getDashboardUrl = getDashboardUrl;
module.exports.getLocalIp = getLocalIp;

/**
 * Generate a short-lived JWT for dashboard access
 */
function generateWebToken(user) {
    let avatar;
    try {
        avatar = typeof user.displayAvatarURL === 'function'
            ? user.displayAvatarURL({ dynamic: true, size: 128 })
            : `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.webp?size=128`;
    } catch {
        avatar = `https://cdn.discordapp.com/embed/avatars/0.png`;
    }
    const token = jwt.sign({
        userId: user.id,
        username: user.username || user.globalName || 'مستخدم',
        avatar,
        role: 'user'
    }, JWT_SECRET, { expiresIn: '1h' });
    return token;
}
module.exports.generateWebToken = generateWebToken;

// Set bot client instance on express app
module.exports.setClient = (c) => {
    app.set('client', c);
};

// HTTP Server
const server = http.createServer(app);
let startPromise = null;

// Socket.io Game Engine
let gameServerMounted = false;
try {
    const { mountGameServer } = require('./src/game-server');
    mountGameServer(server);
    gameServerMounted = true;
} catch (err) {
    appLogger.warn('[GameServer] Socket.io game server not mounted:', err.message);
    appLogger.warn('[GameServer] Run: npm install socket.io');
}

module.exports.start = () => {
    if (server.listening) return Promise.resolve(server.address());
    if (startPromise) return startPromise;

    startPromise = new Promise((resolve, reject) => {
        const cleanup = () => {
            server.off('error', onError);
            server.off('listening', onListening);
        };
        const onError = error => {
            cleanup();
            startPromise = null;
            reject(error);
        };
        const onListening = () => {
            cleanup();
            const address = server.address();
            startPromise = null;
            appLogger.info(`[Dashboard] Server running on port ${address.port}`);
            appLogger.info(`[Dashboard] Network URL: http://${getLocalIp()}:${address.port}`);
            if (EXTERNAL_URL) appLogger.info(`[Dashboard] Public URL: ${EXTERNAL_URL}`);
            if (gameServerMounted) {
                appLogger.info('[GameServer] Real-time multiplayer active on /game-ws');
            }
            resolve(address);
        };

        server.once('error', onError);
        server.once('listening', onListening);
        try {
            server.listen(PORT, '0.0.0.0');
        } catch (error) {
            onError(error);
        }
    });

    return startPromise;
};

module.exports.stop = () => new Promise((resolve, reject) => {
    if (!server.listening) return resolve();
    server.close(error => error ? reject(error) : resolve());
});
