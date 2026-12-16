import tseslint from "typescript-eslint";

export default tseslint.config({
	files: ["**/*.ts"],
	languageOptions: {
		parser: tseslint.parser,
		parserOptions: { projectService: true },
	},
	plugins: { "@typescript-eslint": tseslint.plugin },
	rules: {
		"@typescript-eslint/no-floating-promises": "error",
		"@typescript-eslint/no-explicit-any": "error",
		"@typescript-eslint/ban-ts-comment": "error",
	},
});
