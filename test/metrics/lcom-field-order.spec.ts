import path from 'path';
import { metrics } from '../../src/metrics';

describe('LCOM96b field declaration order', () => {
	const fieldOrderTsConfig = path.join(
		__dirname,
		'field-order-project',
		'tsconfig.json'
	);

	it('should treat fields declared after methods as cohesive', async () => {
		const violations = await metrics(fieldOrderTsConfig)
			.lcom()
			.lcom96b()
			.shouldBeBelow(-1)
			.check();

		expect(violations).toEqual([
			expect.objectContaining({
				className: 'FieldAfter',
				metricName: 'LCOM96b',
				metricValue: 0,
			}),
		]);
	});
});
