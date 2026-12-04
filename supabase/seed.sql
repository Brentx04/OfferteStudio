-- Test data (phase 1). Fictional company details.
insert into public.company_settings (name, address, postal_code, city, vat_number, email, phone, accent_color)
values ('Electro Technics', 'Voorbeeldstraat 12', '3500', 'Hasselt', 'BE 0123.456.789',
        'info@electrotechnics.example', '+32 11 00 00 00', '#ef4444')
on conflict (id) do nothing;

with c as (
  insert into public.components (name, description, category) values
    ('Stopcontact enkelvoudig', 'Opbouw- of inbouwstopcontact met randaarde', 'Schakelmateriaal'),
    ('Schakelaar enkelpolig', 'Enkelpolige lichtschakelaar', 'Schakelmateriaal'),
    ('Dubbel stopcontact', 'Dubbel stopcontact met randaarde', 'Schakelmateriaal')
  returning id, name
)
insert into public.atoms (component_id, name, sku, unit_price, quantity, position)
select c.id, a.name, a.sku, a.price, 1, a.pos
from c
join (values
  ('Stopcontact enkelvoudig', 'Dekplaatje', 'TST-DEK-01', 2.50, 0),
  ('Stopcontact enkelvoudig', 'Potje (inbouwdoos)', 'TST-POT-01', 1.20, 1),
  ('Stopcontact enkelvoudig', 'Stekkerdoos (mechanisme)', 'TST-STE-01', 4.80, 2),
  ('Schakelaar enkelpolig', 'Dekplaatje', 'TST-DEK-02', 2.50, 0),
  ('Schakelaar enkelpolig', 'Potje (inbouwdoos)', 'TST-POT-01', 1.20, 1),
  ('Schakelaar enkelpolig', 'Schakelmechanisme', 'TST-SCH-01', 3.90, 2),
  ('Dubbel stopcontact', 'Dekplaatje dubbel', 'TST-DEK-03', 3.80, 0),
  ('Dubbel stopcontact', 'Potje (inbouwdoos) dubbel', 'TST-POT-02', 2.10, 1),
  ('Dubbel stopcontact', 'Stekkerdoos (mechanisme)', 'TST-STE-01', 4.80, 2),
  ('Dubbel stopcontact', 'Stekkerdoos (mechanisme)', 'TST-STE-01', 4.80, 3)
) as a(cname, name, sku, price, pos) on a.cname = c.name;

with cl as (
  insert into public.clients (name, email, phone, address, vat_number) values
    ('Bouwbedrijf Janssens', 'test.janssens@example.com', '+32 470 00 00 01', 'Industrielaan 5, 3500 Hasselt', 'BE 0987.654.321'),
    ('Familie Peeters', 'test.peeters@example.com', '+32 470 00 00 02', 'Dorpsstraat 8, 3600 Genk', null)
  returning id, name
)
insert into public.requests (client_id, title, status, position)
select id,
  case when name = 'Bouwbedrijf Janssens' then 'Elektriciteit nieuwbouw' else 'Renovatie woonkamer' end,
  case when name = 'Bouwbedrijf Janssens' then 'nieuwe_aanvraag'::public.pipeline_status
       else 'te_contacteren'::public.pipeline_status end,
  1000
from cl;
