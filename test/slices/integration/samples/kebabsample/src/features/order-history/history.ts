import { formatMoney } from '../../shared/format';

export class OrderHistory {
	render(): string {
		return formatMoney(3);
	}
}
