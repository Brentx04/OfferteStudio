-- Review fixes for the calculation model.

-- One project per request: two quotes approved at the same moment can no longer create two projects.
create unique index projects_request_unique on public.projects(request_id);

-- Deleting a supplier article keeps its last price on the atoms that used it, so component costs
-- never silently drop to zero.
create function public.keep_article_price_on_atoms() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.atoms set unit_price = old.price where supplier_article_id = old.id;
  return old;
end $$;
create trigger supplier_articles_keep_price before delete on public.supplier_articles
  for each row execute function public.keep_article_price_on_atoms();

-- Same for the quote lines that point at the article: they keep their cost columns already.
