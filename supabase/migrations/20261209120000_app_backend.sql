-- Gør produktionsdatabasen klar til backend'en (backend/HittegodsApi), som både appen og
-- hjemmesiden nu bruger. Skemaet er kopieret fra app-databasen (lelbzawrygcodsbqfqbi).
--
-- Kun tilføjelser: ingen data flyttes, og intet eksisterende slettes. Eksisterende opslag bliver
-- offentlige (is_public = true), så hjemmesiden viser præcis det samme som før.
--
-- Skrevet til produktion. Testdatabasen (xfulhwwlogttaxskenpg) har en ældre organisationsmodel;
-- brug backend/supabase/upgrade-test-database.sql til den.
--
-- Køres med `supabase db push` (hver migration kører i én transaktion: fejler noget, ændres intet).


-- ---------------------------------------------------------------------------
-- PostGIS: organisationers område (et polygon på kortet)
-- ---------------------------------------------------------------------------

create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------------
-- Organisationer
-- ---------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  logo_url text,
  email text,
  phone text,
  geographic_area extensions.geometry(MultiPolygon, 4326),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cover_image_url text,
  primary_color text check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  pickup_info text
);
create index idx_organizations_active on public.organizations (is_active);
create index idx_organizations_geographic_area on public.organizations using gist (geographic_area);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index idx_organization_members_user on public.organization_members (user_id);
create index idx_organization_members_organization on public.organization_members (organization_id);

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invited_by uuid references public.users(id) on delete set null,
  invited_email text,
  role text not null default 'member' check (role in ('admin', 'member')),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  declined_at timestamptz
);
create index idx_organization_invitations_organization on public.organization_invitations (organization_id);

-- Én fast join-kode pr. organisation (hittegodscentralen.dk/join/<kode>).
create table public.organization_join_links (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{8}$'),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Opslag: oprettet i en organisation, og om det vises for alle
-- ---------------------------------------------------------------------------

alter table public.items
  add column is_public boolean not null default true,
  add column created_in_organization_id uuid
    references public.organizations(id) on delete set null;
create index items_created_in_organization_idx
  on public.items (created_in_organization_id) where created_in_organization_id is not null;

-- items læses kolonne for kolonne (contact_email må aldrig kunne læses); se guest_items.
grant select (is_public, created_in_organization_id) on public.items to anon, authenticated;

-- Opslag, som en organisation har fjernet fra sin egen side.
create table public.organization_hidden_items (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  hidden_by uuid references public.users(id) on delete set null,
  hidden_at timestamptz not null default now(),
  primary key (organization_id, item_id)
);

-- Notifikationer i appen (fx når et opslag er løst eller fjernet).
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('item_resolved', 'item_deleted')),
  title text not null,
  body text not null,
  item_id uuid,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_created on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Funktioner
-- ---------------------------------------------------------------------------

create function public.handle_organization_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger on_organization_updated
  before update on public.organizations
  for each row execute function public.handle_organization_update();

-- Bruges af RLS-politikkerne. security definer, så de ikke selv rammer RLS (og ikke løber i ring).
create function public.is_organization_member(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = (select auth.uid())
  );
$$;

create function public.has_organization_role(org uuid, roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.role = any (roles)
  );
$$;

create function public.item_is_public_or_own(item uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.items i
    where i.id = item
      and ((i.status = 'active' and i.is_public) or i.user_id = (select auth.uid()))
  );
$$;

-- Organisationens område. Kun aktive organisationer har et.
create function public.organization_geographic_area(org_id uuid)
returns extensions.geometry
language sql
stable
security definer
set search_path = 'public', 'extensions'
as $$
  select geographic_area from organizations where id = org_id and is_active
$$;

-- Opslag på en organisations side: dens egne og offentlige opslag inden for området,
-- minus dem, organisationen har skjult.
create function public.items_for_organization(org_id uuid)
returns setof public.items
language sql
stable
set search_path = 'public', 'extensions'
as $$
  select i.*
  from items i
  where i.created_in_organization_id = org_id
     or (
       i.is_public
       and i.latitude is not null
       and i.longitude is not null
       and ST_Contains(
         organization_geographic_area(org_id),
         ST_SetSRID(ST_MakePoint(i.longitude, i.latitude), 4326)  -- længdegrad først
       )
       and not exists (
         select 1 from organization_hidden_items h
         where h.organization_id = org_id and h.item_id = i.id
       )
     )
