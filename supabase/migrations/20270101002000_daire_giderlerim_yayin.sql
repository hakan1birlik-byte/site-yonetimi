-- 20) DAİRE GİDERLERİM (yalnızca ekleyen kiracı görür), HERKESE YAYIN BİLDİRİMİ, TELEFON BİLDİRİMİ KUYRUĞU, geriye dönük vardiya

-- Yasal metinler: yeni işlenen veriler. Yönetici metni kendi kaydettiyse yalnızca bu cümleler eklenir.
do $$ declare t text; begin
  foreach t in array array['app.ayar_varsayilan','public.ayarlar'] loop
    execute format($q$update %s set deger = deger || jsonb_build_object(
      'metin', replace(replace(replace(deger->>'metin',
        'bildirdiğiniz misafirler ve kargo kayıtları; giriş, başvuru', 'bildirdiğiniz misafirler ve kargo kayıtları; kiracıysanız Daire Giderlerim bölümüne kendi eklediğiniz kira sözleşmesi, fatura ve tutarlar; bildirimleri açarsanız cihazınızın bildirim adresi; giriş, başvuru'),
        'Borcunuzu görevliler ve diğer sakinler göremez.', 'Borcunuzu görevliler ve diğer sakinler göremez. Daire Giderlerim bölümündeki kayıt ve belgelerinizi uygulamada yalnızca siz görürsünüz; yönetici ve görevliler göremez. Bildirimleri açarsanız bildirim, tarayıcınızı veya telefonunuzu sağlayan şirketin (Google, Apple, Mozilla veya Microsoft) hizmetiyle şifreli olarak iletilir.'),
        'Daireden ayrılan kişinin plakası silinir.', 'Daireden ayrılan kişinin plakası silinir. Daire Giderlerim kayıtlarınızı istediğiniz zaman kendiniz silebilirsiniz.'),
      'metin_calisan', replace(replace(deger->>'metin_calisan',
        'uygulamada yaptığınız kayıtlar; giriş, başvuru', 'uygulamada yaptığınız kayıtlar; bildirimleri açarsanız cihazınızın bildirim adresi; giriş, başvuru'),
        'izninizin nedenini göremez.', 'izninizin nedenini göremez. Bildirimleri açarsanız bildirim, tarayıcınızı veya telefonunuzu sağlayan şirketin (Google, Apple, Mozilla veya Microsoft) hizmetiyle şifreli olarak iletilir.'))
      where anahtar = 'kvkk' and deger ? 'metin' and deger ? 'metin_calisan'$q$, t);
  end loop;
end $$;

-- Sitenin gelir ve gideri artık yalnızca yöneticiye açık
do $$ declare t text := pg_get_functiondef('public.gelir_gider(date,date)'::regprocedure); eski text := 'app.rol() not in (''yonetici'',''sakin'') or app.rol() is null'; begin
  if position(eski in t) = 0 then raise exception 'gelir_gider beklenen biçimde değil'; end if;
  execute replace(t, eski, 'app.rol() is distinct from ''yonetici''');
end $$;

-- ---- Daire Giderlerim ----
create or replace function app.kiraci_mi(p_daire uuid default null) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiller p join public.daire_kisileri k on k.kisi_id = p.kisi_id where p.id = auth.uid() and p.aktif and p.rol = 'sakin' and k.iliski = 'kiraci' and (k.bitis is null or k.bitis >= app.bugun()) and (p_daire is null or k.daire_id = p_daire)) $$;
revoke all on function app.kiraci_mi(uuid) from public, anon;
grant execute on function app.kiraci_mi(uuid) to authenticated, service_role;

create table public.daire_giderleri (like app.sablon including all, kullanici_id uuid not null default auth.uid() references auth.users(id) on delete cascade, daire_id uuid not null references public.daireler(id),
  tur text not null check (tur in ('sozlesme','kira','elektrik','su','internet','dogalgaz','diger')), ad text check (length(ad) <= 80), donem date check (extract(day from donem) = 1), tutar bigint check (tutar between 0 and 100000000000), son_odeme date, odendi boolean not null default false,
  baslangic date, bitis date, dosya_yol text, aciklama text check (length(aciklama) <= 1000),
  constraint daire_giderleri_site_fk foreign key (site_id) references public.siteler(id), check (bitis is null or baslangic is null or bitis >= baslangic), check (tur = 'sozlesme' or donem is not null),
  check (dosya_yol is null or dosya_yol like site_id::text || '/daire-gider/' || kullanici_id::text || '/%'));
