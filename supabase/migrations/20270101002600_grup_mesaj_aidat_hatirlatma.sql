-- 26) GÖREVLİLER GRUBU, SAKİNLERE AİDAT HATIRLATMASI, DAİRE GİDERLERİNDE TEBAŞ VE YALNIZCA KİRACIYA KİRA
do $$ declare t text; begin
  foreach t in array array['app.ayar_varsayilan','public.ayarlar'] loop
    execute format($q$update %s set deger = jsonb_set(deger, '{metin_calisan}', to_jsonb(replace(deger->>'metin_calisan', 'mesajları uygulamada yalnızca siz ve yazıştığınız kişi görür.', 'mesajları uygulamada yalnızca siz ve yazıştığınız kişi görür. Görevliler grubuna yazdıklarınızı yönetici ve bütün görevliler görür.'))) where anahtar = 'kvkk' and deger ? 'metin_calisan'$q$, t);
    execute format($q$update %s set deger = '{"uygulama_acik":true,"uygulama":"Sayın Hanedar Sekizevler sakini, aidat ödememizi lütfen geciktirmeyelim. Teşekkürler, Yönetim"}'::jsonb || deger where anahtar = 'hatirlatma'$q$, t);
  end loop;
end $$;

-- ---- Görevliler grubu: yönetici, danışma, güvenlik ve bina görevlisi. Sakinler göremez. ----
create table public.grup_mesajlari (id uuid primary key default gen_random_uuid(), site_id uuid not null references public.siteler(id), created_at timestamptz not null default now(), gonderen uuid references auth.users(id) on delete set null, gonderen_ad text not null, metin text not null check (length(metin) between 1 and 1000));
create index on public.grup_mesajlari (site_id, created_at desc);
create index on public.grup_mesajlari (gonderen, created_at desc);
create table public.grup_okuma (kullanici_id uuid primary key references auth.users(id) on delete cascade, zaman timestamptz not null default now());
alter table public.grup_mesajlari enable row level security;
alter table public.grup_okuma enable row level security;
revoke all on public.grup_mesajlari, public.grup_okuma from anon, authenticated;
grant select on public.grup_mesajlari to authenticated;
grant all on public.grup_mesajlari, public.grup_okuma to service_role;
create policy oku on public.grup_mesajlari for select to authenticated using (site_id = (select app.site()) and (select app.rol()) in ('yonetici','danisma','guvenlik','kapici'));

create or replace function app.grup_uyesi() returns public.profiller language plpgsql stable security definer set search_path = '' as $$
declare b public.profiller := app.ben();
begin
  if b.id is null or b.rol not in ('yonetici','danisma','guvenlik','kapici') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return b;
end $$;
create or replace function public.grup_gonder(p_metin text) returns void language plpgsql security definer set search_path = '' as $$
declare b public.profiller := app.grup_uyesi(); m text := trim(coalesce(p_metin,'')); a text;
begin
  if length(m) not between 1 and 1000 then raise exception 'Mesaj en çok 1000 karakter olabilir.'; end if;
  if (select count(*) from public.grup_mesajlari where gonderen = b.id and created_at > now() - interval '10 minutes') >= 30 then raise exception 'Çok fazla mesaj gönderdiniz. Biraz sonra yeniden deneyin.'; end if;
  a := case when b.rol = 'yonetici' then 'Yönetici' else coalesce((select x.ad from public.personel x where x.id = b.personel_id), b.ad) end;
  insert into public.grup_mesajlari (site_id, gonderen, gonderen_ad, metin) values (b.site_id, b.id, a, m);
  insert into public.grup_okuma (kullanici_id) values (b.id) on conflict (kullanici_id) do update set zaman = now();
  perform app.bildir(p.id, 'Görevliler grubu: ' || a, left(m, 140), '/mesajlar?kisi=grup') from public.profiller p where p.site_id = b.site_id and p.aktif and p.id <> b.id and p.rol in ('yonetici','danisma','guvenlik','kapici');
end $$;
create or replace function public.grup_okundu() returns void language plpgsql security definer set search_path = '' as $$
declare b public.profiller := app.grup_uyesi();
begin
  insert into public.grup_okuma (kullanici_id) values (b.id) on conflict (kullanici_id) do update set zaman = now();
  update public.bildirimler set okundu = true where kullanici_id = b.id and not okundu and baglanti = '/mesajlar?kisi=grup';
