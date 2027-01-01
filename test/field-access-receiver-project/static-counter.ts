export class StaticCounter {
	static count = 0;

	static increment() {
		StaticCounter.count++;
	}

	static current() {
		return StaticCounter.count;
	}
}
