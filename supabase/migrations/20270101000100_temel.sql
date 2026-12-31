-- 1) TEMEL: site, kullanıcı, ayar, daire, kişi, personel kartı, işlem geçmişi
create schema if not exists app;

create or replace function app.bugun() returns date language sql stable set search_path = '' as
$$ select (now() at time zone 'Europe/Istanbul')::date $$;

create table public.siteler (
  id uuid primary key default gen_random_uuid(),
  ad text not null,
  adres text,
  daire_sayisi int not null default 81 check (daire_sayisi > 0),
  gizli_anahtar text not null default gen_random_uuid()::text || gen_random_uuid()::text,
  created_at timestamptz not null default now()
);

create table public.profiller (
  id uuid primary key references auth.users(id) on delete cascade,
  site_id uuid not null references public.siteler(id),
  ad text not null,
  eposta text,
  rol text not null check (rol in ('yonetici','guvenlik','danisma','kapici','sakin')),
  aktif boolean not null default true,
  personel_id uuid,
  kisi_id uuid,
  kvkk_onay timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- Oturumdaki kullanıcı. İki aşamalı doğrulama açıksa kod girilmeden (aal2) hiçbir yetki verilmez.
create or replace function app.ben() returns public.profiller
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiller;
begin
  select * into p from public.profiller where id = auth.uid() and aktif;
  if p.id is null then return null; end if;
  if coalesce(auth.jwt()->>'aal','aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified') then
    return null;
  end if;
  return p;
end $$;

create or replace function app.rol() returns text language sql stable set search_path = '' as $$ select (app.ben()).rol $$;
create or replace function app.kisi() returns uuid language sql stable set search_path = '' as $$ select (app.ben()).kisi_id $$;
create or replace function app.personel() returns uuid language sql stable set search_path = '' as $$ select (app.ben()).personel_id $$;
create or replace function app.yonetici() returns boolean language sql stable set search_path = '' as $$ select coalesce(app.rol() = 'yonetici', false) $$;
create or replace function app.calisan() returns boolean language sql stable set search_path = '' as $$ select coalesce(app.rol() in ('guvenlik','danisma','kapici'), false) $$;
-- Zamanlanmış görevlerde oturum yoktur; o zaman site, işlem içi ayardan okunur.
create or replace function app.site() returns uuid language sql stable set search_path = '' as
$$ select coalesce((app.ben()).site_id, nullif(current_setting('app.site', true), '')::uuid) $$;

create or replace function app.yonetici_sart() returns void language plpgsql stable set search_path = '' as $$
begin
  if not app.yonetici() then raise exception 'Bu işlem için yönetici yetkisi gerekir.' using errcode = '42501'; end if;
end $$;

-- Bütün tabloların ortak sütunları
create table app.sablon (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null default app.site(),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
alter table app.sablon enable row level security;

create table public.ayarlar (
  like app.sablon including all,
  anahtar text not null,
  deger jsonb not null,
  herkese boolean not null default false,
  unique (site_id, anahtar)
);

create table app.ayar_varsayilan (anahtar text primary key, deger jsonb not null, herkese boolean not null default false);
alter table app.ayar_varsayilan enable row level security;
insert into app.ayar_varsayilan values
 ('aidat', '{"otomatik":false,"tutar":null,"tutar_tipi":"daire_basi","yontem":"esit","tahakkuk_gunu":1,"son_odeme_gunu":10}', false),
 ('gecikme', '{"aktif":true,"aylik_oran":5}', true),
 ('hatirlatma', '{"once_gun":1,"sonra_gun":[3,10,30],"mesaj":"Merhaba {ad}, {blok} Blok {daire} numaralı dairenin {ay} dönemi {tutar} TL aidatının son ödeme tarihi {tarih}. Ödeme yaptıysanız bu mesajı dikkate almayınız. Site Yönetimi"}', false),
 ('yeniden_degerleme', '{"2027":27.83}', false),
 ('isletme_projesi', '{"gecici_ay":3,"uyari_gunleri":[30,15,3],"kabul_orani":null}', false),
 ('kalem_sorumlu', '{"aidat":"kiraci","isinma":"kiraci","sicak_su":"kiraci","demirbas":"malik","ek_odeme":"malik","diger":"kiraci"}', false),
 ('isitma', '{"tuketim_orani":70,"sicak_su_merkezi":false}', true),
 ('kazan_sinirlari', '{"gidis":{"alt":null,"ust":null},"donus":{"alt":null,"ust":null},"basinc":{"alt":null,"ust":null}}', true),
 ('vardiya_kurallari', '{"dinlenme_saat":11,"tatil_saat":24,"gunluk_saat":11,"gece_saat":7.5,"haftalik_saat":45,"gece_baslangic":"20:00","gece_bitis":"06:00","nokta_kisi":1,"seviye":{"cakisma":"engelle","dinlenme":"engelle","tatil":"engelle","gunluk":"engelle","gece":"engelle","haftalik":"uyar","bos":"uyar","izinli":"engelle"}}', false),
 ('mesai', '{"qr_zorunlu":false,"gec_dk":15,"erken_giris_dk":60,"tolerans_dk":5}', true),
 ('kvkk', '{"ziyaretci_gun":90,"metin":"TASLAK: Bu metin yayımlanmadan önce hukukçuya kontrol ettirilmelidir.\n\nSite yönetimi olarak ad, telefon, daire, ödeme, ziyaretçi, kargo ve çalışma kayıtlarınızı yalnızca site yönetimi hizmetlerini yürütmek için işleriz. Bilgileriniz yetkisi olmayan kişilerle paylaşılmaz. Ziyaretçi kayıtları belirlenen süre sonunda silinir. Kişisel verilerinize erişme, düzeltilmesini veya silinmesini isteme hakkınız vardır; bunun için yönetime başvurabilirsiniz."}', true),
 ('rezervasyon', '{"aktif":false}', true),
 ('belge_uyari', '{"gunler":[60,30]}', false),
 ('yedek', '{"son":null}', false);

create or replace function app.ayar(p text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select a.deger from public.ayarlar a where a.site_id = app.site() and a.anahtar = p),
                  (select v.deger from app.ayar_varsayilan v where v.anahtar = p)) $$;

create table public.bloklar (like app.sablon including all, ad text not null, sira int not null default 0, unique (site_id, ad));

create table public.daireler (
  like app.sablon including all,
  blok_id uuid not null references public.bloklar(id),
  kat int not null default 0,
  kapi_no text not null,
  tip text,
  m2 numeric(10,2) check (m2 > 0),
  arsa_payi numeric(12,4) check (arsa_payi > 0),
  durum text not null default 'dolu' check (durum in ('dolu','bos')),
  isi_sayac_no text,
  constraint daire_benzersiz unique (site_id, blok_id, kapi_no)
);

create table public.kisiler (like app.sablon including all, ad text not null, telefon text, eposta text, notlar text);

create table public.daire_kisileri (
  like app.sablon including all,
  daire_id uuid not null references public.daireler(id),
  kisi_id uuid not null references public.kisiler(id),
  iliski text not null check (iliski in ('malik','kiraci')),
  baslangic date not null default app.bugun(),
  bitis date,
  check (bitis is null or bitis >= baslangic)
);
create index on public.daire_kisileri (daire_id);
create index on public.daire_kisileri (kisi_id);

create table public.personel (
  like app.sablon including all,
  ad text not null,
  telefon text,
  gorev text not null check (gorev in ('guvenlik','danisma','kapici')),
  ise_baslama date,
  isten_ayrilma date,
  haftalik_saat numeric not null default 45,
  yillik_izin int not null default 14,
  gece_onay boolean not null default false,
  aktif boolean not null default true,
  sira int not null default 0
);
alter table public.profiller add foreign key (personel_id) references public.personel(id), add foreign key (kisi_id) references public.kisiler(id);

create table public.personel_belgeleri (
  like app.sablon including all,
  personel_id uuid not null references public.personel(id),
  ad text not null, bitis date, belge_yol text
);

create table public.bildirimler (
  like app.sablon including all,
  kullanici_id uuid not null references auth.users(id) on delete cascade,
  baslik text not null, metin text, baglanti text, okundu boolean not null default false,
  tekil text, unique (kullanici_id, tekil)
);

-- Oturum sahibinin hâlen oturduğu / sahibi olduğu daireler
create or replace function app.dairelerim() returns setof uuid language sql stable security definer set search_path = '' as $$
  select k.daire_id from public.daire_kisileri k
  where k.kisi_id = app.kisi() and k.site_id = app.site() and k.baslangic <= app.bugun() and (k.bitis is null or k.bitis >= app.bugun()) $$;

-- Sakin, kendisinden önce oturanın kalemlerini görmez. Malik dairesinin bütün geçmişini görür.
create or replace function app.kalem_gorur(p_daire uuid, p_tarih date, p_sorumlu uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_daire in (select app.dairelerim()) and (
    p_sorumlu = app.kisi() or exists (select 1 from public.daire_kisileri k
      where k.daire_id = p_daire and k.kisi_id = app.kisi() and (k.bitis is null or k.bitis >= app.bugun())
        and (k.iliski = 'malik' or (p_sorumlu is null and p_tarih >= date_trunc('month', k.baslangic))))) $$;

-- Daire için kalemden sorumlu kişi
create or replace function app.sorumlu(p_daire uuid, p_kalem text) returns uuid language sql stable security definer set search_path = '' as $$
  select k.kisi_id from public.daire_kisileri k
  where k.daire_id = p_daire and k.baslangic <= app.bugun() and (k.bitis is null or k.bitis >= app.bugun())
  order by (k.iliski = coalesce(app.ayar('kalem_sorumlu')->>p_kalem, 'kiraci')) desc, k.baslangic limit 1 $$;

create or replace function app.bildir(p_kullanici uuid, p_baslik text, p_metin text, p_link text, p_tekil text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.bildirimler (kullanici_id, baslik, metin, baglanti, tekil, site_id)
  select p.id, p_baslik, p_metin, p_link, p_tekil, p.site_id from public.profiller p where p.id = p_kullanici and p.aktif
  on conflict do nothing $$;
create or replace function app.bildir_yonetici(p_baslik text, p_metin text, p_link text, p_tekil text default null)
returns void language sql security definer set search_path = '' as $$
  select app.bildir(p.id, p_baslik, p_metin, p_link, p_tekil) from public.profiller p where p.site_id = app.site() and p.rol = 'yonetici' $$;
create or replace function app.bildir_personel(p_personel uuid, p_baslik text, p_metin text, p_link text, p_tekil text default null)
returns void language sql security definer set search_path = '' as $$
  select app.bildir(p.id, p_baslik, p_metin, p_link, p_tekil) from public.profiller p where p.personel_id = p_personel $$;
create or replace function app.bildir_daire(p_daire uuid, p_baslik text, p_metin text, p_link text)
returns void language sql security definer set search_path = '' as $$
  select app.bildir(p.id, p_baslik, p_metin, p_link) from public.profiller p join public.daire_kisileri k on k.kisi_id = p.kisi_id
  where k.daire_id = p_daire and (k.bitis is null or k.bitis >= app.bugun()) $$;

-- İşlem geçmişi: kim, ne zaman, eski değer, yeni değer. Kimse değiştiremez, silemez.
create table public.islem_gecmisi (
  id bigint generated always as identity primary key,
  site_id uuid, zaman timestamptz not null default now(), kullanici_id uuid, kullanici_ad text,
  tablo text not null, kayit_id uuid, islem text not null, eski jsonb, yeni jsonb
);
create index on public.islem_gecmisi (site_id, zaman desc);

create or replace function app.gecmise_yaz() returns trigger language plpgsql security definer set search_path = '' as $$
declare e jsonb; y jsonb; d jsonb;
begin
  if tg_op <> 'INSERT' then e := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then y := to_jsonb(new); end if;
  d := coalesce(y, e);
  if tg_op = 'UPDATE' and e = y then return new; end if;
  insert into public.islem_gecmisi (site_id, kullanici_id, kullanici_ad, tablo, kayit_id, islem, eski, yeni)
  values ((d->>'site_id')::uuid, auth.uid(), (select ad from public.profiller where id = auth.uid()), tg_table_name, (d->>'id')::uuid,
          case tg_op when 'INSERT' then 'ekleme' when 'UPDATE' then 'değişiklik' else 'silme' end, e, y);
  return coalesce(new, old);
end $$;
create or replace function app.degistirilemez() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Bu kayıt değiştirilemez ve silinemez.' using errcode = '42501'; end $$;
create trigger gecmis_korumasi before update or delete on public.islem_gecmisi for each row execute function app.degistirilemez();
create trigger gecmis_truncate before truncate on public.islem_gecmisi for each statement execute function app.degistirilemez();

-- Parayı ağırlıklara göre kuruşu kuruşuna dağıtır (en büyük kalan yöntemi)
create or replace function app.dagit(p_toplam bigint, p_agirlik numeric[]) returns bigint[]
language plpgsql immutable set search_path = '' as $$
declare t numeric; s bigint[]; fark int;
begin
  select sum(a) into t from unnest(p_agirlik) a;
  if exists (select 1 from unnest(p_agirlik) a where a is null or a < 0) then raise exception 'Dağıtımda eksik veya negatif değer var.'; end if;
  if coalesce(t, 0) = 0 then raise exception 'Dağıtım yapılamaz: toplam sıfır.'; end if;
  select array_agg(floor(p_toplam * a / t)::bigint order by i) into s from unnest(p_agirlik) with ordinality u(a, i);
  fark := p_toplam - (select sum(x) from unnest(s) x);
  select array_agg(s[i] + case when sira <= fark then 1 else 0 end order by i) into s
  from (select i, row_number() over (order by (p_toplam * a / t) - floor(p_toplam * a / t) desc, i) sira
        from unnest(p_agirlik) with ordinality u(a, i)) q;
  return s;
end $$;

-- ---- Çağrılabilir işlevler ----
create or replace function public.ben() returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) || jsonb_build_object('site_ad', s.ad, 'gorev', (select gorev from public.personel x where x.id = p.personel_id))
  from app.ben() p join public.siteler s on s.id = p.site_id $$;

create or replace function public.kvkk_onayla() returns void language sql security definer set search_path = '' as
$$ update public.profiller set kvkk_onay = now() where id = auth.uid() and kvkk_onay is null $$;

create or replace function public.ayarlar_getir() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(v.anahtar, app.ayar(v.anahtar)) from app.ayar_varsayilan v
  where app.rol() is not null and (app.yonetici() or v.herkese) $$;
create or replace function public.ayar_kaydet(p_anahtar text, p_deger jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v app.ayar_varsayilan;
begin
  perform app.yonetici_sart();
  select * into v from app.ayar_varsayilan where anahtar = p_anahtar;
  if v.anahtar is null then raise exception 'Bilinmeyen ayar: %', p_anahtar; end if;
  insert into public.ayarlar (anahtar, deger, herkese) values (p_anahtar, p_deger, v.herkese)
  on conflict (site_id, anahtar) do update set deger = excluded.deger;
end $$;

-- Kullanıcı hesabının profili (hesabı Edge Function açar, yetkiyi burası denetler)
create or replace function public.profil_kaydet(p_id uuid, p_ad text, p_eposta text, p_rol text, p_personel uuid, p_kisi uuid, p_aktif boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.yonetici_sart();
  if p_id = auth.uid() and (p_rol <> 'yonetici' or not p_aktif) then raise exception 'Kendi yönetici yetkinizi kaldıramazsınız.'; end if;
  if p_rol in ('guvenlik','danisma','kapici') and not exists (select 1 from public.personel where id = p_personel and site_id = app.site() and gorev = p_rol) then
    raise exception 'Bu rol için aynı görevde bir personel kartı seçin.'; end if;
  if p_rol = 'sakin' and not exists (select 1 from public.kisiler where id = p_kisi and site_id = app.site()) then
    raise exception 'Sakin hesabı için kişi seçin.'; end if;
  if exists (select 1 from public.profiller where id = p_id and site_id <> app.site()) then raise exception 'Kullanıcı bulunamadı.'; end if;
  insert into public.profiller (id, site_id, ad, eposta, rol, personel_id, kisi_id, aktif)
  values (p_id, app.site(), p_ad, p_eposta, p_rol, case when p_rol in ('guvenlik','danisma','kapici') then p_personel end, case when p_rol = 'sakin' then p_kisi end, p_aktif)
  on conflict (id) do update set ad = excluded.ad, rol = excluded.rol, personel_id = excluded.personel_id, kisi_id = excluded.kisi_id, aktif = excluded.aktif;
end $$;

-- Personelin göreceği rehber: yalnızca ad ve telefon. Borç bilgisi yoktur.
create or replace function public.daire_rehberi() returns table (daire_id uuid, blok text, kat int, kapi_no text, durum text, kisiler jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.yonetici() or app.calisan()) then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return query select d.id, b.ad, d.kat, d.kapi_no, d.durum,
    coalesce((select jsonb_agg(jsonb_build_object('ad', k.ad, 'telefon', k.telefon, 'iliski', dk.iliski) order by dk.iliski)
      from public.daire_kisileri dk join public.kisiler k on k.id = dk.kisi_id
      where dk.daire_id = d.id and dk.baslangic <= app.bugun() and (dk.bitis is null or dk.bitis >= app.bugun())), '[]'::jsonb)
  from public.daireler d join public.bloklar b on b.id = d.blok_id where d.site_id = app.site() order by b.sira, b.ad, d.kat, length(d.kapi_no), d.kapi_no;
end $$;

-- Excel'den toplu daire yükleme: ya hepsi ya hiçbiri
create or replace function public.daire_yukle(p_satirlar jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare r record; v_blok uuid; v_daire uuid; v_kisi uuid; n int := 0; i text; v_bas date;
begin
  perform app.yonetici_sart();
  for r in select * from jsonb_to_recordset(p_satirlar) as x(blok text, kat int, kapi_no text, tip text, m2 numeric, arsa_payi numeric, durum text, isi_sayac_no text,
      malik text, malik_telefon text, kiraci text, kiraci_telefon text, baslangic date) loop
    if coalesce(trim(r.blok),'') = '' or coalesce(trim(r.kapi_no),'') = '' then raise exception 'Blok ve kapı no boş olamaz.'; end if;
    insert into public.bloklar (ad, sira) values (trim(r.blok), (select count(*) from public.bloklar where site_id = app.site())) on conflict (site_id, ad) do nothing;
    select id into v_blok from public.bloklar where site_id = app.site() and ad = trim(r.blok);
    insert into public.daireler (blok_id, kat, kapi_no, tip, m2, arsa_payi, durum, isi_sayac_no)
    values (v_blok, coalesce(r.kat,0), trim(r.kapi_no), r.tip, r.m2, r.arsa_payi, coalesce(r.durum,'dolu'), r.isi_sayac_no)
    on conflict on constraint daire_benzersiz do update set kat = excluded.kat, tip = excluded.tip, m2 = excluded.m2, arsa_payi = excluded.arsa_payi, durum = excluded.durum, isi_sayac_no = excluded.isi_sayac_no
    returning id into v_daire;
    v_bas := coalesce(r.baslangic, app.bugun());
    foreach i in array array['malik','kiraci'] loop
      if coalesce(trim(case i when 'malik' then r.malik else r.kiraci end),'') <> '' and not exists (
        select 1 from public.daire_kisileri dk join public.kisiler k on k.id = dk.kisi_id where dk.daire_id = v_daire and dk.iliski = i and dk.bitis is null
          and k.ad = trim(case i when 'malik' then r.malik else r.kiraci end)) then
        insert into public.kisiler (ad, telefon) values (trim(case i when 'malik' then r.malik else r.kiraci end), case i when 'malik' then r.malik_telefon else r.kiraci_telefon end) returning id into v_kisi;
        insert into public.daire_kisileri (daire_id, kisi_id, iliski, baslangic) values (v_daire, v_kisi, i, v_bas);
      end if;
    end loop;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Kurulum: Supabase panelinde açılan ilk hesabı yönetici yapar. Yalnızca SQL ekranından çalışır.
create or replace function app.ilk_yonetici(p_eposta text, p_ad text default 'Yönetici', p_site text default 'Sitem') returns text
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_site uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(p_eposta);
  if v_user is null then raise exception 'Önce Authentication > Users ekranından % hesabını açın.', p_eposta; end if;
  if exists (select 1 from public.profiller where rol = 'yonetici') then raise exception 'Yönetici zaten tanımlı. Diğer hesapları uygulamadan açın.'; end if;
  insert into public.siteler (ad) values (p_site) returning id into v_site;
  insert into public.profiller (id, site_id, ad, eposta, rol) values (v_user, v_site, p_ad, p_eposta, 'yonetici');
  return 'Tamam. ' || p_eposta || ' artık yönetici.';
end $$;