create index on public.daire_giderleri (kullanici_id, donem desc);
create index on public.daire_giderleri (daire_id);
alter table public.daire_giderleri enable row level security;
revoke all on public.daire_giderleri from anon, authenticated;
grant select, delete, insert, update (tur, ad, donem, tutar, son_odeme, odendi, baslangic, bitis, dosya_yol, aciklama) on public.daire_giderleri to authenticated;
grant all on public.daire_giderleri to service_role;
-- Yönetici dahil başka kimse göremez; işlem geçmişine ve yedeğe de yazılmaz
create policy oku on public.daire_giderleri for select to authenticated using (kullanici_id = (select auth.uid()));
create policy ekle on public.daire_giderleri for insert to authenticated with check (site_id = (select app.site()) and kullanici_id = (select auth.uid()) and app.kiraci_mi(daire_id));
create policy degistir on public.daire_giderleri for update to authenticated using (kullanici_id = (select auth.uid())) with check (kullanici_id = (select auth.uid()));
create policy sil on public.daire_giderleri for delete to authenticated using (kullanici_id = (select auth.uid()));
create trigger a_sahip_koru before insert or update on public.daire_giderleri for each row execute function app.sahip_koru();

do $$ declare t text := pg_get_functiondef('app.dosya_gorur(text)'::regprocedure); eski text := 'if r = ''yonetici'' or k[3]'; begin
  if position(eski in t) = 0 then raise exception 'dosya_gorur beklenen biçimde değil'; end if;
  execute replace(t, eski, 'if k[2] = ''daire-gider'' then return k[3] = auth.uid()::text; end if; -- kiracının özel belgesi: yönetici dahil kimse açamaz
  ' || eski);
  t := pg_get_functiondef('public.ben()'::regprocedure);
  if position('''yasal_eksik'',' in t) = 0 then raise exception 'ben beklenen biçimde değil'; end if;
  execute replace(t, '''yasal_eksik'',', '''kiraci'', app.kiraci_mi(), ''yasal_eksik'',');
end $$;
create policy "kendi gider belgesini silme" on storage.objects for delete to authenticated using (bucket_id = 'belgeler' and (storage.foldername(name))[1] = app.site()::text and (storage.foldername(name))[2] = 'daire-gider' and (storage.foldername(name))[3] = auth.uid()::text);

-- ---- Yönetici yayınları: duyuru, anket, genel kurul çağrısı. Yayınlayan dışında bütün açık hesaplara gider. ----
create or replace function app.yayin_bildir(p_site uuid, p_baslik text, p_metin text, p_link text) returns void language sql security definer set search_path = '' as $$
  insert into public.bildirimler (kullanici_id, baslik, metin, baglanti, site_id) select p.id, p_baslik, p_metin, p_link, p.site_id from public.profiller p where p.site_id = p_site and p.aktif and p.id is distinct from auth.uid() $$;
create or replace function app.duyuru_gonder() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.bildirimler (kullanici_id, baslik, metin, baglanti, site_id) select p.id, case when new.onemli then 'Önemli duyuru: ' else 'Duyuru: ' end || new.baslik, left(new.metin, 140), '/duyurular', p.site_id
    from public.profiller p where p.site_id = new.site_id and p.aktif and p.id is distinct from auth.uid() and app.duyuru_hedefi(new, p);
  return new; end $$;
create or replace function app.anket_gonder() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.aktif then perform app.yayin_bildir(new.site_id, 'Yeni anket: ' || new.soru, coalesce(nullif(left(new.aciklama, 140),''), 'Anketi açmak için dokunun.') || case when new.bitis is not null then ' Son gün ' || to_char(new.bitis,'DD.MM.YYYY') || '.' else '' end, '/duyurular?sekme=anket'); end if; return new; end $$;
create trigger anket_gonder after insert on public.anketler for each row execute function app.anket_gonder();
create or replace function app.toplanti_gonder() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.tarih > now() then perform app.yayin_bildir(new.site_id, 'Genel kurul toplantısı', to_char(new.tarih at time zone 'Europe/Istanbul','DD.MM.YYYY HH24:MI') || coalesce(', ' || nullif(new.yer,''), '') || coalesce('. Gündem: ' || nullif(left(new.gundem, 300),''), ''), '/duyurular'); end if; return new; end $$;
create trigger toplanti_gonder after insert on public.toplantilar for each row execute function app.toplanti_gonder();
revoke all on function app.yayin_bildir(uuid,text,text,text), app.duyuru_gonder(), app.anket_gonder(), app.toplanti_gonder() from public, anon, authenticated;
-- Bildirimi alan çalışan anketi açabilsin; oyu yine yalnızca sakin verir
drop policy oku on public.anketler;
create policy oku on public.anketler for select to authenticated using (site_id = (select app.site()) and (select app.rol()) is not null);

-- ---- Telefon bildirimi ----
create table public.push_abonelikleri (id uuid primary key default gen_random_uuid(), kullanici_id uuid not null references auth.users(id) on delete cascade, uc text not null unique, p256dh text not null check (length(p256dh) between 80 and 100), auth text not null check (length(auth) between 16 and 40), created_at timestamptz not null default now(),
  check (length(uc) < 2000 and uc ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/')); -- yalnızca bilinen bildirim hizmetleri
create index on public.push_abonelikleri (kullanici_id);
alter table public.push_abonelikleri enable row level security;
revoke all on public.push_abonelikleri from anon, authenticated;
grant all on public.push_abonelikleri to service_role;
create table app.push_anahtar (tek boolean primary key default true check (tek), acik text not null, gizli jsonb not null, adres text not null);
alter table app.push_anahtar enable row level security;
revoke all on app.push_anahtar from public, anon, authenticated;
alter table public.bildirimler add column push_zamani timestamptz;
update public.bildirimler set push_zamani = created_at; -- eskiler yeniden gönderilmez
create index bildirim_kuyrugu on public.bildirimler (created_at) where push_zamani is null;

create or replace function public.push_abone(p_uc text, p_p256dh text, p_auth text, p_ilk boolean default false) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.rol() is null then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  delete from public.push_abonelikleri where id in (select id from public.push_abonelikleri where kullanici_id = auth.uid() and uc <> p_uc order by created_at desc offset 9); -- kişi başına en çok 10 cihaz
  insert into public.push_abonelikleri (kullanici_id, uc, p256dh, auth) values (auth.uid(), p_uc, p_p256dh, p_auth) on conflict (uc) do update set kullanici_id = excluded.kullanici_id, p256dh = excluded.p256dh, auth = excluded.auth;
  if p_ilk then perform app.bildir(auth.uid(), 'Bildirimler açıldı', 'Duyuru ve anketler artık bu cihaza da gelecek.', '/duyurular'); end if;
end $$;
create or replace function public.push_birak(p_uc text) returns void language sql security definer set search_path = '' as $$ delete from public.push_abonelikleri where uc = p_uc and kullanici_id = auth.uid() $$;
-- Gönderilecekleri alır ve alındı yazar: aynı bildirim iki kez gitmez. Kilit ekranında kişisel ayrıntı görünmesin diye metin yalnızca yayınlarda gönderilir.
create or replace function public.push_al() returns table (abonelik uuid, uc text, p256dh text, auth text, bildirim uuid, baslik text, metin text, baglanti text) language sql security definer set search_path = '' as $$
  with s as (select b.id from public.bildirimler b where b.push_zamani is null and b.created_at > now() - interval '1 hour' order by b.created_at limit 300 for update skip locked),
    u as (update public.bildirimler b set push_zamani = now() from s where b.id = s.id returning b.*)
  select a.id, a.uc, a.p256dh, a.auth, u.id, u.baslik, case when u.baglanti like '/duyurular%' then u.metin end, u.baglanti from u join public.push_abonelikleri a on a.kullanici_id = u.kullanici_id $$;
create or replace function public.push_sil(p_idler uuid[]) returns void language sql security definer set search_path = '' as $$ delete from public.push_abonelikleri where id = any(p_idler) $$;
create or replace function public.push_anahtar(p_acik text default null, p_gizli jsonb default null, p_adres text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_acik is not null then insert into app.push_anahtar (acik, gizli, adres) values (p_acik, p_gizli, p_adres) on conflict (tek) do nothing; end if;
  return (select jsonb_build_object('acik', acik, 'gizli', gizli) from app.push_anahtar);
end $$;
revoke all on function public.push_abone(text,text,text,boolean), public.push_birak(text), public.push_al(), public.push_sil(uuid[]), public.push_anahtar(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.push_abone(text,text,text,boolean), public.push_birak(text) to authenticated;
grant execute on function public.push_abone(text,text,text,boolean), public.push_birak(text), public.push_al(), public.push_sil(uuid[]), public.push_anahtar(text,jsonb,text) to service_role;

-- Bittikten sonra girilen vardiyada giriş kaydı aranmaz: "gelmedi" sayılmaz
create or replace view public.mesai_karsilastirma with (security_invoker = true) as
select v.id vardiya_id, v.site_id, v.personel_id, v.tarih, v.tur_id, v.baslangic, v.bitis, v.ara_dk, m.id mesai_id, m.giris, m.cikis, m.duzeltildi,
  case when m.id is null then case when v.created_at > v.bitis then 'kayit_yok' when now() > v.bitis then 'gelmedi' when now() > v.baslangic + make_interval(mins => (a.k->>'gec_dk')::int) then 'gecikiyor' when now() >= v.baslangic then 'bekleniyor' else 'planli' end
       when m.cikis is null and now() > v.bitis + interval '2 hours' then 'cikis_unutuldu'
       when m.giris > v.baslangic + make_interval(mins => (a.k->>'tolerans_dk')::int) and m.cikis < v.bitis - make_interval(mins => (a.k->>'tolerans_dk')::int) then 'gec_ve_erken'
       when m.giris > v.baslangic + make_interval(mins => (a.k->>'tolerans_dk')::int) then 'gec_geldi'
       when m.cikis < v.bitis - make_interval(mins => (a.k->>'tolerans_dk')::int) then 'erken_cikti'
       when m.cikis is null then 'gorevde' else 'tamam' end sonuc
from public.vardiyalar v left join lateral (select * from public.mesai_kayitlari x where x.vardiya_id = v.id order by x.giris limit 1) m on true cross join (select app.ayar('mesai') k) a;
