export class OpQueue {
	private tail: Promise<void> = Promise.resolve();

	run<T>(task: () => Promise<T>): Promise<T> {
		const invoke = (): Promise<T> => task();
		const result = this.tail.then(invoke, invoke);
		this.tail = result.then(
			() => undefined,
			() => undefined,
		);
		return result;
	}
}
