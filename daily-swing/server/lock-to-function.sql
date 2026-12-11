-- Run this only AFTER the post-score Edge Function is deployed (see SECURITY.md).
-- From now on a time can only reach the board through the function, which replays every swing first.
revoke execute on function public.post_score(uuid, text, jsonb) from anon, authenticated, public;
grant execute on function public.post_score(uuid, text, jsonb) to service_role;
grant select on public.rounds to service_role;
notify pgrst, 'reload schema';
