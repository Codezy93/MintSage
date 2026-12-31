begin;
-- A projected cash-floor crossing also queues the cash-rescue planner.
create or replace function agent_private.queue_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if TG_TABLE_NAME='transaction_sync_events' then
   insert into agent_private.runs(owner_id,event_key,trigger,topic)
   select new.user_id,'sync:'||new.id,'sync',topic from unnest(array['cash','recurring','reconciliation']) as topic
   on conflict do nothing;
 else
   insert into agent_private.runs(owner_id,event_key,trigger,topic,event)
   values(new.owner_id,'event:'||new.event_key,'event',
     case new.destination when 'anomaly-investigator' then 'anomaly' else 'cash' end,new.event_key)
   on conflict do nothing;
   if new.destination = 'cash-flow-analyst' then
     insert into agent_private.runs(owner_id,event_key,trigger,topic,event)
     values(new.owner_id,'rescue:'||new.event_key,'event','rescue',new.event_key)
     on conflict do nothing;
   end if;
 end if;
 return new;
end $$;
revoke all on function agent_private.queue_event() from public;
commit;
