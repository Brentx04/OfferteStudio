-- Offertestudio: initial schema (phase 1, test data)

create type public.pipeline_status as enum (
  'nieuwe_aanvraag',
  'te_contacteren',
  'gecontacteerd',
  'offerte_op_te_maken',
  'offerte_opgemaakt_niet_verstuurd',
  'offerte_verstuurd',
  'wachten',
  'goedgekeurd',
  'afgekeurd'
);

create type public.quote_status as enum (
  'draft', 'sent', 'approved', 'rejected', 'revision_requested'
);

create type public.message_type as enum ('question', 'rejection', 'revision_request');

create sequence public.quote_number_seq start 1;
create sequence public.invoice_number_seq start 1;

-- helper: keep updated_at fresh
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- company settings (single row): branding and company details
create table public.company_settings (
  id boolean primary key default true check (id),
  name text not null,
  address text,
  postal_code text,
  city text,
  vat_number text,
  email text,
  phone text,
  logo_url text,
  accent_color text not null default '#ef4444',
  default_vat_rate numeric(5,2) not null default 21.00,
  quote_validity_days int not null default 30,
  updated_at timestamptz not null default now()
);

-- inventory: components and their atoms
create table public.components (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  category text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- atoms never exist on their own: component_id is required, cascade on delete
create table public.atoms (
  id uuid primary key default gen_random_uuid(),
  component_id uuid not null references public.components(id) on delete cascade,
  name text not null,
  sku text,
  unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index atoms_component_id_idx on public.atoms(component_id);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  address text,
  vat_number text,
  created_at timestamptz not null default now()
);

-- pipeline card
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  title text not null,
  notes text,
  status public.pipeline_status not null default 'nieuwe_aanvraag',
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index requests_status_position_idx on public.requests(status, position);
create index requests_client_id_idx on public.requests(client_id);

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  number bigint not null unique default nextval('public.quote_number_seq'),
  status public.quote_status not null default 'draft',
  vat_rate numeric(5,2) not null default 21.00,
  intro_text text,
  terms_text text,
  -- editable document content (blocks) for the quote layout
  document jsonb not null default '{}'::jsonb,
  -- unguessable token for the public client page /q/[token]
  public_token text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  valid_until date,
  sent_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quotes_request_id_idx on public.quotes(request_id);

-- prices are snapshotted so later inventory changes do not alter sent quotes
create table public.quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  component_id uuid references public.components(id) on delete set null,
  name text not null,
  description text,
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  atoms_snapshot jsonb not null default '[]'::jsonb,
  position int not null default 0
);
create index quote_lines_quote_id_idx on public.quote_lines(quote_id);
create index quote_lines_component_id_idx on public.quote_lines(component_id);

-- one invoice per quote: approving twice cannot create two invoices
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null unique references public.quotes(id) on delete restrict,
  number bigint not null unique default nextval('public.invoice_number_seq'),
  percentage numeric(5,2) not null default 10.00,
  amount_excl_vat numeric(12,2) not null,
  vat_rate numeric(5,2) not null,
  document jsonb not null default '{}'::jsonb,
  status text not null default 'created' check (status in ('created','sent','paid')),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  type public.message_type not null,
  body text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index messages_quote_id_idx on public.messages(quote_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  title text not null,
  request_id uuid references public.requests(id) on delete cascade,
  quote_id uuid references public.quotes(id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_request_id_idx on public.notifications(request_id);
create index notifications_quote_id_idx on public.notifications(quote_id);

create trigger components_updated_at before update on public.components
  for each row execute function public.set_updated_at();
create trigger requests_updated_at before update on public.requests
  for each row execute function public.set_updated_at();
create trigger quotes_updated_at before update on public.quotes
  for each row execute function public.set_updated_at();
create trigger company_settings_updated_at before update on public.company_settings
  for each row execute function public.set_updated_at();

-- create a component and its atoms in one transaction
create function public.create_component(
  p_name text,
  p_description text,
  p_category text,
  p_atoms jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_atoms is null or jsonb_typeof(p_atoms) <> 'array' or jsonb_array_length(p_atoms) = 0 then
    raise exception 'A component needs at least one atom';
  end if;

  insert into public.components (name, description, category)
  values (p_name, p_description, p_category)
  returning id into v_id;

  insert into public.atoms (component_id, name, sku, unit_price, quantity, position)
  select v_id,
         a->>'name',
         a->>'sku',
         coalesce((a->>'unit_price')::numeric, 0),
         coalesce((a->>'quantity')::numeric, 1),
         (ord - 1)::int
  from jsonb_array_elements(p_atoms) with ordinality as t(a, ord);

  return v_id;
end $$;
