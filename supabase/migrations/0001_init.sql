-- CrabBots Purchasing Tracker: schema, row-level security, and approval workflow.
-- Run once in the Supabase SQL editor (or `supabase db push`).

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null default '',
  role text not null default 'student' check (role in ('student', 'captain', 'mentor')),
  created_at timestamptz not null default now()
);

-- Role lookups run as definer so policies on profiles don't recurse.
create function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('captain', 'mentor'), false)
$$;

create function public.is_mentor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'mentor', false)
$$;

-- New sign-ups become students; the very first account becomes the mentor (bootstrap).
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)),
    case when exists (select 1 from public.profiles) then 'student' else 'mentor' end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts created before this script ran get profiles too; the earliest becomes mentor.
insert into public.profiles (id, email, name, role)
select id, coalesce(email, ''),
       coalesce(raw_user_meta_data ->> 'name', split_part(coalesce(email, ''), '@', 1)),
       case when row_number() over (order by created_at, id) = 1 then 'mentor' else 'student' end
from auth.users
on conflict (id) do nothing;

-- ---------------------------------------------------------------- purchase requests
create table public.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  part_name text not null check (length(trim(part_name)) > 0),
  description text not null default '',
  quantity numeric not null default 1 check (quantity > 0),
  estimated_price numeric not null default 0 check (estimated_price >= 0), -- per unit
  subsystem text not null default '',
  preferred_vendor text not null default '',
  product_url text not null default '',
  justification text not null check (length(trim(justification)) > 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewer_id uuid references public.profiles (id) on delete set null,
  review_notes text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index purchase_requests_requester_idx on public.purchase_requests (requester_id);
create index purchase_requests_status_idx on public.purchase_requests (status);

-- ---------------------------------------------------------------- parts (BOM)
create table public.parts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  description text not null default '',
  subsystem text not null default '',
  vendor text not null default '',
  product_url text not null default '',
  quantity numeric not null default 1 check (quantity >= 0),
  unit_price numeric not null default 0 check (unit_price >= 0),
  price_status text not null default 'Estimated' check (price_status in ('Verified', 'Estimated')),
  purchasing_status text not null default 'Need'
    check (purchasing_status in ('Need', 'Approved', 'Ordered', 'Arrived', 'Covered by KOP')),
  requested_by text not null default '',
  approved_by text not null default '',
  date_ordered date,
  date_arrived date,
  notes text not null default '',
  request_id uuid references public.purchase_requests (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index parts_vendor_idx on public.parts (vendor);
create index parts_subsystem_idx on public.parts (subsystem);
create index parts_status_idx on public.parts (purchasing_status);

create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger parts_touch before update on public.parts
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- payments (actual money spent)
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  part_id uuid references public.parts (id) on delete set null, -- null = general expense; kept if part is deleted
  amount numeric not null check (amount > 0),
  payment_date date not null default current_date,
  payment_reference text not null default '',
  notes text not null default '',
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index payments_part_idx on public.payments (part_id);

-- ---------------------------------------------------------------- budget settings (single row)
create table public.budget_settings (
  id int primary key default 1 check (id = 1),
  base_budget numeric not null default 0 check (base_budget >= 0),
  student_dues numeric not null default 0 check (student_dues >= 0),
  additional_funding numeric not null default 0 check (additional_funding >= 0),
  other_funding numeric not null default 0 check (other_funding >= 0),
  funding_notes text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.budget_settings (id) values (1);
create trigger budget_touch before update on public.budget_settings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- approval history
create table public.approval_history (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.purchase_requests (id) on delete cascade,
  approver_id uuid references public.profiles (id) on delete set null,
  decision text not null check (decision in ('approved', 'rejected')),
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index approval_history_request_idx on public.approval_history (request_id);

-- ---------------------------------------------------------------- review workflow (atomic, server-enforced)
create function public.review_request(p_request_id uuid, p_decision text, p_notes text default '')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r public.purchase_requests;
  new_part_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Only captains and mentors can review requests' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  select * into r from public.purchase_requests where id = p_request_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'pending' then raise exception 'Request was already %', r.status; end if;

  update public.purchase_requests
     set status = p_decision, reviewer_id = auth.uid(), review_notes = coalesce(p_notes, ''), reviewed_at = now()
   where id = p_request_id;

  insert into public.approval_history (request_id, approver_id, decision, notes)
  values (p_request_id, auth.uid(), p_decision, coalesce(p_notes, ''));

  if p_decision = 'approved' then
    insert into public.parts (name, description, subsystem, vendor, product_url, quantity, unit_price,
                              price_status, purchasing_status, requested_by, approved_by, notes, request_id)
    values (r.part_name, r.description, r.subsystem, r.preferred_vendor, r.product_url, r.quantity, r.estimated_price,
            'Estimated', 'Approved',
            (select name from public.profiles where id = r.requester_id),
            (select name from public.profiles where id = auth.uid()),
            'Request: ' || r.justification, r.id)
    returning id into new_part_id;
  end if;
  return new_part_id;
end $$;

revoke all on function public.review_request(uuid, text, text) from public;
grant execute on function public.review_request(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- row-level security
alter table public.profiles enable row level security;
alter table public.parts enable row level security;
alter table public.purchase_requests enable row level security;
alter table public.payments enable row level security;
alter table public.budget_settings enable row level security;
alter table public.approval_history enable row level security;

-- profiles: everyone signed in can see the roster; only mentors change roles/names.
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_mentor()) with check (public.is_mentor());

-- parts: everyone reads the BOM; captains/mentors add and edit; only mentors delete.
create policy parts_select on public.parts for select to authenticated using (true);
create policy parts_insert on public.parts for insert to authenticated with check (public.is_staff());
create policy parts_update on public.parts for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy parts_delete on public.parts for delete to authenticated using (public.is_mentor());

-- purchase requests: students see and create their own (pending only); reviews go through review_request().
create policy requests_select on public.purchase_requests for select to authenticated
  using (requester_id = auth.uid() or public.is_staff());
create policy requests_insert on public.purchase_requests for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending' and reviewer_id is null and reviewed_at is null);

-- payments: captains/mentors only.
create policy payments_all on public.payments for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- budget: captains/mentors view; mentors change.
create policy budget_select on public.budget_settings for select to authenticated using (public.is_staff());
create policy budget_update on public.budget_settings for update to authenticated
  using (public.is_mentor()) with check (public.is_mentor());

-- approval history: staff see all, students see decisions on their own requests. Inserts only via review_request().
create policy history_select on public.approval_history for select to authenticated
  using (public.is_staff() or exists (
    select 1 from public.purchase_requests r where r.id = request_id and r.requester_id = auth.uid()));
