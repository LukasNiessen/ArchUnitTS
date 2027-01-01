import { pool } from '../infra/pool';

export const poolSize = (): number => pool.size;