end $$;
-- Herkes kendi mesajını, yönetici bütün mesajları siler; silinen mesaj gruptaki herkesten kalkar
create or replace function public.grup_sil(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b public.profiller := app.grup_uyesi();
begin
  delete from public.grup_mesajlari where id = p_id and site_id = b.site_id and (gonderen = b.id or b.rol = 'yonetici');
  if not found then raise exception 'Yalnızca kendi mesajınızı silebilirsiniz.' using errcode = '42501'; end if;
end $$;
create or replace function public.grup_ozet() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b public.profiller := app.grup_uyesi(); o timestamptz := (select zaman from public.grup_okuma where kullanici_id = b.id);
begin
  return jsonb_build_object(
    'uyeler', (select coalesce(jsonb_agg(u.ad order by u.s, u.ad), '[]') from (select case when p.rol = 'yonetici' then 'Yönetici' else coalesce(x.ad, p.ad) end ad, case when p.rol = 'yonetici' then 0 else 1 end s from public.profiller p left join public.personel x on x.id = p.personel_id where p.site_id = b.site_id and p.aktif and p.rol in ('yonetici','danisma','guvenlik','kapici')) u),
    'son', (select jsonb_build_object('ad', m.gonderen_ad, 'metin', m.metin, 'benim', m.gonderen is not distinct from b.id) from public.grup_mesajlari m where m.site_id = b.site_id order by m.created_at desc limit 1),
    'okunmamis', (select count(*) from public.grup_mesajlari m where m.site_id = b.site_id and m.gonderen is distinct from b.id and m.created_at > coalesce(o, b.created_at)));
end $$;
revoke all on function app.grup_uyesi() from public, anon, authenticated;
revoke all on function public.grup_gonder(text), public.grup_okundu(), public.grup_sil(uuid), public.grup_ozet() from public, anon;
grant execute on function public.grup_gonder(text), public.grup_okundu(), public.grup_sil(uuid), public.grup_ozet() to authenticated, service_role;
create or replace function app.mesaj_temizle() returns void language sql security definer set search_path = '' as $$
  delete from public.mesajlar m where m.created_at < now() - interval '180 days' and not exists (select 1 from public.mesaj_arsivi a where (a.kullanici_id = m.gonderen and a.kisi = m.alici and not m.gonderen_sildi) or (a.kullanici_id = m.alici and a.kisi = m.gonderen and not m.alici_sildi));
  delete from public.grup_mesajlari where created_at < now() - interval '180 days' $$;

-- ---- Aidat hatırlatması: son ödeme gününden önce bütün sakin hesaplarına tek mesaj. Görevlilere ve yöneticiye gitmez. ----
-- Ayın aidatı borçlandırıldıysa onun son ödeme günü, borçlandırılmadıysa ayarlardaki gün esas alınır.
create or replace function app.aidat_hatirlat() returns void language plpgsql security definer set search_path = '' as $$
declare s record; h jsonb; t date; d date; gonder boolean;
begin
  for s in select id from public.siteler loop
    perform set_config('app.site', s.id::text, true);
    h := app.ayar('hatirlatma'); t := app.bugun() + coalesce((h->>'once_gun')::int, 1); d := date_trunc('month', t)::date;
    continue when not coalesce((h->>'uygulama_acik')::boolean, true) or coalesce(trim(h->>'uygulama'), '') = '';
    if exists (select 1 from public.tahakkuklar x where x.site_id = s.id and x.kalem = 'aidat' and x.donem = d and x.durum = 'aktif') then
      gonder := exists (select 1 from public.tahakkuklar x where x.site_id = s.id and x.kalem = 'aidat' and x.durum = 'aktif' and x.vade = t);
    else gonder := extract(day from t) = (app.ayar('aidat')->>'son_odeme_gunu')::int; end if;
    if gonder then perform app.bildir(p.id, 'Aidat hatırlatması', h->>'uygulama', '/borcum', 'aidat-hatirlat-' || t) from public.profiller p where p.site_id = s.id and p.rol = 'sakin' and p.aktif; end if;
  end loop;
  perform set_config('app.site', '', true);
end $$;
revoke all on function app.aidat_hatirlat() from public, anon, authenticated;
do $$ begin if exists (select 1 from pg_namespace where nspname = 'cron') then perform cron.schedule('aidat-hatirlat', '0 7 * * *', 'select app.aidat_hatirlat()'); end if; end $$; -- Türkiye saatiyle 10.00
-- Bu mesaj herkese aynıdır, kişisel bilgi taşımaz; telefonda metniyle görünür
create or replace function public.push_al() returns table (abonelik uuid, uc text, p256dh text, auth text, bildirim uuid, baslik text, metin text, baglanti text) language sql security definer set search_path = '' as $$
  with s as (select b.id from public.bildirimler b where b.push_zamani is null and b.created_at > now() - interval '1 hour' order by b.created_at limit 300 for update skip locked),
    u as (update public.bildirimler b set push_zamani = now() from s where b.id = s.id returning b.*)
  select a.id, a.uc, a.p256dh, a.auth, u.id, u.baslik, case when u.baglanti like '/duyurular%' or u.tekil like 'aidat-hatirlat-%' then u.metin end, u.baglanti from u join public.push_abonelikleri a on a.kullanici_id = u.kullanici_id $$;

-- ---- Daire giderleri: TEBAŞ eklendi; kira ve kira sözleşmesini yalnızca o dairenin kiracısı ekler ----
alter table public.daire_giderleri drop constraint daire_giderleri_tur_check;
alter table public.daire_giderleri add constraint daire_giderleri_tur_check check (tur in ('sozlesme','kira','elektrik','tebas','su','internet','dogalgaz','diger'));
create or replace function app.kiraci_mi(p_daire uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiller p join public.daire_kisileri k on k.kisi_id = p.kisi_id where p.id = auth.uid() and p.aktif and p.rol = 'sakin' and k.iliski = 'kiraci' and (k.bitis is null or k.bitis >= app.bugun()) and k.daire_id = p_daire) $$;
revoke all on function app.kiraci_mi(uuid) from public, anon;
grant execute on function app.kiraci_mi(uuid) to authenticated, service_role;
drop policy ekle on public.daire_giderleri;
create policy ekle on public.daire_giderleri for insert to authenticated with check (site_id = (select app.site()) and kullanici_id = (select auth.uid()) and app.gider_ekler(daire_id) and (tur not in ('sozlesme','kira') or app.kiraci_mi(daire_id)));
