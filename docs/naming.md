# Naming

Date: 2026-12-16 (checks run at 2026-12-16T03:47Z).

The product in one sentence: an agent-friendly TypeScript ORM for codebases written by AI, where the schema is the single source and schema drift fails loudly at the earliest gate. The name and the mark borrow one metaphor from joinery. A kerf is the cut a saw makes; a kerflet is the small, exact cut that makes two parts meet flush, and a cut off the line fails at the joint.

## Method

1. Built 23 candidates in three buckets: joinery and woodworking words (Mortise, Treenail, Rabett, Chiselo, Dovelan, Kerflet), Portuguese-origin words and coined roots (Goivra, Cavilok, Encaix, Formelo, Sovela, Escopro, Dovelira, Sprocca), and coined Latin or English roots (Junctile, Juncto, Velmora, Tenaro, Trevilo, Plumbra, Brimsal, Quilbra, Yorlit).
2. Ran the availability matrix on each with `naming-and-brand-identity/scripts/check-name.py`, which probes GitHub account, npm registry, PyPI, Docker Hub, RDAP for `.com`, `.dev`, `.io`, and GitHub repository search by name and by description/readme.
3. Web searched the exact quoted name, and the exact name with `ORM database`, before committing.
4. Rejected every candidate with a hit in the category, a taken registry name, a taken matching domain, or trademark/name collision.

## Winner: Kerflet

| Axis | Result | Evidence (2026-12-16T03:47Z) |
| --- | --- | --- |
| GitHub account `kerflet` | free | `GET https://api.github.com/users/kerflet` returned `404` |
| GitHub repos named kerflet | 0 | `search/repositories?q=kerflet+in:name` -> `total_count: 0` |
| GitHub repos mentioning kerflet | 0 | `search/repositories?q=kerflet+in:description,readme` -> `total_count: 0` |
| npm package `kerflet` | free | `npm view kerflet version` -> `E404 Not Found`; registry status `404` |
| PyPI project `kerflet` | free | `https://pypi.org/pypi/kerflet/json` -> `404` |
| Docker Hub user `kerflet` | free | `https://hub.docker.com/v2/users/kerflet` -> `404` |
| `kerflet.com` | unregistered | RDAP -> `404` |
| `kerflet.dev` | unregistered | RDAP -> `404` |
| `kerflet.io` | unregistered | RDAP -> `404` |
| Web search exact `"Kerflet"` | 0 results | search returned an empty result list |
| Web search `kerflet ORM database` | no Kerflet product | results were generic ORM articles, none naming Kerflet |

Matrix command and raw line:

```console
# Run check-name.py from the naming-and-brand-identity skill directory.
# Git Bash on Windows needs a native path for python3; adjust for another OS/profile.
NAMING_SKILL="$HOME/AppData/Local/hermes/skills/creative/naming-and-brand-identity"
if command -v cygpath >/dev/null 2>&1; then
  CHECK_NAME="$(cygpath -w "$NAMING_SKILL/scripts/check-name.py")"
else
  CHECK_NAME="$NAMING_SKILL/scripts/check-name.py"
fi
GITHUB_TOKEN="$(gh auth token)" python3 "$CHECK_NAME" kerflet
kerflet | gh_user=404 npm=404 pypi=404 docker=404 | .com=404 .dev=404 .io=404 | gh_repos=0| | gh_desc=0|
```

After publication the same search returns this repository itself, as expected.

`check-name.py` comes from the `naming-and-brand-identity` skill; the full path on this machine is in Reproduce below.

`kerflet` is 7 lowercase ASCII letters, two syllables, same length as the previous wordmark, so the existing lockup geometry still fits.

## Context: why Mortise was rejected

The first name, Mortise, is a joinery term, but it is already in broad use:

| Axis | Result |
| --- | --- |
| GitHub repos named mortise | 143 |
| GitHub repos mentioning mortise | 663 |
| npm `mortise-orm` | free, but the name `Mortise` itself is common |
| Category | multiple existing projects use the word, including `mortise` ORM/GraphQL tooling |

## Rejected candidates

| Candidate | Why rejected |
| --- | --- |
| Mortise | 143 repos by name, 663 by description/readme; user asked for an original name |
| Cavilok | CaviLock is a registered trademark for door locks by Cavity Sliders; also an older dictionary form of crowbar |
| Goivra | surname listing and close product spellings Givra and Govra in web results |
| Encaix | 148 repos, `.com` taken |
| Formelo | npm name taken, 48 repos |
| Dovelan | Doveland projects and account taken |
| Tenaro | 10 repos, Docker Hub account taken |
| Trevilo | 4 repos, Docker Hub account taken |
| Velmora | 560 repos, npm and Docker Hub names taken |
| Plumbra | 4 repos, `.com` taken |
| Chiselo | 10 repos |
| Quilbra | 1 repo `quilbrastix-sdk` |
| Escopro | 2 repos using the root `escoprol` |
| Sovela | 19 repos, `.com` and Docker Hub taken |
| Treenail | npm name taken, 5 repos |
| Rabett | 5 repos plus name-search noise |
| Junctile | clean registries, but `.com` did not answer and the name reads as "junk tile" |
| Juncto | 13 repos, `.dev` taken |
| Dovelira | `.com` registered, clothing embroidery results |
| Brimsal | returns only name-generator and surname-list noise; no product, but low brand signal |
| Sprocca | surname and Italian place names in web results; usable fallback, weaker than Kerflet |
| Yorlit | GitHub account taken |

## Limits of this proof

This proves no use was found on the checked axes on 2026-12-16: GitHub accounts, repositories by name and by description/readme, npm, PyPI, Docker Hub, RDAP for `.com`, `.dev`, `.io`, and web search. It is not a legal trademark clearance. No INPI or USPTO class 9 or 42 search was run. Run one before any commercial launch or paid support offering.

## Reproduce

```console
# Path varies by OS and Hermes profile; this is the one on this Windows machine.
NAMING_SKILL="$HOME/AppData/Local/hermes/skills/creative/naming-and-brand-identity"
if command -v cygpath >/dev/null 2>&1; then
  CHECK_NAME="$(cygpath -w "$NAMING_SKILL/scripts/check-name.py")"
else
  CHECK_NAME="$NAMING_SKILL/scripts/check-name.py"
fi
test -f "$CHECK_NAME"
GITHUB_TOKEN="$(gh auth token)" python3 "$CHECK_NAME" kerflet
npm view kerflet version
curl -s -o /dev/null -w "%{http_code}\n" https://api.github.com/users/kerflet
for tld in com dev io; do curl -sL -o /dev/null -w "kerflet.$tld=%{http_code}\n" "https://rdap.org/domain/kerflet.$tld"; done
```

## Next

The identity story, pronunciation, tagline, voice, palette, and mark are in [docs/identity.md](identity.md).
