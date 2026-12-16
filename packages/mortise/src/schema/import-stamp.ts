let importCounter = 0;

export function nextImportStamp(): number {
	importCounter += 1;
	return importCounter;
}
