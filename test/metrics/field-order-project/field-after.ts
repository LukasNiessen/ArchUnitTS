export class FieldAfter {
	get() {
		return this.count;
	}

	inc() {
		this.count++;
	}

	count = 0;
}
