# LLM context limits

Set the context limit in **Settings → Language model**. Leave it empty for automatic sizing. Every LLM feature (summaries, translations, briefings and Ask) uses the same model and limit.

When troubleshooting a local provider, check its loaded context size. If lowering the limit makes a pending translation batch too large to resume, restore the previous limit and retry.
