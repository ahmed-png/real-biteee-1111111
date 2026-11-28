'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');

const originalLoad = Module._load;
let gameServer;

class FakeServer {
    constructor() {
        this.events = [];
        FakeServer.instance = this;
    }

    on(name, callback) {
        if (name === 'connection') this.connectionHandler = callback;
    }

    to(roomId) {
        return {
            emit: (name, data) => this.events.push({ roomId, name, data }),
        };
    }
}

class FakeSocket {
    constructor(id) {
        this.id = id;
        this.handlers = new Map();
        this.sent = [];
        this.joinedRooms = new Set();
    }

    on(name, callback) {
        this.handlers.set(name, callback);
    }

    emit(name, data) {
        this.sent.push({ name, data });
    }

    join(roomId) {
        this.joinedRooms.add(roomId);
    }

    leave(roomId) {
        this.joinedRooms.delete(roomId);
    }

    clientEmit(name, data) {
        this.handlers.get(name)?.(data);
    }
}

Module._load = function (request, parent, isMain) {
    if (request === 'socket.io') return { Server: FakeServer };
    return originalLoad.call(this, request, parent, isMain);
};

try {
    gameServer = require('../src/game-server');
} finally {
    Module._load = originalLoad;
}

function createBattleRoom(socket) {
    socket.clientEmit('createRoom', { gameType: 'battle', mode: 'solo', username: 'Tester' });
    return socket.sent.findLast(event => event.name === 'roomCreated').data.roomId;
}

function countEvents(io, roomId, name) {
    return io.events.filter(event => event.roomId === roomId && event.name === name).length;
}

function delay(milliseconds) {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
}

test('restarting a multiplayer game cleans up the previous room and its timers', async t => {
    const io = gameServer.mountGameServer({});
    const socket = new FakeSocket('player-1');
    FakeServer.instance.connectionHandler(socket);
    t.after(() => socket.clientEmit('disconnect'));

    const abandonedRoomId = createBattleRoom(socket);
    const activeRoomId = createBattleRoom(socket);

    assert.equal(socket.joinedRooms.has(abandonedRoomId), false);
    await delay(550);
    assert.equal(countEvents(io, abandonedRoomId, 'gameStarted'), 0);
    assert.ok(countEvents(io, activeRoomId, 'gameState') > 0);

    const activeSnapshots = countEvents(io, activeRoomId, 'gameState');
    const disconnectedRoomId = createBattleRoom(socket);
    socket.clientEmit('disconnect');
    assert.equal(socket.joinedRooms.size, 0);

    await delay(450);
    assert.equal(countEvents(io, activeRoomId, 'gameState'), activeSnapshots);
    assert.equal(countEvents(io, disconnectedRoomId, 'gameStarted'), 0);
});
