-- 16) CEP TELEFONU VEYA E-POSTA İLE GİRİŞ
alter table public.profiller add column telefon text; -- yalnızca personel veya sakin kartına bağlı olmayan hesaplar (yönetici) için
alter table public.kayit_basvurulari add column eposta text;
update public.profiller p set telefon = k.telefon from public.kisiler k where p.rol = 'yonetici' and p.kisi_id is null and k.site_id = p.site_id and k.ad = p.ad and (select count(*) from public.kisiler z where z.site_id = p.site_id and z.ad = p.ad) = 1;

create or replace function app.ekran_rolleri(p_ekran text) returns text[] language sql immutable set search_path = '' as $$
  select case p_ekran when 'sakin' then '{sakin}'::text[] when 'danisma' then '{danisma,guvenlik}' when 'kapici' then '{kapici}' when 'yonetici' then '{yonetici}' else '{}' end $$;
create or replace function app.telefon_profilleri(p_telefon text, p_roller text[]) returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiller p left join public.personel x on x.id = p.personel_id left join public.kisiler k on k.id = p.kisi_id
  where p.rol = any(p_roller) and p.aktif and right(regexp_replace(coalesce(x.telefon, k.telefon, p.telefon, ''), '\D', '', 'g'), 10) = right(regexp_replace(app.telefon(p_telefon), '\D', '', 'g'), 10) $$;
-- p_telefon: cep telefonu veya e-posta
create or replace function public.giris_adaylari(p_telefon text, p_ekran text) returns table (eposta text) language plpgsql stable security definer set search_path = '' as $$
begin
  if position('@' in p_telefon) > 0 then
    return query select u.email::text from auth.users u join public.profiller p on p.id = u.id left join public.kisiler k on k.id = p.kisi_id
      where p.aktif and p.rol = any(app.ekran_rolleri(p_ekran)) and lower(trim(p_telefon)) in (lower(u.email), lower(p.eposta), lower(k.eposta)) limit 3;
  else
    return query select u.email::text from auth.users u where u.id in (select app.telefon_profilleri(p_telefon, app.ekran_rolleri(p_ekran))) limit 3;
  end if;
end $$;

create or replace function app.metin_degistir(p_islev regprocedure, p_eski text, p_yeni text) returns void language plpgsql set search_path = '' as $$
declare t text := pg_get_functiondef(p_islev);
begin
  if (length(t) - length(replace(t, p_eski, ''))) / length(p_eski) <> 1 then raise exception '% beklenen biçimde değil: %', p_islev, p_eski; end if;
  execute replace(t, p_eski, p_yeni);
end $$;
select app.metin_degistir('public.ben()', '(select telefon from public.kisiler x where x.id = p.kisi_id))', '(select telefon from public.kisiler x where x.id = p.kisi_id), p.telefon)');
select app.metin_degistir('public.basvuru_denetle(jsonb)', '  y := app.yasal(s, p->>''rol'');', '  if coalesce(p->>''eposta'','''') <> '''' and p->>''eposta'' !~ ''^[^@\s]+@[^@\s]+\.[^@\s]+$'' then raise exception ''E-posta adresinizi kontrol edin.''; end if;
  y := app.yasal(s, p->>''rol'');');
select app.metin_degistir('public.basvuru_ekle(uuid,jsonb)', 'iliski, aydinlatma_surum, kosullar_surum)', 'iliski, aydinlatma_surum, kosullar_surum, eposta)');
select app.metin_degistir('public.basvuru_ekle(uuid,jsonb)', 'p->>''kosullar'');', 'p->>''kosullar'', nullif(lower(trim(p->>''eposta'')),''''));');
select app.metin_degistir('public.basvuru_karar(uuid,boolean)', '''telefon'', b.telefon, ''iliski''', '''telefon'', b.telefon, ''eposta'', b.eposta, ''iliski''');
select app.metin_degistir('public.basvuru_karar(uuid,boolean)', 'b.ad || '' '' || b.soyad, null, b.rol', 'b.ad || '' '' || b.soyad, b.eposta, b.rol');
drop function app.metin_degistir(regprocedure, text, text);
