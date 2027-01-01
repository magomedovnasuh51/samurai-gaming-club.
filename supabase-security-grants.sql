-- Restrict SECURITY DEFINER functions to their intended callers.
-- Internal trigger and cron functions are not exposed as client RPCs.
revoke all on function public.admin_confirm_booking(uuid) from public, anon;
revoke all on function public.mark_booking_arrived(uuid) from public, anon;
revoke all on function public.admin_update_booking_status(uuid,text) from public, anon;
revoke all on function public.admin_set_pc_status(text,text) from public, anon;
revoke all on function public.admin_update_food_order(uuid,text) from public, anon;
revoke all on function public.place_food_order(jsonb,text) from public, anon;

revoke all on function public.expire_confirmed_bookings() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.sync_pc_status() from public, anon, authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

grant execute on function public.admin_confirm_booking(uuid) to authenticated;
grant execute on function public.mark_booking_arrived(uuid) to authenticated;
grant execute on function public.admin_update_booking_status(uuid,text) to authenticated;
grant execute on function public.admin_set_pc_status(text,text) to authenticated;
grant execute on function public.admin_update_food_order(uuid,text) to authenticated;
grant execute on function public.place_food_order(jsonb,text) to authenticated;
