import { pool } from './pool';

export class Db {
	readonly connections = pool.size;
}
