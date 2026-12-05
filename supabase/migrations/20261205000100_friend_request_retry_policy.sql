-- Let the original sender retry a previously declined request.
drop policy if exists friend_requests_recipient_respond on public.friend_requests;
create policy friend_requests_recipient_respond on public.friend_requests
  for update to authenticated
  using (
    ((select auth.uid()) = recipient_id and status = 'pending')
    or ((select auth.uid()) = sender_id and status = 'declined')
  )
  with check (
    ((select auth.uid()) = recipient_id and status in ('accepted', 'declined'))
    or ((select auth.uid()) = sender_id and status = 'pending')
  );
