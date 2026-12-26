import { pool } from '../infra/pool';

export const c = (): string => String(pool.size);

export const later = async (): Promise<string> => (await import('./a')).a();
