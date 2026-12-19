import { defineConfig } from "kerflet/config";

export default defineConfig({
	schema: "./src/db/schema.ts",
	database: "./data/app.db",
	migrations: "./migrations",
	dialect: "sqlite",
});
