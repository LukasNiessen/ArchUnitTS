import { db } from './direct';

export const connections = (): number => db.connections;
