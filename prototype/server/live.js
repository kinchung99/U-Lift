'use strict';
/**
 * WebSocket live hub. Every event is a JSON envelope:
 *   { type: 'ride' | 'p0' | 'grade' | 'box_offline' | 'workorder' | 'proof', data: {...} }
 * Frontends fall back to polling, then cached mode, if this drops.
 */
const { WebSocketServer } = require('ws');

let wss = null;

function init(httpServer) {
  wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  wss.on('connection', (socket) => {
    socket.send(JSON.stringify({ type: 'hello', data: { server_time: new Date().toISOString() } }));
  });
  return wss;
}

function broadcast(type, data) {
  if (!wss) return;
  const msg = JSON.stringify({ type, data });
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(msg);
  }
}

module.exports = { init, broadcast };
