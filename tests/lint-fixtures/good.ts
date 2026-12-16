async function compute(): Promise<number> {
	return 1;
}

export async function run(): Promise<void> {
	const value = await compute();
	void value;
}
