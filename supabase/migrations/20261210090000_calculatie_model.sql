-- Uitbreiding 9 december 2026: model volgens de werkwijze van Electro Technics.
-- Meetstaat-import, atomen met kostprijs en arbeid, geneste componenten, leveranciersartikelen,
-- marges per categorie, interne en externe lijnen, offerteversies, dossierdocumenten,
-- projecten, vorderingsstaten en facturen met lijnen. Alles additief: bestaande flows blijven werken.

-- ---------- leveranciers en leveranciersartikelen ----------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,            -- bv. CEBEO
  name text not null,
  adapter text not null default 'import' check (adapter in ('import', 'cebeo')),
  created_at timestamptz not null default now()
);

create table public.supplier_articles (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  article_number text not null,
  description text not null,
  manufacturer text,
  unit text not null default 'st',
  price numeric(12,4) not null check (price >= 0),   -- netto-inkoopprijs (testdata: verzonnen)
  price_date date not null default current_date,
  source text not null default 'import' check (source in ('import', 'demo', 'cebeo')),
  updated_at timestamptz not null default now(),
  unique (supplier_id, article_number)
);
create index supplier_articles_search_idx on public.supplier_articles using gin (to_tsvector('simple', article_number || ' ' || description));

-- ---------- atomen: kostprijs, categorie, fabrikant, leverancier ----------
create type public.cost_category as enum ('materiaal', 'arbeid', 'onderaanneming', 'materieel');

alter table public.atoms
  add column category public.cost_category not null default 'materiaal',
  add column unit text not null default 'st',
  add column manufacturer text,
  add column supplier_id uuid references public.suppliers(id) on delete set null,
  add column supplier_article_id uuid references public.supplier_articles(id) on delete set null;
-- atoms.unit_price is vanaf nu de eigen kostprijs per eenheid. Voor een arbeidsatoom is quantity
-- het aantal uren; zonder eigen prijs geldt het uurtarief uit company_settings.
comment on column public.atoms.unit_price is 'Eigen kostprijs per eenheid. Overschreven door de prijs van supplier_article_id als die gezet is.';
create index atoms_supplier_article_idx on public.atoms(supplier_article_id);

-- ---------- componenten: groep en nesting (max. twee niveaus) ----------
alter table public.components
  add column catalog_group text check (catalog_group in ('appartementen', 'industrie'));

create table public.component_children (
  parent_id uuid not null references public.components(id) on delete cascade,
  child_id uuid not null references public.components(id) on delete restrict,
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  position int not null default 0,
  primary key (parent_id, child_id),
  check (parent_id <> child_id)
);
create index component_children_child_idx on public.component_children(child_id);

-- Een component met subcomponenten mag zelf geen subcomponent zijn, en omgekeerd:
-- zo blijft de boom maximaal twee niveaus diep.
create function public.check_component_depth() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.component_children where child_id = new.parent_id) then
    raise exception 'Een subcomponent kan zelf geen componenten bevatten (maximaal twee niveaus).';
  end if;
  if exists (select 1 from public.component_children where parent_id = new.child_id) then
    raise exception 'Een component met eigen subcomponenten kan geen subcomponent worden (maximaal twee niveaus).';
  end if;
  return new;
end $$;
create trigger component_children_depth before insert or update on public.component_children
  for each row execute function public.check_component_depth();

-- ---------- marges en uurtarief ----------
alter table public.company_settings
  add column labor_rate numeric(10,2) not null default 42.00,          -- kostprijs per arbeidsuur (verzonnen)
  add column margin_materiaal numeric(5,2) not null default 25.00,     -- marges in % (verzonnen testwaarden)
  add column margin_arbeid numeric(5,2) not null default 35.00,
  add column margin_onderaanneming numeric(5,2) not null default 10.00,
  add column margin_materieel numeric(5,2) not null default 15.00;

