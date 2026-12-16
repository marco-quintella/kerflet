# Mortise verification features

Each file lists what the feature is, how a user reaches it, how to drive it
with the built CLI and client, and what observable end state proves it works.
Use `scripts/new-project.sh` to get an isolated project before driving anything
that writes.

| Feature | File | Surface |
| --- | --- | --- |
| Schema to migrations | [schema-migrations.md](schema-migrations.md) | CLI `migrate create`, `migrate apply`, `migrate status` |
| Check gate and fixes | [check-gate.md](check-gate.md) | CLI `check`, `check --offline`, `check --json` |
| Client CRUD, relations, transactions | [client-crud.md](client-crud.md) | Library `mortise-orm` |
| CLI contract and doctor | [cli-contract.md](cli-contract.md) | CLI exit codes, `--json` envelope, `doctor` |
