export const loadLazily = async (): Promise<string> => {
	const lazy = await import('../db/lazy');
	return lazy.lazyQuery();
};
