import { OrderHistory } from '../order-history/history';
import { formatMoney } from '../../shared/format';

export class ProfileView {
	render(): string {
		return new OrderHistory().render() + formatMoney(0);
	}
}
