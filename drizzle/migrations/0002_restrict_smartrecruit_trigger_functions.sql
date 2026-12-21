-- Trigger functions run through their triggers and must not be callable as public RPCs.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_admin_managed_fields() from public, anon, authenticated;
grant execute on function public.handle_new_user() to service_role;
grant execute on function public.protect_admin_managed_fields() to service_role;
