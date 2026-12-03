-- The support message policy checks the parent owner explicitly.
-- The parent policy still limits this column to the authenticated student.
grant select(user_id) on public.support_tickets to authenticated;