$$;

-- Om en mailadresse allerede er medlem. Læser auth.users, så kun backend'en må kalde den.
create function public.organization_has_member_email(org_id uuid, member_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    join auth.users u on u.id = m.user_id
    where m.organization_id = org_id
      and lower(u.email) = lower(member_email)
  );
$$;

revoke execute on function public.is_organization_member(uuid) from public;
revoke execute on function public.has_organization_role(uuid, text[]) from public;
revoke execute on function public.item_is_public_or_own(uuid) from public;
revoke execute on function public.organization_has_member_email(uuid, text) from public, anon, authenticated;
grant execute on function public.is_organization_member(uuid) to anon, authenticated;
grant execute on function public.has_organization_role(uuid, text[]) to anon, authenticated;
grant execute on function public.item_is_public_or_own(uuid) to anon, authenticated;
grant execute on function public.organization_has_member_email(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.organization_join_links enable row level security;
alter table public.organization_hidden_items enable row level security;
alter table public.notifications enable row level security;
-- organization_join_links, organization_hidden_items og notifications har ingen politikker:
-- kun backend'en (secret key) kan læse og skrive dem.

create policy "Alle kan se aktive organisationer"
  on public.organizations for select to anon, authenticated
  using (is_active or public.is_organization_member(id));

create policy "Owner og admin kan rette organisationen"
  on public.organizations for update to authenticated
  using (public.has_organization_role(id, array['owner', 'admin']))
  with check (public.has_organization_role(id, array['owner', 'admin']));

create policy "Medlemmer kan se medlemmer"
  on public.organization_members for select to authenticated
  using (public.is_organization_member(organization_id));

create policy "Owner kan ændre roller"
  on public.organization_members for update to authenticated
  using (role <> 'owner' and public.has_organization_role(organization_id, array['owner']))
  with check (role in ('admin', 'member'));

create policy "Fjerne medlemmer"
  on public.organization_members for delete to authenticated
  using (
    role <> 'owner'
    and (
      user_id = (select auth.uid())
      or (role = 'member' and public.has_organization_role(organization_id, array['owner', 'admin']))
      or (role = 'admin' and public.has_organization_role(organization_id, array['owner']))
    )
  );

create policy "Owner og admin kan se invitationer"
  on public.organization_invitations for select to authenticated
  using (public.has_organization_role(organization_id, array['owner', 'admin']));

create policy "Owner og admin kan invitere"
  on public.organization_invitations for insert to authenticated
  with check (
    invited_by = (select auth.uid())
    and public.has_organization_role(organization_id, array['owner', 'admin'])
  );

create policy "Owner og admin kan tilbagekalde invitationer"
  on public.organization_invitations for update to authenticated
  using (public.has_organization_role(organization_id, array['owner', 'admin']))
  with check (public.has_organization_role(organization_id, array['owner', 'admin']));

-- Opslag: aktive offentlige opslag kan ses af alle; ejeren kan se sine egne.
-- Erstatter "Alle kan se aktive opslag", som også viste opslag kun for en organisation.
drop policy "Alle kan se aktive opslag" on public.items;
create policy "Synlige opslag"
  on public.items for select to anon, authenticated
  using ((select auth.uid()) = user_id or (status = 'active' and is_public));

-- ---------------------------------------------------------------------------
-- Tabelrettigheder (som i app-databasen). Resten går gennem backend'en.
-- ---------------------------------------------------------------------------

revoke insert, update, delete on public.organizations from anon, authenticated;
grant update (name, description, email, phone, logo_url) on public.organizations to authenticated;

revoke insert, update, delete on public.organization_members from anon, authenticated;
grant update (role) on public.organization_members to authenticated;
grant delete on public.organization_members to authenticated;

revoke insert, update, delete on public.organization_invitations from anon, authenticated;
grant insert (organization_id, invited_by, invited_email, role, expires_at)
  on public.organization_invitations to authenticated;
grant update (revoked_at) on public.organization_invitations to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: logo og coverbillede til organisationer. Backend'en uploader med secret key.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('organization-assets', 'organization-assets', true)
on conflict (id) do nothing;
