import { query } from '../db/query';

export const run = (): string => query('select 1');
