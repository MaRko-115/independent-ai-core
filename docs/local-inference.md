# Local inference — step 1

## Scope

The first local inference layer is intentionally a **rule/intent provider**, not a neural language model. It supports a small set of exact/simple Arabic and English intents plus elementary arithmetic. It uses no downloaded model weights, no GPU, and no network.

## Routing

`LocalIntentProvider` is registered before remote providers. If it recognizes a request, it answers locally. If it does not recognize the request, it throws a retryable `ProviderError` so the existing router can try a configured remote provider. If no remote provider is configured, the API returns its existing no-provider response for unsupported prompts.

## Safe benchmark

Run:

```bash
npm run benchmark:local
```

The smoke test defaults to 2 warmups, 20 measured calls, a 2-second maximum duration, and an absolute cap of 100 calls. It reports latency percentiles, process CPU time, and heap/RSS snapshots. It does not intentionally create load, large allocations, or thermal stress.

## Limits and next steps

- This does not measure phone temperature or battery drain.
- CI validates logic and code, not performance on the user's phone.
- The current intent rules are not semantic understanding and should not be presented as a general-purpose offline chatbot.
- Next step after CI: run the benchmark on the target runtime, record a baseline, then add a small optional model adapter only after the baseline and device constraints are known.
