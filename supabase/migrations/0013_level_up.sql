-- 0013: players choose their level-up in the app; the GM accepts it and levels the character in Foundry.
-- Needs 0012 (homebrew items). Run once in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- kind 'level_up': path 'level-up', the choices in `level_up` (class, hit points, ASI or feat,
-- subclass, skills...), new_value = the new class level (2..20).

alter table public.changes
  add column level_up jsonb check (level_up is null or (jsonb_typeof(level_up) = 'object' and pg_column_size(level_up) <= 20000));

alter table public.changes drop constraint changes_kind_check;
alter table public.changes add constraint changes_kind_check check (kind in ('set', 'add_item', 'add_homebrew', 'level_up'));

-- Same rules as in 0012 for the old kinds, plus the new one
alter table public.changes drop constraint changes_edit_check;
alter table public.changes add constraint changes_edit_check check (
  (kind = 'set' and public.is_editable_path(path) and item_uuid is null and homebrew is null and level_up is null)
  or (
    kind = 'add_item'
    and path = 'add-item'
    and item_uuid is not null
    and item_name is not null
    and homebrew is null
    and level_up is null
    and jsonb_typeof(new_value) = 'number'
    and (new_value #>> '{}')::numeric between 1 and 999
    and (new_value #>> '{}')::numeric = trunc((new_value #>> '{}')::numeric)
  )
  or (
    kind = 'add_homebrew'
    and path = 'add-homebrew'
    and homebrew is not null
    and item_name is not null
    and level_up is null
    and new_value = '1'::jsonb
  )
  or (
    kind = 'level_up'
    and path = 'level-up'
    and level_up is not null
    and item_uuid is null
    and homebrew is null
    and jsonb_typeof(new_value) = 'number'
    and (new_value #>> '{}')::numeric between 2 and 20
    and (new_value #>> '{}')::numeric = trunc((new_value #>> '{}')::numeric)
  )
);

-- One level-up at a time per character: a new one only after the GM rejected or applied the previous
create unique index changes_one_open_level_up on public.changes (character_id)
  where kind = 'level_up' and applied_at is null and review is distinct from 'rejected';
