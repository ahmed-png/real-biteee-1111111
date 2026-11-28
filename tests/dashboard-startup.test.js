'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

function loadDashboardServer(port, t) {
    const previousPort = process.env.PORT;
    process.env.PORT = port;
    const modulePath = require.resolve('../dashboard-server');
    delete require.cache[modulePath];
    const dashboard = require(modulePath);

    t.after(async () => {
        await dashboard.stop();
        delete require.cache[modulePath];
        if (previousPort === undefined) delete process.env.PORT;
        else process.env.PORT = previousPort;
    });

    return dashboard;
}

test('dashboard start resolves only after its listener is accepting connections', async t => {
    const dashboard = loadDashboardServer('0', t);
    const address = await dashboard.start();

    assert.equal(typeof address.port, 'number');
    assert.ok(address.port > 0);
    assert.deepEqual(await dashboard.start(), address);

    await dashboard.stop();
    const restartedAddress = await dashboard.start();
    assert.equal(typeof restartedAddress.port, 'number');
    assert.ok(restartedAddress.port > 0);
});

test('dashboard start rejects when the configured port is invalid', async t => {
    const dashboard = loadDashboardServer('not-a-port', t);

    await assert.rejects(dashboard.start(), error =>
        error.code === 'ERR_SOCKET_BAD_PORT' || /port/i.test(error.message)
    );
});
