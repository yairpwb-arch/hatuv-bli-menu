-- Applied on the server on 13.12.2026 (with the partners' approval). Kept here as a record.
-- Internal functions (secrets, push trigger, table triggers) can no longer be called from outside.
revoke execute on function public.get_vault_secret(text) from public, anon, authenticated;
revoke execute on function public.trigger_push_notification(text) from public, anon, authenticated;
revoke execute on function public.bot_knowledge_enqueue(), public.bot_settings_keep_history(), public.handle_new_user(), public.mark_past_content_watched(), public.sync_current_weight(), public.workout_day_active_changed() from public, anon, authenticated;
grant execute on function public.get_vault_secret(text), public.trigger_push_notification(text) to service_role;
