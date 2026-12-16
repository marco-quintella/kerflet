CREATE TABLE "users" (
  "id" INTEGER PRIMARY KEY,
  "email" KERFLET_TEXT NOT NULL,
  "name" KERFLET_TEXT NOT NULL,
  "createdAt" KERFLET_INT_TIME NOT NULL
);

CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");
