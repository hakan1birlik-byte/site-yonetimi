-- 23) DEVİR NOTU: danışma, güvenlik ve yönetici istediği an not yazar; sonraki görevli okudum der. Notlar sonradan değişmez.
alter table public.devir_notlari alter column personel_id drop not null; -- yöneticinin personel kartı olmayabilir
alter table public.devir_notlari add column yazan text default ((app.ben()).ad);
update public.devir_notlari d set yazan = p.ad from public.personel p where p.id = d.personel_id;
create or replace function public.devir_yaz(p_metin text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.rol() is null or app.rol() not in ('yonetici','guvenlik','danisma') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_metin,''))) not between 2 and 2000 then raise exception 'Not 2 ile 2000 karakter arasında olmalı.'; end if;
  insert into public.devir_notlari (personel_id, metin) values (app.personel(), trim(p_metin));
end $$;
create or replace function public.devir_okudum(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.rol() is null or app.rol() not in ('guvenlik','danisma') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  update public.devir_notlari set onaylayan_id = app.personel(), onay_zamani = now() where id = p_id and site_id = app.site() and onay_zamani is null and personel_id is distinct from app.personel();
  if not found then raise exception 'Bu not zaten okunmuş veya sizin notunuz.'; end if;
end $$;
revoke all on function public.devir_yaz(text), public.devir_okudum(uuid) from public, anon;
grant execute on function public.devir_yaz(text), public.devir_okudum(uuid) to authenticated, service_role;
-- Yöneticinin yazdığı notu da güvenlik vardiyaya başlarken okur
do $$ declare t text := pg_get_functiondef('public.mesai_basla(text,boolean,text)'::regprocedure); begin
  if position('and personel_id <> p' in t) = 0 then raise exception 'mesai_basla beklenen biçimde değil'; end if;
  execute replace(t, 'and personel_id <> p', 'and personel_id is distinct from p');
end $$;
