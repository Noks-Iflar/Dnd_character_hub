-- 0014: catalog of classes for level-ups, uploaded by the GM from the "Выгрузка классов" macro
-- (foundry/export-classes.js). Texts of paid modules live only here, never in the repository.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- kind 'class' / 'subclass': data = { hitDie, spellcasting, advancement }
-- kind 'feature': a feature, spell or item that a class grants or offers; data = { description, requirements }
-- kind 'spell_list': uuid 'spell-list:<class|subclass>:<identifier>'; data = { uuids, identifiers }

create table public.class_catalog (
  uuid text primary key,
  kind text not null check (kind in ('class', 'subclass', 'feature', 'spell_list')),
  source text,
  identifier text,
  class_identifier text,
  name text not null,
  name_en text,
  item_type text,
  item_subtype text,
  level integer,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  imported_at timestamptz not null default now()
);

create index class_catalog_kind_idx on public.class_catalog (kind, class_identifier);

alter table public.class_catalog enable row level security;

create policy "class_catalog: read" on public.class_catalog for select to authenticated using (true);
create policy "class_catalog: gm insert" on public.class_catalog for insert to authenticated with check (public.is_gm());
create policy "class_catalog: gm update" on public.class_catalog for update to authenticated using (public.is_gm()) with check (public.is_gm());
create policy "class_catalog: gm delete" on public.class_catalog for delete to authenticated using (public.is_gm());
