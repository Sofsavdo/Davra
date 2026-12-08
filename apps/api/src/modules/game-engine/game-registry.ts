import { Injectable } from '@nestjs/common';
import { type GameCode } from '../settings/settings.registry';
import { type GameDefinition } from './game-definition';

/** Games register themselves here when their module starts; the engine looks them up by code. */
@Injectable()
export class GameRegistry {
  private readonly defs = new Map<GameCode, GameDefinition>();

  register(def: GameDefinition): void {
    this.defs.set(def.code, def);
  }

  get(code: string): GameDefinition | undefined {
    return this.defs.get(code as GameCode);
  }
}
