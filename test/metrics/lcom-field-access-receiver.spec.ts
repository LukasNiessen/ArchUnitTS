import path from 'path';
import { metrics } from '../../src/metrics';
import {
	extractClassInfo,
	extractEnhancedClassInfo,
} from '../../src/metrics/extraction/extract-class-info';

describe('field access receiver', () => {
	const tsConfig = path.join(
		__dirname,
		'..',
		'field-access-receiver-project',
		'tsconfig.json'
	);

	it('ignores property accesses on other objects during class extraction', () => {
		const classes = extractClassInfo(tsConfig);
		const otherObject = classes.find((c) => c.name === 'OtherObject');
		const ownObject = classes.find((c) => c.name === 'OwnObject');

		expect(otherObject).toBeDefined();
		expect(otherObject!.methods.find((m) => m.name === 'a')!.accessedFields).toEqual(
			[]
		);
		expect(otherObject!.methods.find((m) => m.name === 'b')!.accessedFields).toEqual(
			[]
		);
		expect(otherObject!.fields.find((f) => f.name === 'value')!.accessedBy).toEqual(
			[]
		);
		expect(ownObject).toBeDefined();
		expect(ownObject!.methods.find((m) => m.name === 'read')!.accessedFields).toEqual(
			['value']
		);
	});

	it('ignores property accesses on other objects during enhanced class extraction', async () => {
		const fileResults = await extractEnhancedClassInfo(tsConfig);
		const classes = fileResults.flatMap((result) => result.classes);
		const otherObject = classes.find((c) => c.name === 'OtherObject');
		const ownObject = classes.find((c) => c.name === 'OwnObject');

		expect(otherObject).toBeDefined();
		expect(otherObject!.methods.find((m) => m.name === 'a')!.accessedFields).toEqual(
			[]
		);
		expect(otherObject!.methods.find((m) => m.name === 'b')!.accessedFields).toEqual(
			[]
		);
		expect(ownObject).toBeDefined();
		expect(ownObject!.methods.find((m) => m.name === 'read')!.accessedFields).toEqual(
			['value']
		);
	});

	it('calculates LCOM96b from accesses to the class own fields only', async () => {
		const violations = await metrics(tsConfig)
			.lcom()
			.lcom96b()
			.shouldBeBelow(-1)
			.check();

		expect(violations).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					className: 'OtherObject',
					metricName: 'LCOM96b',
					metricValue: 1,
				}),
			])
		);
	});

	it('counts static fields read through the class name during class extraction', () => {
		const classes = extractClassInfo(tsConfig);
		const counter = classes.find((c) => c.name === 'StaticCounter');

		expect(counter).toBeDefined();
		expect(
			counter!.methods.find((m) => m.name === 'increment')!.accessedFields
		).toEqual(['count']);
		expect(
			counter!.methods.find((m) => m.name === 'current')!.accessedFields
		).toEqual(['count']);
		expect(
			counter!.fields.find((f) => f.name === 'count')!.accessedBy.sort()
		).toEqual(['current', 'increment']);
	});

	it('counts static fields read through the class name during enhanced class extraction', async () => {
		const fileResults = await extractEnhancedClassInfo(tsConfig);
		const classes = fileResults.flatMap((result) => result.classes);
		const counter = classes.find((c) => c.name === 'StaticCounter');

		expect(counter).toBeDefined();
		expect(
			counter!.methods.find((m) => m.name === 'increment')!.accessedFields
		).toEqual(['count']);
		expect(
			counter!.methods.find((m) => m.name === 'current')!.accessedFields
		).toEqual(['count']);
	});

	it('calculates LCOM96b 0 for a static class that reads its field through the class name', async () => {
		const violations = await metrics(tsConfig)
			.lcom()
			.lcom96b()
			.shouldBeBelow(-1)
			.check();

		expect(violations).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					className: 'StaticCounter',
					metricName: 'LCOM96b',
					metricValue: 0,
				}),
			])
		);
	});
});
