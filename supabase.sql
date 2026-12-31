-- הרעיון השבועי: לייקים ותגובות ציבוריים
create table if not exists public.likes (
  issue_id text not null,
  client_id text not null,
  created_at timestamptz default now(),
  primary key (issue_id, client_id)
);
create table if not exists public.comments (
  id bigint generated always as identity primary key,
  issue_id text not null,
  name text default 'אורח',
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz default now()
);
alter table public.likes enable row level security;
alter table public.comments enable row level security;
create policy "read likes" on public.likes for select using (true);
create policy "add like" on public.likes for insert with check (true);
create policy "remove like" on public.likes for delete using (true);
create policy "read comments" on public.comments for select using (true);
create policy "add comment" on public.comments for insert with check (true);

-- הערות אבטחה לחיבור עתידי:
-- 1. בלי התחברות משתמשים, כל מי שיש לו את ה־anon key יכול לקרוא/להוסיף,
--    ומדיניות המחיקה של לייקים מאפשרת מחיקת לייק של אחר אם יודעים client_id.
--    לכן עדיף: או להשאיר לייקים בלי מחיקה ציבורית, או לחבר Auth.
-- 2. מומלץ להוסיף הגבלת קצב/אישור תגובות לפני פרסום ציבורי.

-- צפיות אמיתיות למדור „הכי פופולריים” (משותף לכל המבקרים)
create table if not exists public.views (
  issue_id text primary key,
  count bigint not null default 0
);
alter table public.views enable row level security;
create policy "read views" on public.views for select using (true);
create or replace function public.count_view(p_issue_id text)
returns void language sql security definer set search_path = public as $$
  insert into public.views(issue_id,count) values(p_issue_id,1)
  on conflict (issue_id) do update set count = public.views.count + 1;
$$;
grant execute on function public.count_view(text) to anon;
