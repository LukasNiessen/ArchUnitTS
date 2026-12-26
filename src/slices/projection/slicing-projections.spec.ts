import { sliceByPattern } from './slicing-projections';

describe('slicingProjections', () => {
	it('slices sub directories', () => {
		const edge = {
			source: 'src/service/blub/Service.ts',
			target: 'src/facade/bla/Facade.ts',
			external: false,
			importKinds: [],
		};
		expect(sliceByPattern('src/(**)/')(edge)?.sourceLabel).toEqual('service');
		expect(sliceByPattern('src/(**)/')(edge)?.targetLabel).toEqual('facade');
	});

	it('slices on top level', () => {
		const edge = {
			source: 'src/service/Service.ts',
			target: 'src/facade/Facade.ts',
			external: false,
			importKinds: [],
		};
		expect(sliceByPattern('src/(**)')(edge)?.sourceLabel).toEqual('service');
		expect(sliceByPattern('src/(**)')(edge)?.targetLabel).toEqual('facade');
	});

	const edge = (source: string, target: string) => ({
		source,
		target,
		external: false,
		importKinds: [],
	});

	it.each([
		['kebab-case', 'src/user-profile/page.ts', 'user-profile'],
		['dots', 'src/v1.2/api.ts', 'v1.2'],
		['brackets', 'src/[slug]/page.ts', '[slug]'],
		['parentheses', 'src/(shop)/cart.ts', '(shop)'],
		['underscores and digits', 'src/order_2/x.ts', 'order_2'],
	])('names a folder slice with %s as the folder is named', (_kind, file, slice) => {
		const mapped = sliceByPattern('src/(**)/')(edge(file, 'src/core/core.ts'));

		expect(mapped).toEqual({ sourceLabel: slice, targetLabel: 'core' });
	});

	it('names a file slice up to its first dot when nothing follows (**)', () => {
		expect(
			sliceByPattern('src/(**)')(edge('src/user-profile.ts', 'src/app.module.ts'))
		).toEqual({ sourceLabel: 'user-profile', targetLabel: 'app' });
		expect(
			sliceByPattern('src/(**)')(edge('src/v1.2/a.ts', 'src/[slug]/b.ts'))
		).toEqual({ sourceLabel: 'v1.2', targetLabel: '[slug]' });
	});

	it('puts a file directly in the folder before (**)/ into no slice', () => {
		expect(
			sliceByPattern('src/(**)/')(edge('src/main.ts', 'src/core/core.ts'))
		).toBeUndefined();
	});

	it("rejects a '*' outside of '(**)': slice patterns are not globs", () => {
		expect(() => sliceByPattern('src/**/(**)')).toThrow(
			"Slice pattern 'src/**/(**)' has a '*' outside of '(**)'"
		);
		expect(() => sliceByPattern('src/(**)/*.ts')).toThrow("has a '*' outside");
	});

	it("detects missing '(**)' in slice pattern", () => {
		expect(() => sliceByPattern('src/(*')).toThrowError();
	});

	it("slices too many occurances of '(**)' in slice pattern", () => {
		expect(() => sliceByPattern('src/(**)/(**)')).toThrowError();
	});
});
