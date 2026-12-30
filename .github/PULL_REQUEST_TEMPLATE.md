## Summary

<!-- What changed and why? -->

## Type of change

- [ ] Bug fix
- [ ] Merchant adapter / DOM parsing fix
- [ ] UI / accessibility polish
- [ ] New feature
- [ ] Documentation / tests

## Verification

- [ ] `python -m unittest discover -s tests -v`
- [ ] `node --test tests/test_ledger.mjs tests/test_services.mjs`
- [ ] `node --check` on modified extension JS files
- [ ] Manual check on affected page (specify **live-verified** vs **mock-tested**)

## Privacy & Safety Checklist

- [ ] No API keys, `.env` files, tokens, or personal order data committed
- [ ] No LLM-based money math (totals/fees remain deterministic integer paise)
- [ ] No fabricated prices, unverified URLs, or auto-clicking checkout buttons
- [ ] Docs updated if behavior, merchant status, or Sarvam integration status changed

## Screenshots (if UI changed)

<!-- Attach redacted light/dark screenshots if relevant -->
