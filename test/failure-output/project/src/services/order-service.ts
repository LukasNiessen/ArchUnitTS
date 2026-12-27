export class OrderService {
	private orders: string[] = [];
	private audit: string[] = [];

	add(order: string): void {
		this.orders.push(order);
	}

	log(entry: string): void {
		this.audit.push(entry);
	}
}
