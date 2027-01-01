export class OtherObject {
	value = 0;

	a(other: { value: number }) {
		return other.value;
	}

	b(other: { value: number }) {
		return other.value + 1;
	}
}

export class OwnObject {
	value = 0;

	read() {
		return this.value;
	}
}
