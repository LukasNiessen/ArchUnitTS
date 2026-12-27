import { matchesPattern, matchesPatternClassInfo } from '../../src/files/assertion';
import { RegexFactory } from '../../src/common';

/*
 * How string patterns match, through the same matchers the fluent API builds. Each case
 * lists paths (or class names) the pattern must match and paths it must not match.
 * Most patterns come from the README and the examples.
 */

type Case = [pattern: string, matching: string[], notMatching: string[]];
type Matches = (pattern: string, subject: string) => boolean;

const inPath: Matches = (pattern, path) =>
	matchesPattern(path, RegexFactory.pathMatcher(pattern));

const inFolder: Matches = (pattern, path) =>
	matchesPattern(path, RegexFactory.folderMatcher(pattern));

const withName: Matches = (pattern, path) =>
	matchesPattern(path, RegexFactory.fileNameMatcher(pattern));

const forClassesMatching: Matches = (pattern, name) =>
	matchesPatternClassInfo(
		{ name, filePath: 'src/any.ts', methods: [], fields: [] },
		RegexFactory.classNameMatcher(pattern)
	);

/** Fails with the subjects that matched or didn't match by mistake. */
function expectCase(matches: Matches, [pattern, matching, notMatching]: Case): void {
	expect({
		pattern,
		shouldMatchButDoesNot: matching.filter((subject) => !matches(pattern, subject)),
		shouldNotMatchButDoes: notMatching.filter((subject) => matches(pattern, subject)),
	}).toEqual({ pattern, shouldMatchButDoesNot: [], shouldNotMatchButDoes: [] });
}

