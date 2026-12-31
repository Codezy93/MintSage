begin;
alter table public.local_preferences alter column provider set default 'gemini';
alter table public.local_preferences alter column model set default 'gemini-3.5-flash';
update public.local_preferences
set provider='gemini', model='gemini-3.5-flash', ai_verified_at=null
where provider <> 'gemini' or model !~ '^gemini-[a-zA-Z0-9_.-]{1,143}$';
alter table public.local_preferences add constraint gemini_only
check (provider='gemini' and model ~ '^gemini-[a-zA-Z0-9_.-]{1,143}$');
commit;