-- ---------- projecten ----------
create sequence public.project_number_seq start 1;
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique default nextval('public.project_number_seq'),
  request_id uuid not null references public.requests(id) on delete restrict,
  name text not null,
  status text not null default 'lopend' check (status in ('lopend', 'opgeleverd', 'afgesloten')),
  created_at timestamptz not null default now()
);
create index projects_request_idx on public.projects(request_id);

-- ---------- offertes: versies, soort, project, marges, afronding ----------
alter table public.quotes
  add column version int not null default 1,
  add column previous_version_id uuid references public.quotes(id) on delete set null,
  add column kind text not null default 'basis' check (kind in ('basis', 'meerwerk')),
  add column project_id uuid references public.projects(id) on delete set null,
  add column created_by uuid references auth.users(id) on delete set null,
  add column margin_materiaal numeric(5,2),
  add column margin_arbeid numeric(5,2),
  add column margin_onderaanneming numeric(5,2),
  add column margin_materieel numeric(5,2),
  add column total_excl_vat numeric(14,2),        -- snapshot bij verzending, afgerond
  add column rounding numeric(6,2);                -- afrondingsverschil bij verzending
create index quotes_project_idx on public.quotes(project_id);

alter table public.projects
  add column base_quote_id uuid references public.quotes(id) on delete set null;

-- ---------- dossierdocumenten (Supabase Storage) ----------
create table public.request_documents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  kind text not null default 'ander' check (kind in ('lastenboek', 'meetstaat', 'plan', 'eendraadschema', 'leveranciersofferte', 'ander')),
  file_name text not null,
  storage_path text not null unique,
  size_bytes bigint,
  content_type text,
  uploaded_at timestamptz not null default now()
);
create index request_documents_request_idx on public.request_documents(request_id);

-- ---------- meetstaat-imports ----------
create table public.meetstaat_imports (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  document_id uuid references public.request_documents(id) on delete set null,
  file_name text not null,
  sheet_name text,
  mapping jsonb not null,
  line_count int not null default 0,
  created_at timestamptz not null default now()
);
create index meetstaat_imports_quote_idx on public.meetstaat_imports(quote_id);

-- ---------- offertelijnen: meetstaat, hiërarchie, prijsbron, intern/extern ----------
create type public.line_type as enum ('titel', 'tekst', 'open', 'component', 'leveranciersartikel', 'vrije_prijs');
create type public.price_request_status as enum ('te_vragen', 'gevraagd', 'ontvangen');

alter table public.quote_lines
  alter column quantity drop not null,
  alter column unit_price drop not null,
  drop constraint if exists quote_lines_quantity_check,
  drop constraint if exists quote_lines_unit_price_check;
alter table public.quote_lines
  add constraint quote_lines_quantity_check check (quantity is null or quantity >= 0),
  add constraint quote_lines_unit_price_check check (unit_price is null or unit_price >= 0),
  add column line_type public.line_type not null default 'component',
  add column parent_line_id uuid references public.quote_lines(id) on delete cascade,
  add column depth int not null default 0,
  add column position_code text,                 -- postnummer, eigen of van de bovenliggende post
  add column own_position boolean not null default true,
  add column unit text,
  add column meetcode text,                      -- aard van de opmeting: FH, VH, PM, G.P.
  add column source_row int,
  add column import_id uuid references public.meetstaat_imports(id) on delete set null,
  add column supplier_article_id uuid references public.supplier_articles(id) on delete set null,
  add column sourcing text not null default 'intern' check (sourcing in ('intern', 'extern')),
  add column external_supplier text,
  add column price_request_status public.price_request_status,
  add column external_amount numeric(14,2),      -- ontvangen offertebedrag (totaal voor de lijn)
  add column external_document_id uuid references public.request_documents(id) on delete set null,
  add column cost_materiaal numeric(14,4) not null default 0,   -- kostprijs per eenheid per categorie
  add column cost_arbeid numeric(14,4) not null default 0,
  add column cost_onderaanneming numeric(14,4) not null default 0,
  add column cost_materieel numeric(14,4) not null default 0,
  add column labor_hours numeric(10,3) not null default 0;      -- uren per eenheid
