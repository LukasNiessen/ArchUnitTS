import { query } from '../db/db';

export const loadOrders = async (): Promise<string[]> => {
	const { findUser } = await import('../db/users');
	return query(findUser('order'));
};
