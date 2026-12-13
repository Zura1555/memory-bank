Integrate **$0.30 per online call as a conditional reservation—not a guaranteed bill ceiling**. The finished sourced Markdown section was delivered to `agent://SimpleModelFit`.

## Reservation arithmetic

For the current standard endpoint, tag **`openai`**:

| Component | Calculation | USD |
|---|---:|---:|
| Entire accepted input ceiling | 922,000 × $0.25/M | $0.230500 |
| Billed output, including reasoning | 16,384 × $0.75/M | $0.012288 |
| Subtotal | | $0.242788 |
| With 10% margin | × 1.10 | $0.2670668 |
| Upward cent rounding | | **$0.27** |
| Chosen upward dime rounding | | **$0.30** |

Integer accounting: **242,788 microUSD** subtotal → **267,067 microUSD** after upward-rounded margin → **300,000 microUSD** after upward dime rounding.

Therefore: **$0.60 assessment + review; $0.60 brief + review; $1.20 for four calls.** These are reserved inference credits, not measured consumption or total cash cost.

[Endpoint metadata](https://openrouter.ai/api/v1/models/openai/gpt-6-luna/endpoints), [OpenAI pricing](https://developers.openai.com/api/docs/pricing).

## What supports—and limits—the bound

- **Cache-write pricing is alternative, not additive.** Each input token uses the uncached, cached-read, or cache-write rate. Reserving every input token at the greatest applicable rate, **$0.25/M**, covers any mixture without assuming cache savings. [OpenAI cache billing](https://developers.openai.com/api/docs/guides/prompt-caching).
- **The financial bound is conditional:** one generation per admitted attempt; standard authorized route; billed input ≤922,000; billed output ≤16,384; unchanged prices; no separately charged tools/plugins/request/image fees or regional uplift. Credit-purchase fees remain separate. [Router FAQ](https://openrouter.ai/docs/faq), [pricing uplifts](https://developers.openai.com/api/docs/pricing).
- Request `max_tokens:16384`, reasoning effort `none`, strict structured output, and parameter enforcement. **Do not promise exact zero overshoot:** OpenRouter’s reasoning documentation illustrates `max_tokens:300` returning `completion_tokens:302`. The margin is prudence, not proof of bounded arbitrary deviations. [Reasoning accounting](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens).
- Current `only/order:["openai"]`, `allow_fallbacks:false`, and `service_tier:"default"` exclude flex/fast/Azure. Base-provider matching can admit future **non-tier variants**; refresh eligibility and fail closed on changes. Neither the dated endpoint GET nor canonical metadata proves immutable generation pinning. [Routing](https://openrouter.ai/docs/guides/routing/provider-selection), [service tiers](https://openrouter.ai/docs/guides/features/service-tiers).

## Reservation does not establish corpus fit

**922,000 + 16,384 = 938,384**, below the 1,050,000 context window; the independent **922,000 input ceiling still applies**. Lowering output does not increase that published input ceiling.

A full-window reservation removes the need for exact input counting **for this conditional financial calculation**, not for capacity validation. Bound payloads and establish complete-corpus fit before publication—including instructions, schema, references, request, overhead, and the prior draft in review calls. Provider context rejection must remain an explicit failure. No truncation, compression, summary substitution, or extra counter credential. [Luna limits](https://developers.openai.com/api/docs/models/gpt-6-luna), [compression behavior](https://openrouter.ai/docs/guides/features/message-transforms).

Apply the online calculation to complete audited textual/structured representations from the accepted offline processing route. Raw online images/files are **not silently covered**: image billing requires model-specific accounting; retrieved vision tables do not establish GPT-6 Luna’s multiplier. PDF processing can add OCR fees and drop surplus images. **Offline OCR/vision/extraction/index work and infrastructure require separate budgets.** [Vision billing](https://developers.openai.com/api/docs/guides/images-vision#calculating-costs), [PDF processing](https://openrouter.ai/docs/guides/overview/multimodal/pdfs).

## Accounting and remaining live gate

**[INFERENCE / proposed policy]** Reserve the entire submitted phase atomically in authoritative Neon/Postgres. Keep submitted reservations unavailable for reuse until owner reconciliation—even after cancellation, failed downstream stages, timeouts, ambiguous attempts, or seven-day content expiry.

Persist attempt identity and dispatched state before POST. Replays must not redispatch dispatched/unknown attempts. Disable automatic paid-call retries; any deliberately authorized new attempt needs a new reservation while retaining uncertain old liability. Workflow retries do not supply exactly-once provider billing. [Workflow defaults](https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/), [replay rules](https://developers.cloudflare.com/workflows/build/rules-of-workflows/). Usage/cost are post-call reconciliation data, not admission authorization. [Usage accounting](https://openrouter.ai/docs/cookbook/administration/usage-accounting).

**Pre-live gate:** owner spending authorization; funded account and approved privacy/route; current pricing and selected-path output/schema enforcement; complete-context and replay-accounting validation; measured quality and 90s/30s processing targets. No authenticated/model calls, files, installations, or tests were performed.