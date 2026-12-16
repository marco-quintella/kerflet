CREATE TABLE "users" (
  "id" INTEGER PRIMARY KEY,
  "email" MORTISE_TEXT NOT NULL,
  "name" MORTISE_TEXT NOT NULL,
  "createdAt" MORTISE_INT_TIME NOT NULL
);

CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");
