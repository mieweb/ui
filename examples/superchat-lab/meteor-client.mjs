/* global URL, WebSocket, setTimeout, clearTimeout */
// Server-only bridge. Each operation owns a DDP connection so two concurrent
// requests can never change each other's synthetic Meteor identity.
export function meteorClient(url, secret) {
  const endpoint = new URL('/websocket', url);
  if (
    !['ws:', 'http:'].includes(endpoint.protocol) ||
    endpoint.hostname !== '127.0.0.1' ||
    endpoint.username ||
    endpoint.password ||
    typeof secret !== 'string' ||
    secret.length < 32
  ) {
    throw new Error('Meteor requires a loopback URL and a private lab secret.');
  }
  endpoint.protocol = 'ws:';

  function call(actorId, method, params) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(endpoint);
      const timer = setTimeout(
        () => fail(504, 'Meteor request timed out'),
        10000
      );
      const send = (frame) => socket.send(JSON.stringify(frame));

      function finish() {
        clearTimeout(timer);
        socket.onclose = socket.onerror = socket.onmessage = null;
        socket.close();
      }
      function fail(status, message) {
        reject(Object.assign(new Error(message), { status }));
        finish();
      }

      socket.onopen = () =>
        send({ msg: 'connect', version: '1', support: ['1'] });
      socket.onerror = () => fail(503, 'Meteor unavailable');
      socket.onclose = () => fail(503, 'Meteor disconnected');
      socket.onmessage = ({ data }) => {
        try {
          const frame = JSON.parse(data);
          if (frame.msg === 'ping') return send({ msg: 'pong', id: frame.id });
          if (frame.msg === 'connected') {
            return send({
              msg: 'method',
              id: 'auth',
              method: 'lab.identify',
              params: [secret, actorId],
            });
          }
          if (frame.msg !== 'result') return;
          if (frame.error) {
            const { error, reason } = frame.error;
            return fail(
              Number.isInteger(error) ? error : 502,
              reason || 'Meteor error'
            );
          }
          if (frame.id === 'auth') {
            return send({ msg: 'method', id: 'call', method, params });
          }
          if (frame.id === 'call') {
            resolve(frame.result);
            finish();
          }
        } catch {
          fail(502, 'Invalid Meteor response');
        }
      };
    });
  }

  return {
    getThread: (actor, id) => call(actor, 'superchat.getThread', [id]),
    execute: (actor, id, command) =>
      call(actor, 'superchat.execute', [id, command]),
    eventsSince: (actor, id, after) =>
      call(actor, 'superchat.eventsSince', [id, after]),
  };
}