create index quote_lines_parent_idx on public.quote_lines(parent_line_id);
create index quote_lines_supplier_article_idx on public.quote_lines(supplier_article_id);
create index quote_lines_import_idx on public.quote_lines(import_id);

-- ---------- vorderingsstaten ----------
create table public.progress_statements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  number int not null,                           -- volgnummer per project
  kind text not null default 'meetstaat' check (kind in ('meetstaat', 'meerwerk')),
  period date not null,                          -- eerste dag van de maand
  status text not null default 'concept' check (status in ('concept', 'ingediend', 'goedgekeurd', 'afgekeurd')),
  public_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  submitted_at timestamptz,
  approved_at timestamptz,
  approval_method text check (approval_method in ('browserlink', 'upload')),
  approval_document_id uuid references public.request_documents(id) on delete set null,
  approval_note text,
  created_at timestamptz not null default now(),
  unique (project_id, kind, number)
);

create table public.progress_lines (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.progress_statements(id) on delete cascade,
  quote_line_id uuid references public.quote_lines(id) on delete set null,
  position int not null default 0,
  position_code text,
  description text not null,
  unit text,
  planned_qty numeric(14,3) not null default 0,
  unit_price numeric(14,4) not null default 0,
  previous_qty numeric(14,3) not null default 0,  -- cumul van de vorige staten
  current_qty numeric(14,3) not null default 0    -- deze periode
);
create index progress_lines_statement_idx on public.progress_lines(statement_id);

-- ---------- facturen: ook uit een vorderingsstaat, met lijnen ----------
alter table public.invoices
  alter column quote_id drop not null,
  add column kind text not null default 'voorschot' check (kind in ('voorschot', 'vordering')),
  add column project_id uuid references public.projects(id) on delete set null,
  add column progress_statement_id uuid unique references public.progress_statements(id) on delete restrict,
  add column paid_at timestamptz;

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  position int not null default 0,
  description text not null,
  quantity numeric(14,3),
  unit text,
  unit_price numeric(14,4),
  amount numeric(14,2) not null
);
create index invoice_lines_invoice_idx on public.invoice_lines(invoice_id);

-- ---------- technische fiches: enkel het datamodel (buiten scope) ----------
create table public.technical_sheets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  position_code text,
  version int not null default 1,
  status text not null default 'concept' check (status in ('concept', 'ingediend', 'goedgekeurd', 'geweigerd')),
  cover_document_id uuid references public.request_documents(id) on delete set null,
  datasheet_document_id uuid references public.request_documents(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- RLS en grants voor de nieuwe tabellen ----------
do $$
declare t text;
begin
  foreach t in array array[
    'suppliers','supplier_articles','component_children','projects','request_documents',
    'meetstaat_imports','progress_statements','progress_lines','invoice_lines','technical_sheets'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "admin full access" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;
grant usage, select on sequence public.project_number_seq to authenticated, service_role;

-- ---------- Storage-bucket voor dossierdocumenten ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('dossiers', 'dossiers', false, 52428800)   -- 50 MB, de limiet van het gratis plan
on conflict (id) do nothing;

create policy "admin dossiers read" on storage.objects for select to authenticated using (bucket_id = 'dossiers');
create policy "admin dossiers write" on storage.objects for insert to authenticated with check (bucket_id = 'dossiers');
create policy "admin dossiers update" on storage.objects for update to authenticated using (bucket_id = 'dossiers');
create policy "admin dossiers delete" on storage.objects for delete to authenticated using (bucket_id = 'dossiers');

-- ---------- Cebeo als eerste leverancier ----------
insert into public.suppliers (code, name, adapter) values ('CEBEO', 'Cebeo', 'cebeo')
on conflict (code) do nothing;