describe('glob patterns', () => {
	describe('inPath compares the whole path', () => {
		it.each<Case>([
			[
				'src/**/*.ts',
				['src/a.ts', 'src/ui/button.ts', 'src/a/b/c.ts'],
				['lib/src/a.ts', 'src/a.tsx', 'src/a.js', 'src'],
			],
			[
				'src/api/**/*.ts',
				['src/api/a.ts', 'src/api/v1/users.ts'],
				['src/apis/a.ts', 'src/a.ts'],
			],
			[
				'src/**/*.service.ts',
				['src/user.service.ts', 'src/a/b/order.service.ts'],
				['src/user.service.spec.ts', 'src/userservice.ts', 'lib/user.service.ts'],
			],
			[
				'**/test/**/*.spec.ts',
				['test/a.spec.ts', 'src/test/a/b.spec.ts'],
				['src/tests/a.spec.ts', 'test/a.ts'],
			],
			[
				'src/domain/*/*.ts',
				['src/domain/user/user.ts'],
				['src/domain/user.ts', 'src/domain/a/b/c.ts'],
			],
			[
				'src/app/orders/**',
				['src/app/orders/index.ts', 'src/app/orders/a/b.ts'],
				['src/app/order.ts', 'src/app/ordersx/a.ts'],
			],
			['**/*.tsx', ['a.tsx', 'src/ui/button.tsx'], ['src/ui/button.ts']],
			['src/*', ['src/a.ts'], ['src/a/b.ts']],
			['*.ts', ['a.ts'], ['src/a.ts']],
			['src/{ui,db}/**', ['src/ui/a.ts', 'src/db/b/c.ts'], ['src/api/a.ts']],
			['src/UI/**', ['src/UI/a.ts'], ['src/ui/a.ts']],
		])('%s', (...testCase) => expectCase(inPath, testCase));
	});

	describe('inFolder compares the path without the file name', () => {
		it.each<Case>([
			[
				'src/**',
				['src/a.ts', 'src/ui/button.ts', 'src/a/b/c.ts'],
				['lib/a.ts', 'srcx/a.ts', 'a.ts'],
			],
			[
				'**/services',
				['services/a.ts', 'src/services/user.ts', 'src/app/services/user.ts'],
				['src/services/impl/user.ts', 'src/myservices/a.ts'],
			],
			[
				'src/services',
				['src/services/user.ts'],
				['src/services/impl/user.ts', 'lib/src/services/a.ts'],
			],
			[
				'**/test/**',
				['test/a.ts', 'src/test/a.ts', 'src/test/unit/a.ts'],
				['src/tests/a.ts', 'src/a.ts'],
			],
			['src/*', ['src/ui/button.ts'], ['src/a.ts', 'src/ui/x/button.ts']],
			[
				'**/components/**',
				[
					'src/components/a.ts',
					'src/components/forms/input.ts',
					'components/a.ts',
				],
				['src/component/a.ts'],
			],
			[
				'src/app/orders/**',
				['src/app/orders/a.ts', 'src/app/orders/x/y.ts'],
				['src/app/a.ts'],
			],
		])('%s', (...testCase) => expectCase(inFolder, testCase));
	});

	describe('withName compares the file name', () => {
		it.each<Case>([
			[
				'*.ts',
				['src/a.ts', 'a.ts', 'src/a.service.ts'],
				['src/a.tsx', 'src/a.js', 'src/ts'],
			],
			['*.{js,ts}', ['a.js', 'src/b.ts'], ['c.tsx', 'd.json']],
			[
				'*Service.ts',
				['src/UserService.ts'],
				['src/UserServiceImpl.ts', 'src/userservice.ts'],
			],
			[
				'User*.ts',
				['src/User.ts', 'src/UserRepository.ts'],
				['src/AppUser.ts', 'src/user.ts'],
			],
			['?est.ts', ['test.ts', 'nest.ts'], ['est.ts', 'tests.ts', 'attest.ts']],
			['Test??.ts', ['Test12.ts'], ['Test1.ts', 'Test123.ts']],
			['*.spec.ts', ['a.spec.ts'], ['a.ts', 'a.spec.tsx']],
			['[abc]*.ts', ['a.ts', 'beta.ts', 'c1.ts'], ['d.ts', 'A.ts']],
			['[a-c]*.ts', ['alpha.ts', 'c.ts'], ['d.ts']],
			['[!a]*.ts', ['b.ts', 'zeta.ts'], ['a.ts', 'alpha.ts']],
			['*', ['a.ts', 'README'], ['.eslintrc']],
			['.*', ['.eslintrc'], ['a.ts']],
		])('%s', (...testCase) => expectCase(withName, testCase));
	});

	describe('forClassesMatching compares the class name', () => {
		it.each<Case>([
			['*Service', ['UserService', 'Service'], ['UserServiceImpl', 'userservice']],
			['*Legacy*', ['OrderLegacyService', 'Legacy'], ['OrderService']],
			['User*', ['User', 'UserRepository'], ['AppUser']],
			['LCOM*', ['LCOMCalculator'], ['Lcom']],
		])('%s', (...testCase) => expectCase(forClassesMatching, testCase));
	});

	// minimatch 10 compiled these to a RegExp that ends at the folder named after the
	// middle globstar, so everything below that folder was silently left out.
	describe('a globstar in the middle and one at the end', () => {
		it.each<Case>([
			[
				'src/**/components/**',
				[
					'src/components/a.ts',
					'src/app/components/a.ts',
					'src/app/components/forms/input.ts',
				],
				['src/app/a.ts'],
			],
			[
				'apps/micro-frontend-*/**/components/**',
				[
					'apps/micro-frontend-auth/src/components/login.ts',
					'apps/micro-frontend-auth/src/components/forms/login.ts',
				],
				['apps/shell/src/components/a.ts'],
			],
		])('inFolder %s', (...testCase) => expectCase(inFolder, testCase));

		it.each<Case>([
			[
				'src/**/components/**',
				['src/components/a.ts', 'src/app/components/forms/input.ts'],
				['src/app/a.ts'],
			],
		])('inPath %s', (...testCase) => expectCase(inPath, testCase));
	});

	// Like TypeScript's own include patterns, a globstar doesn't enter dot folders unless
	// the pattern names them. minimatch 10 entered the first one only.
	describe('dot folders', () => {
		it.each<Case>([
			['src/**', ['src/a.ts'], ['src/.generated/x.ts', 'src/a/.generated/x.ts']],
			[
				'src/**/.generated/**',
				['src/.generated/x.ts', 'src/a/.generated/x.ts'],
				['src/a/x.ts'],
			],
		])('inPath %s', (...testCase) => expectCase(inPath, testCase));
	});
});
