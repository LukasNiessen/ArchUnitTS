import { a } from '../shared/a';
import { poolSize } from '../shared/short';

export const describe = (): string => a() + poolSize();

export const lazySize = async (): Promise<number> =>
	(await import('../shared/short')).poolSize();
