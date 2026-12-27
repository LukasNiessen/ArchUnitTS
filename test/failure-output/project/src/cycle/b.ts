export const b = (): string => 'b';

export const later = async (): Promise<string> => {
	const { a } = await import('./a');
	return a();
};
