-- Every LLM feature now uses llm_settings.model.
ALTER TABLE "llm_settings" DROP COLUMN "ask_model";
ALTER TABLE "llm_settings" DROP COLUMN "ask_model_context_window";
ALTER TABLE "llm_settings" DROP COLUMN "ask_context_window_limit";
