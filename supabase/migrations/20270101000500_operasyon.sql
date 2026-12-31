-- 5) GÜNLÜK OPERASYON: görev, talep, ziyaretçi, kargo, olay, devriye, duyuru, rezervasyon, stok
create table public.gorev_sablonlari (
  like app.sablon including all,
  baslik text not null, aciklama text, atanan_id uuid not null references public.personel(id), tekrar text not null check (tekrar in ('gunluk','haftalik','aylik')),
  gunler int[] not null default '{}', ay_gunu int check (ay_gunu between 1 and 28), kontrol_listesi text[] not null default '{}', foto_gerekli boolean not null default false, aktif boolean not null default true,
  check ((tekrar <> 'haftalik' or cardinality(gunler) > 0) and (tekrar <> 'aylik' or ay_gunu is not null))
);
create table public.gorevler (
  like app.sablon including all,
  sablon_id uuid references public.gorev_sablonlari(id), baslik text not null, aciklama text, atanan_id uuid not null references public.personel(id), son_tarih date not null default app.bugun(),
  oncelik text not null default 'normal' check (oncelik in ('dusuk','normal','acil')), kontrol_listesi jsonb not null default '[]', foto_gerekli boolean not null default false,
  durum text not null default 'yeni' check (durum in ('yeni','devam','tamam','iptal')), foto_yol text, sonuc_notu text, tamam_zamani timestamptz,
  constraint tek_tekrar unique (sablon_id, son_tarih)
);
create or replace function app.gorev_uret(p_tarih date) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.gorevler (sablon_id, baslik, aciklama, atanan_id, son_tarih, kontrol_listesi, foto_gerekli, site_id)
  select s.id, s.baslik, s.aciklama, s.atanan_id, p_tarih, coalesce((select jsonb_agg(jsonb_build_object('ad', k, 'tamam', false)) from unnest(s.kontrol_listesi) k), '[]'), s.foto_gerekli, s.site_id
  from public.gorev_sablonlari s join public.personel p on p.id = s.atanan_id and p.aktif
  where s.site_id = app.site() and s.aktif and (s.tekrar = 'gunluk' or (s.tekrar = 'haftalik' and extract(isodow from p_tarih)::int = any(s.gunler)) or (s.tekrar = 'aylik' and extract(day from p_tarih)::int = s.ay_gunu))
  on conflict on constraint tek_tekrar do nothing;
  get diagnostics n = row_count; return n;
end $$;
create or replace function app.gorev_bildir() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.sablon_id is null then perform app.bildir_personel(new.atanan_id, 'Yeni görev', new.baslik, '/islerim'); end if; return new; end $$;
create trigger gorev_bildirimi after insert on public.gorevler for each row execute function app.gorev_bildir();
create or replace function public.gorev_guncelle(p_id uuid, p_durum text, p_liste jsonb default null, p_foto text default null, p_not text default null) returns void language plpgsql security definer set search_path = '' as $$
declare g public.gorevler;
begin
  select * into g from public.gorevler where id = p_id and site_id = app.site() and (app.yonetici() or atanan_id = app.personel()) for update;
  if g.id is null then raise exception 'Görev bulunamadı.' using errcode = '42501'; end if;
  if g.durum in ('tamam','iptal') and not app.yonetici() then raise exception 'Bu görev kapatılmış.'; end if;
  if p_durum = 'iptal' and not app.yonetici() then raise exception 'Görevi yalnızca yönetici iptal eder.'; end if;
  if p_durum = 'tamam' and not app.yonetici() then
    if g.foto_gerekli and coalesce(p_foto, g.foto_yol) is null then raise exception 'Bu görev için fotoğraf ekleyin.'; end if;
    if exists (select 1 from jsonb_array_elements(coalesce(p_liste, g.kontrol_listesi)) x where not coalesce((x->>'tamam')::boolean, false)) then raise exception 'Kontrol listesinde işaretlenmemiş madde var.'; end if;
  end if;
  update public.gorevler set durum = p_durum, kontrol_listesi = coalesce(p_liste, kontrol_listesi), foto_yol = coalesce(p_foto, foto_yol), sonuc_notu = coalesce(p_not, sonuc_notu), tamam_zamani = case when p_durum = 'tamam' then now() end where id = p_id;
end $$;

