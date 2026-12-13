// The cycle back to a.ts is "broken" with a lazy import
export const b = (): number => 0;

export const later = async (): Promise<number> => {
	const { a } = await import('./a');
	return a();
};
