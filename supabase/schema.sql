-- Presença GPS: execute no SQL Editor do Supabase.
create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 160),
  event_date date not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  radius_m integer not null default 1000 check (radius_m between 50 and 5000),
  active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 5 and 160),
  latitude double precision not null,
  longitude double precision not null,
  accuracy_m double precision,
  distance_m double precision not null,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
alter table public.events enable row level security;
alter table public.attendance enable row level security;

create or replace function public.is_presence_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.admin_users where user_id=auth.uid()); $$;

-- Eventos ativos podem ser consultados anonimamente para exibir a lista pública.
drop policy if exists "public reads active events" on public.events;
create policy "public reads active events" on public.events for select using (active = true or public.is_presence_admin());

drop policy if exists "admins create events" on public.events;
create policy "admins create events" on public.events for insert to authenticated with check (public.is_presence_admin() and created_by=auth.uid());
drop policy if exists "admins update events" on public.events;
create policy "admins update events" on public.events for update to authenticated using (public.is_presence_admin()) with check (public.is_presence_admin());
drop policy if exists "admins delete events" on public.events;
create policy "admins delete events" on public.events for delete to authenticated using (public.is_presence_admin());

drop policy if exists "admins read attendance" on public.attendance;
create policy "admins read attendance" on public.attendance for select to authenticated using (public.is_presence_admin());

-- Cadastro público ocorre exclusivamente por esta função: valida evento, distância e duplicidade.
create or replace function public.register_attendance(
  p_event_id uuid, p_full_name text, p_latitude double precision,
  p_longitude double precision, p_accuracy_m double precision
) returns jsonb language plpgsql security definer set search_path=public
as $$
declare ev public.events%rowtype; dist double precision; clean_name text;
begin
  clean_name := regexp_replace(trim(p_full_name), '\s+', ' ', 'g');
  if char_length(clean_name) < 5 or char_length(clean_name) > 160 then
    return jsonb_build_object('ok',false,'message','Informe seu nome completo.');
  end if;
  if p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    return jsonb_build_object('ok',false,'message','Coordenadas inválidas.');
  end if;
  select * into ev from public.events where id=p_event_id and active=true;
  if not found then return jsonb_build_object('ok',false,'message','Evento não encontrado ou encerrado.'); end if;
  dist := 2*6371000*asin(least(1,sqrt(
    power(sin(radians(p_latitude-ev.latitude)/2),2) +
    cos(radians(ev.latitude))*cos(radians(p_latitude))*
    power(sin(radians(p_longitude-ev.longitude)/2),2)
  )));
  if dist > ev.radius_m then
    return jsonb_build_object('ok',false,'message',format('Você está fora do raio permitido. Distância calculada: %s metros.',round(dist)));
  end if;
  if p_accuracy_m is not null and p_accuracy_m > 250 then
    return jsonb_build_object('ok',false,'message','A precisão do GPS está baixa. Ative a localização precisa e tente novamente.');
  end if;
  if exists(select 1 from public.attendance where event_id=p_event_id and lower(full_name)=lower(clean_name)) then
    return jsonb_build_object('ok',false,'message','Já existe uma presença registrada com este nome neste evento.');
  end if;
  insert into public.attendance(event_id,full_name,latitude,longitude,accuracy_m,distance_m)
  values(p_event_id,clean_name,p_latitude,p_longitude,p_accuracy_m,dist);
  return jsonb_build_object('ok',true,'distance_m',round(dist,1));
end; $$;

revoke all on function public.register_attendance(uuid,text,double precision,double precision,double precision) from public;
grant execute on function public.register_attendance(uuid,text,double precision,double precision,double precision) to anon, authenticated;

-- Não conceder acesso direto de inserção/alteração na tabela attendance ao público.
grant select on public.events to anon, authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select on public.attendance to authenticated;

-- Depois de criar um usuário em Authentication > Users, execute:
-- insert into public.admin_users(user_id)
-- select id from auth.users where email = 'SEU_EMAIL_ADMIN';
