import { type INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { type Redis } from 'ioredis';
import { type Server, type ServerOptions } from 'socket.io';
import { REDIS } from '../../redis/redis.module';

/** Socket.IO over Redis (TZ 9): several API instances share rooms. */
export class RedisIoAdapter extends IoAdapter {
  private readonly pub: Redis;
  private readonly sub: Redis;

  constructor(app: INestApplicationContext) {
    super(app);
    this.pub = app.get<Redis>(REDIS);
    this.sub = this.pub.duplicate();
  }

  override createIOServer(port: number | undefined, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options) as Server;
    server.adapter(createAdapter(this.pub, this.sub));
    return server;
  }
}