create table public.talepler (
  like app.sablon including all,
  no bigint not null, daire_id uuid references public.daireler(id), konu text not null, kategori text not null default 'ariza' check (kategori in ('ariza','sikayet','oneri','istek','malzeme')), yer text, aciklama text, foto_yol text,
  oncelik text not null default 'normal' check (oncelik in ('dusuk','normal','acil')), atanan_id uuid references public.personel(id),
  durum text not null default 'yeni' check (durum in ('yeni','devam','tamam','iptal')), kapanis_zamani timestamptz, unique (site_id, no)
);
create table public.talep_hareketleri (like app.sablon including all, talep_id uuid not null references public.talepler(id), eski_durum text, yeni_durum text, atanan_id uuid references public.personel(id), notlar text, foto_yol text, yapan text);

create or replace function public.talep_ac(p_konu text, p_kategori text, p_yer text, p_aciklama text, p_oncelik text, p_foto text default null, p_daire uuid default null, p_atanan uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; r text := app.rol(); v_no bigint;
begin
  if r is null then raise exception 'Oturum gerekli.' using errcode = '42501'; end if;
  if r = 'sakin' and (p_daire is null or p_daire not in (select app.dairelerim())) then raise exception 'Kendi dairenizi seçin.' using errcode = '42501'; end if;
  if p_daire is not null and not exists (select 1 from public.daireler where id = p_daire and site_id = app.site()) then raise exception 'Daire bulunamadı.'; end if;
  if p_atanan is not null and (r not in ('yonetici','danisma') or not exists (select 1 from public.personel where id = p_atanan and site_id = app.site())) then raise exception 'Atama yetkiniz yok.' using errcode = '42501'; end if;
  perform 1 from public.siteler where id = app.site() for update;
  select coalesce(max(no),0) + 1 into v_no from public.talepler where site_id = app.site();
  insert into public.talepler (no, daire_id, konu, kategori, yer, aciklama, oncelik, foto_yol, atanan_id) values (v_no, p_daire, p_konu, p_kategori, p_yer, p_aciklama, p_oncelik, p_foto, p_atanan) returning id into v;
  insert into public.talep_hareketleri (talep_id, yeni_durum, atanan_id, yapan) values (v, 'yeni', p_atanan, (app.ben()).ad);
  if r <> 'yonetici' then perform app.bildir_yonetici(case when p_oncelik = 'acil' then 'ACİL talep' else 'Yeni talep' end, '#' || v_no || ' ' || p_konu, '/talepler'); end if;
  if p_atanan is not null then perform app.bildir_personel(p_atanan, 'Size talep atandı', '#' || v_no || ' ' || p_konu, '/talepler'); end if;
  return v;
end $$;
create or replace function public.talep_guncelle(p_id uuid, p_durum text, p_not text default null, p_atanan uuid default null, p_foto text default null, p_oncelik text default null) returns void language plpgsql security definer set search_path = '' as $$
declare t public.talepler; r text := app.rol();
begin
  select * into t from public.talepler where id = p_id and site_id = app.site() for update;
  if t.id is null or not (r in ('yonetici','danisma') or (app.calisan() and t.atanan_id = app.personel())) then raise exception 'Talep bulunamadı.' using errcode = '42501'; end if;
  if r not in ('yonetici','danisma') then p_atanan := null; p_oncelik := null; end if;
  if r = 'danisma' and p_durum in ('tamam','iptal') and t.atanan_id is distinct from app.personel() then raise exception 'Talebi atanan kişi veya yönetici kapatır.' using errcode = '42501'; end if;
  if p_atanan is not null and not exists (select 1 from public.personel where id = p_atanan and site_id = app.site()) then raise exception 'Personel bulunamadı.'; end if;
  update public.talepler set durum = p_durum, atanan_id = coalesce(p_atanan, atanan_id), oncelik = coalesce(p_oncelik, oncelik), kapanis_zamani = case when p_durum in ('tamam','iptal') then coalesce(kapanis_zamani, now()) end where id = p_id;
  insert into public.talep_hareketleri (talep_id, eski_durum, yeni_durum, atanan_id, notlar, foto_yol, yapan) values (p_id, t.durum, p_durum, p_atanan, p_not, p_foto, (app.ben()).ad);
  if p_atanan is distinct from t.atanan_id and p_atanan is not null then perform app.bildir_personel(p_atanan, 'Size talep atandı', '#' || t.no || ' ' || t.konu, '/talepler'); end if;
  if p_durum <> t.durum then
    perform app.bildir(t.created_by, 'Talebiniz güncellendi', '#' || t.no || ' ' || t.konu || ': ' || case p_durum when 'devam' then 'üzerinde çalışılıyor' when 'tamam' then 'tamamlandı' when 'iptal' then 'kapatıldı' else 'yeni' end, '/talepler');
    if p_durum = 'tamam' then perform app.bildir_yonetici('Talep tamamlandı', '#' || t.no || ' ' || t.konu, '/talepler'); end if;
  end if;
end $$;

create table public.ziyaretciler (
  like app.sablon including all,
  ad text not null, daire_id uuid references public.daireler(id), plaka text, notlar text, beklenen_tarih date,
  durum text not null default 'iceride' check (durum in ('bekleniyor','iceride','cikti','iptal')), giris timestamptz, cikis timestamptz
);
create index on public.ziyaretciler (site_id, created_at desc);
create or replace function app.ziyaret_saati() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.giris := case when new.durum = 'iceride' then now() end; new.cikis := null;
  else
    new.giris := old.giris; new.cikis := old.cikis; new.daire_id := coalesce(old.daire_id, new.daire_id);
    if new.durum = 'iceride' and old.durum = 'bekleniyor' then new.giris := now(); end if;
    if new.durum = 'cikti' and old.durum <> 'cikti' then new.cikis := now(); end if;
  end if;
  if new.durum = 'iceride' and (tg_op = 'INSERT' or old.durum = 'bekleniyor') and new.daire_id is not null then perform app.bildir_daire(new.daire_id, 'Ziyaretçiniz geldi', new.ad || ' giriş yaptı.', '/misafir'); end if;
  return new;
end $$;
create trigger ziyaret_saati before insert or update on public.ziyaretciler for each row execute function app.ziyaret_saati();

create table public.kargolar (
  like app.sablon including all,
  daire_id uuid not null references public.daireler(id), alici text, firma text, tur text not null default 'kargo' check (tur in ('kargo','emanet')), notlar text, foto_yol text,
  durum text not null default 'bekliyor' check (durum in ('bekliyor','teslim_edildi')), teslim_alan text, teslim_zamani timestamptz
);
create or replace function app.kargo_islem() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.durum := 'bekliyor'; new.teslim_zamani := null; perform app.bildir_daire(new.daire_id, 'Kargonuz geldi', coalesce(new.firma,'Kargo') || ' danışmada sizi bekliyor.', '/misafir');
  elsif new.durum = 'teslim_edildi' and old.durum = 'bekliyor' then
    if coalesce(trim(new.teslim_alan),'') = '' then raise exception 'Teslim alan kişiyi yazın.'; end if;
    new.teslim_zamani := now();
  end if;
  return new;
end $$;
create trigger kargo_islem before insert or update on public.kargolar for each row execute function app.kargo_islem();

create table public.olaylar (like app.sablon including all, tur text not null, aciklama text not null, onem text not null default 'normal' check (onem in ('dusuk','normal','acil')), foto_yol text, yazan text not null default (app.ben()).ad);
create or replace function app.olay_bildir() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.onem = 'acil' then perform app.bildir_yonetici('ACİL olay kaydı', new.tur || ': ' || new.aciklama, '/operasyon'); end if; return new; end $$;
create trigger olay_bildirimi after insert on public.olaylar for each row execute function app.olay_bildir();
create table public.devriye_noktalari (like app.sablon including all, ad text not null, sira int not null default 0, aktif boolean not null default true);
create table public.devriyeler (like app.sablon including all, nokta_id uuid not null references public.devriye_noktalari(id), sorun boolean not null default false, aciklama text, foto_yol text, yazan text not null default (app.ben()).ad, check (not sorun or aciklama is not null));

create table public.duyurular (like app.sablon including all, baslik text not null, metin text not null, hedef text not null default 'herkes' check (hedef in ('herkes','blok','rol')), blok_id uuid references public.bloklar(id), rol text, bitis date, onemli boolean not null default false,
  check ((hedef <> 'blok' or blok_id is not null) and (hedef <> 'rol' or rol is not null)));
create table public.duyuru_okumalari (like app.sablon including all, duyuru_id uuid not null references public.duyurular(id) on delete cascade, kullanici_id uuid not null default auth.uid() references auth.users(id) on delete cascade, unique (duyuru_id, kullanici_id));
create or replace function app.duyuru_hedefi(d public.duyurular, p public.profiller) returns boolean language sql stable security definer set search_path = '' as $$
  select d.hedef = 'herkes' or (d.hedef = 'rol' and d.rol = p.rol) or (d.hedef = 'blok' and exists (select 1 from public.daire_kisileri k join public.daireler x on x.id = k.daire_id where k.kisi_id = p.kisi_id and x.blok_id = d.blok_id and (k.bitis is null or k.bitis >= app.bugun()))) $$;
create or replace function app.duyuru_gonder() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform app.bildir(p.id, 'Duyuru: ' || new.baslik, left(new.metin, 140), '/duyurular') from public.profiller p where p.site_id = new.site_id and p.rol <> 'yonetici' and app.duyuru_hedefi(new, p); return new; end $$;
create trigger duyuru_gonder after insert on public.duyurular for each row execute function app.duyuru_gonder();
create or replace function public.duyuru_okundu_sayilari() returns table (duyuru_id uuid, okuyan bigint, hedef bigint) language plpgsql stable security definer set search_path = '' as $$
begin perform app.yonetici_sart(); return query select d.id, (select count(*) from public.duyuru_okumalari o where o.duyuru_id = d.id), (select count(*) from public.profiller p where p.site_id = d.site_id and p.aktif and p.rol <> 'yonetici' and app.duyuru_hedefi(d, p)) from public.duyurular d where d.site_id = app.site(); end $$;

create table public.ortak_alanlar (like app.sablon including all, ad text not null, kurallar text, aktif boolean not null default true);
create table public.rezervasyonlar (like app.sablon including all, alan_id uuid not null references public.ortak_alanlar(id), daire_id uuid not null references public.daireler(id), tarih date not null, baslangic time not null, bitis time not null check (bitis > baslangic), notlar text, durum text not null default 'aktif' check (durum in ('aktif','iptal')));
create or replace function app.rezervasyon_denetle() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.durum = 'aktif' then
    perform 1 from public.ortak_alanlar where id = new.alan_id for update;
    if exists (select 1 from public.rezervasyonlar r where r.alan_id = new.alan_id and r.tarih = new.tarih and r.durum = 'aktif' and r.id <> new.id and r.baslangic < new.bitis and r.bitis > new.baslangic) then raise exception 'Bu saat aralığı dolu.'; end if;
  end if;
  return new;
end $$;
create trigger rezervasyon_denetimi before insert or update on public.rezervasyonlar for each row execute function app.rezervasyon_denetle();
create or replace function public.dolu_saatler(p_bas date) returns table (alan_id uuid, tarih date, baslangic time, bitis time) language sql stable security definer set search_path = '' as $$
  select r.alan_id, r.tarih, r.baslangic, r.bitis from public.rezervasyonlar r where r.site_id = app.site() and app.rol() is not null and r.durum = 'aktif' and r.tarih >= p_bas order by r.tarih, r.baslangic $$;

create table public.demirbaslar (like app.sablon including all, ad text not null, yer text, seri_no text, alis_tarihi date, garanti_bitis date, sonraki_bakim date, deger bigint, notlar text);
create table public.stok_urunleri (like app.sablon including all, ad text not null, birim text not null default 'adet', asgari numeric not null default 0, aktif boolean not null default true);
create table public.stok_hareketleri (like app.sablon including all, urun_id uuid not null references public.stok_urunleri(id), miktar numeric not null check (miktar <> 0), aciklama text, yapan text not null default (app.ben()).ad);
create view public.stok_durum with (security_invoker = true) as select u.*, coalesce((select sum(h.miktar) from public.stok_hareketleri h where h.urun_id = u.id),0) miktar from public.stok_urunleri u;
create or replace function public.stok_isle(p_urun uuid, p_miktar numeric, p_aciklama text) returns void language plpgsql security definer set search_path = '' as $$
declare u public.stok_urunleri; k numeric;
begin
  if not (app.yonetici() or app.rol() = 'kapici') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  if p_miktar > 0 and not app.yonetici() then raise exception 'Stok girişini yönetici yapar.' using errcode = '42501'; end if;
  select * into u from public.stok_urunleri where id = p_urun and site_id = app.site() for update;
  if u.id is null then raise exception 'Ürün bulunamadı.'; end if;
  select coalesce(sum(miktar),0) + p_miktar into k from public.stok_hareketleri where urun_id = p_urun;
  if k < 0 then raise exception 'Stokta yeterli ürün yok.'; end if;
  insert into public.stok_hareketleri (urun_id, miktar, aciklama) values (p_urun, p_miktar, p_aciklama);
  if k <= u.asgari and k - p_miktar > u.asgari then perform app.bildir_yonetici('Stok azaldı', u.ad || ': ' || k || ' ' || u.birim || ' kaldı.', '/demirbas'); end if;
end $$;

-- Personelin iş arkadaşlarını yalnızca ad ve görevle görmesi için
create or replace function public.ekip() returns table (id uuid, ad text, gorev text) language sql stable security definer set search_path = '' as $$
  select p.id, p.ad, p.gorev from public.personel p where p.site_id = app.site() and p.aktif and (app.yonetici() or app.calisan()) order by p.gorev, p.sira, p.ad $$;
