-- 0012: players create their own (homebrew) items in the app; the GM accepts them like any edit.
-- Needs 0007 (kinds of edits). Run once in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- kind 'add_homebrew': path 'add-homebrew', the form in `homebrew` (name, rarity, charges, attack...),
-- `item_uuid` = the library item it is based on (or null for a brand-new item), new_value = 1.

alter table public.changes
  add column homebrew jsonb check (homebrew is null or (jsonb_typeof(homebrew) = 'object' and pg_column_size(homebrew) <= 20000));

alter table public.changes drop constraint changes_kind_check;
alter table public.changes add constraint changes_kind_check check (kind in ('set', 'add_item', 'add_homebrew'));

-- Same rules as in 0007 for the two old kinds, plus the new one
alter table public.changes drop constraint changes_edit_check;
alter table public.changes add constraint changes_edit_check check (
  (kind = 'set' and public.is_editable_path(path) and item_uuid is null and homebrew is null)
  or (
    kind = 'add_item'
    and path = 'add-item'
    and item_uuid is not null
    and item_name is not null
    and homebrew is null
    and jsonb_typeof(new_value) = 'number'
    and (new_value #>> '{}')::numeric between 1 and 999
    and (new_value #>> '{}')::numeric = trunc((new_value #>> '{}')::numeric)
  )
  or (
    kind = 'add_homebrew'
    and path = 'add-homebrew'
    and homebrew is not null
    and item_name is not null
    and new_value = '1'::jsonb
  )
);
