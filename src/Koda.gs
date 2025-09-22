// touch deploy ci

# beruzzo-ops — repo scaffold (v2025-09-19.0 LATEST)

## Strukturа

```
beruzzo-ops/
  src/
    Koda.gs                     # prilepi LATEST iz canvasa
    CustomerPortalServer.gs     # prilepi LATEST iz canvasa
    CustomerPortal.html         # prilepi LATEST iz canvasa
  appsscript.json
  package.json
  README.md
  .clasp.json                   # auto-generira workflow iz Secrets
  .github/
    workflows/
      deploy.yml
```

---

## .github/workflows/deploy.yml

```yaml
name: Deploy to Apps Script

on:
  push:
    branches: [ "main" ]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: "20"

      - run: npm i -g @google/clasp

      # Ustvari .clasp.json iz secret-a SCRIPT_ID
      - name: Configure clasp
        run: |
          printf '{ "scriptId": "%s" }' "${{ secrets.SCRIPT_ID }}" > .clasp.json
          printf '%s' "${{ secrets.GOOGLE_SERVICE_ACCOUNT_JSON }}" > creds.json
          clasp login --creds creds.json

      - name: Push to Apps Script
        run: |
          clasp push -f
```

---

## appsscript.json

```json
{
  "timeZone": "Europe/Ljubljana",
  "dependencies": {
    "enabledAdvancedServices": [
      { "userSymbol": "Drive",  "serviceId": "drive",  "version": "v3" },
      { "userSymbol": "Script", "serviceId": "script", "version": "v1" }
    ]
  },
  "exceptionLogging": "STACKDRIVER",
  "oauthScopes": [
    "https://www.googleapis.com/auth/script.container.ui",
    "https://www.googleapis.com/auth/script.external_request",
    "https://www.googleapis.com/auth/script.projects",
    "https://www.googleapis.com/auth/script.scriptapp",
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive"
  ]
}
```

---

## package.json

```json
{
  "name": "beruzzo-ops",
  "private": true,
  "scripts": {
    "deploy": "clasp push -f",
    "pull": "clasp pull",
    "login": "clasp login --creds creds.json"
  },
  "devDependencies": {
    "@google/clasp": "^2.4.2"
  }
}
```

---

## README.md

```md
# Beruzzo Ops (Sheets)

Centralni repo za tri ključne datoteke:
- `src/Koda.gs`
- `src/CustomerPortalServer.gs`
- `src/CustomerPortal.html`

## Priprava
1. Ustvari **service account** v Google Cloud Console.
2. Enable: **Apps Script API** in **Drive API**.
3. V Apps Script (production projekt) **Share** → dodaj service-account email kot **Editor**.
4. V GitHub **Settings → Secrets → Actions** dodaj:
   - `SCRIPT_ID` = ID production Apps Script projekta
   - `GOOGLE_SERVICE_ACCOUNT_JSON` = vsebina JSON ključa service accounta

## Deploy
- `git push` na `main` → GitHub Action požene `clasp push` in objavi kodo v Apps Script projekt.

## Lokalno
- `npm i -g @google/clasp`
- `printf '<json>' > creds.json && npm run login`
- `npm run deploy`

```

---

## .clasp.json (auto)

> Tega ne hranimo statično – workflow ga ustvari iz Secret `SCRIPT_ID`.
> Format:

```json
{ "scriptId": "<YOUR_SCRIPT_ID>" }
```

---

## Opombe

* Repo hrani **edini vir resnice**; canvas LATEST samo potrjuje vsebino. Po potrditvi se **src/** vedno uskladi z canvasom.
* Časovno označevanje sprememb je v commitih + opcijsko v `CHANGELOG.md`.
* Dodatno lahko vključimo `release-please` za samodejni CHANGELOG in GitHub Releases.
