-- 21) TELEFON BİLDİRİMİNİ GÖNDER: yeni bildirim yazılınca bildirim-gonder işlevi çağrılır. Yerelde uygulanmaz (pg_net ve pg_cron ister).
create extension if not exists pg_net;
create or replace function app.push_cagir() returns void language plpgsql security definer set search_path = '' as $$
declare v text := (select adres from app.push_anahtar);
begin
  if v is not null and exists (select 1 from public.push_abonelikleri) then perform net.http_post(url := v || '/functions/v1/bildirim-gonder', body := '{"islem":"gonder"}'::jsonb); end if;
exception when others then raise warning 'push: %', sqlerrm; -- bildirim hizmeti hiçbir kaydı engellemez
end $$;
create or replace function app.push_tetik() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.push_istendi', true),'') <> txid_current()::text then perform set_config('app.push_istendi', txid_current()::text, true); perform app.push_cagir(); end if; -- işlem başına bir çağrı
  return null;
end $$;
revoke all on function app.push_cagir(), app.push_tetik() from public, anon, authenticated;
create trigger push_tetik after insert on public.bildirimler for each statement execute function app.push_tetik();
-- Çağrı kaçarsa beş dakika içinde yeniden denenir
select cron.schedule('push-kacan', '*/5 * * * *', $$select app.push_cagir() where exists (select 1 from public.bildirimler where push_zamani is null and created_at > now() - interval '1 hour')$$);
