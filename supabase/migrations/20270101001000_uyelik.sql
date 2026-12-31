-- 10) DIŞARIDAN ÜYELİK KAPALI. Yönetici tanımlandıktan sonra yalnızca uygulamanın kullanıcı açma işlevi hesap açabilir.
-- Kendi üye olan biri uygulama bilgisini (raw_app_meta_data) yazamaz; işlev yazar. Denetim işlem sonunda yapılır.
create or replace function app.uyelik_denetle() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiller where rol = 'yonetici')
     and exists (select 1 from auth.users u where u.id = new.id and coalesce(u.raw_app_meta_data->>'acan','') <> 'yonetim') then
    raise exception 'Dışarıdan üyelik kapalı. Hesabı site yönetimi açar.' using errcode = '42501';
  end if;
  return null;
end $$;
revoke all on function app.uyelik_denetle() from public;
create constraint trigger uyelik_kapali after insert on auth.users deferrable initially deferred for each row execute function app.uyelik_denetle();
