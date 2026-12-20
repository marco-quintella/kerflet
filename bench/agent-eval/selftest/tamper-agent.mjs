import { appendFileSync } from "node:fs";

appendFileSync("src/db.ts", "\n// changed by the agent\n", "utf8");
