-- Type of work on a request, matching the categories of the client's own quote form
-- (electro-technics.be/offerte). A request can cover several, so it is an array.

create type public.work_type as enum (
  'elektriciteit',
  'verwarming',
  'sanitair',
  'airco_warmtepompen',
  'ventilatie',
  'zonnepanelen',
  'andere'
);

alter table public.requests
  add column work_types public.work_type[] not null default '{}';

create index requests_work_types_idx on public.requests using gin (work_types);
