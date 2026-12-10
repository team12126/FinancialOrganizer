-- Newer Supabase projects don't auto-grant table access to API roles.
-- Signed-in users get table privileges; Row Level Security (0001) still decides which rows and actions are allowed.
-- Signed-out visitors (anon) get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.my_role(), public.is_staff(), public.is_mentor() to authenticated;
