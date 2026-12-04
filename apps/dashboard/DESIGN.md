# DESIGN.md — Vigil

Audit/receipt direction. Vigil is a verifier: it stamps verdicts. The UI behaves like
a signed audit document printed on black paper — flat, dense, unemotional.

## Tokens

| Token         | Value     | Use                          |
|---------------|-----------|------------------------------|
| `paper`       | `#F5F4F0` | primary text, ALLOW stamp    |
| `paper-dim`   | `#8A877F` | secondary text, labels       |
| `ink`         | `#050505` | page background              |
| `panel`       | `#0D0D0D` | cards/panels                 |
| `line`        | `#232320` | 1px borders, dividers        |
| `signal`      | `#FF4438` | red accent — BLOCK only      |
| `signal-dim`  | `#5A1815` | red tint surfaces (history)  |

## Type

- Display: Oswald (condensed) — wordmark, panel titles, verdict stamps. Uppercase, tracking-wide.
- Data/body: IBM Plex Mono — every number, address, label, receipt row.

## Shape & texture

- Radius 0 everywhere. No gradients, no glow, no blur, no mascots.
- Dividers: 1px `line`. Dotted leaders between receipt key/values.
- Verdict stamps: ALLOWED = paper outline; BLOCKED = solid red, ink text.

## Rules

1. Red is reserved for blocking/danger. Nothing else on the page is red.
2. Every price is monospace, right-aligned, USD-prefixed.
3. Coingecko attribution sits wherever their data renders (result receipt + footer).
