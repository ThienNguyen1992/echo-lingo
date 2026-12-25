import { createServer } from 'node:net';
import type { AddressInfo, Server, Socket } from 'node:net';

import { RedisMediaStore } from '../src/store/redis-media.store';

/** Just enough of a Redis server: every command gets "5" (as `$1`), INFO gets an empty answer. */
function fakeRedis(): Promise<Server> {
  const answer = (socket: Socket) => (data: Buffer) => {
    for (const command of data.toString().match(/\*\d+\r\n\$\d+\r\n\w+/g) ?? []) {
      socket.write(/info$/i.test(command) ? '$0\r\n\r\n' : '$1\r\n5\r\n');
    }
  };
  const server = createServer((socket) => socket.on('data', answer(socket)));
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

describe('RedisMediaStore', () => {
  it('lets calls made together right after the start all wait for the first connection', async () => {
    const server = await fakeRedis();
    const store = new RedisMediaStore(
      `redis://127.0.0.1:${(server.address() as AddressInfo).port}`,
    );
    try {
      const counters = ['searches', 'units', 'hits'].map((key) => store.counter(key));
      expect(await Promise.all(counters)).toEqual([5, 5, 5]);
    } finally {
      await store.close();
      server.close();
    }
  });
});
