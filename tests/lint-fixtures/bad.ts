async function fetchCount(): Promise<number> {
	return 1;
}

export function bad(): void {
	fetchCount();
	const value: any = 1;
	// @ts-ignore
	void value;
}
