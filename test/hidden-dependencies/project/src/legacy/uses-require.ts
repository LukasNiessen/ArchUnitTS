export const load = () => {
	const db = require('../db/db');
	return db.query();
};
