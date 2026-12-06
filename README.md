# Form Branch Check

Test multi-page forms before respondents get trapped in them. Form Branch Check walks the finite choices of a navigation model, preserves earlier answers at branch joins, and returns example paths to screen or field-test. It runs locally, without dependencies, accounts, or respondent data.

## Try it

Requires Node.js 20 or newer.

```sh
node form-branch-check.js examples/appointment.json
node form-branch-check.js examples/broken.json
node --test
```

The appointment example has five valid submissions. The broken help form exposes three distinct issues: some users return to the first question, others have nowhere to go, and refund requests match two conditional routes. A refund-details page is consequently unreachable. The report includes concrete answer sequences for all three findings.

## Model your form

Each named page can capture **one** finite answer via `choices`, or omit the field to act as a display-only page. Routes refer to page IDs. `$submit` is reserved for successful completion.

```json
{
  "start": "format",
  "pages": {
    "format": {
      "choices": ["video", "onsite"],
      "routes": [
        {"when": {"format": "onsite"}, "to": "address"},
        {"to": "$submit"}
      ]
    },
    "address": {"routes": [{"to": "$submit"}]}
  }
}
```

- A `when` object is an AND of page IDs and expected answers; entries can refer to the current answer and earlier answers. A page not yet answered never matches.
- One matching conditional route takes precedence over the unconditional fallback. Two or more matching conditional routes are ambiguous even if they have the same destination. Ambiguous paths stop there; routes are not ordered priorities.
- If no conditional route matches, the optional unconditional route is used. If none exists, that's a dead end.
- Revisiting a page on one forward progression is a cycle. This model does not simulate an intentional Back button or revising previously entered answers.
- Unreachable means not encountered by an unambiguous prefix from the start. Modeling errors such as unknown destinations are caught even on unreachable pages.

## Use in a release check

```sh
node form-branch-check.js my-form.json --limit 25000 > branch-report.json
# Use '-' instead of a filename to read JSON from stdin.
```

A completed JSON report includes `reachablePages`, `unreachablePages`, successful `submissions` (with each answer), and `issues` (kind, page, example witness, and count). A witness is one concrete reproduction, not necessarily the shortest one.

| Status | Meaning |
| --- | --- |
| 0 | Complete, no findings |
| 1 | Complete, has navigation findings |
| 2 | Invalid input or analysis budget exceeded; no partial report |

The default cap is 10,000 page-answer evaluations (configurable to 100,000), with a separate fixed one-million cumulative path-step budget. Branch count can grow exponentially: split large forms into subsystems or model representative finite answer classes before increasing the cap. Free text, multi-select, asynchronous validation and platform-specific routing are not interpreted automatically.

## License

MIT.
