import { pool } from '../infra/pool';

export const poolIsReady = (): boolean => pool.size > 0;
