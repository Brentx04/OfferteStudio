-- Row level security. Admin = any authenticated user (single admin in phase 1).
-- The public quote page never reads tables from the browser: it goes through a
-- server route using the service role, scoped by public_token.

alter table public.company_settings enable row level security;
alter table public.components enable row level security;
alter table public.atoms enable row level security;
alter table public.clients enable row level security;
alter table public.requests enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_lines enable row level security;
alter table public.invoices enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'company_settings','components','atoms','clients','requests',
    'quotes','quote_lines','invoices','messages','notifications'
  ] loop
    execute format(
      'create policy "admin full access" on public.%I for all to authenticated using (true) with check (true)',
      t
    );
  end loop;
end $$;

-- lock down the helper RPC to signed-in users only
revoke execute on function public.create_component(text, text, text, jsonb) from public, anon;
grant execute on function public.create_component(text, text, text, jsonb) to authenticated;
