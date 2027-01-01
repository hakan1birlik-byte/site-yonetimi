-- 24) OLAY VE BİLDİRİM SİLME, ŞU AN NÖBETTE OLAN GÖREVLİ, UYGULAMA İÇİ MESAJ
do $$ declare t text; begin
  foreach t in array array['app.ayar_varsayilan','public.ayarlar'] loop
    execute format($q$update %s set deger = deger || jsonb_build_object(
      'metin', replace(replace(replace(deger->>'metin', 'arıza ve istekleriniz; ', 'arıza ve istekleriniz; nöbetteki görevliyle mesajlarınız; '),
        'Borcunuzu görevliler ve diğer sakinler göremez.', 'Borcunuzu görevliler ve diğer sakinler göremez. Mesajlarınızı uygulamada yalnızca siz ve yazıştığınız kişi görür.'),
        'Daireden ayrılan kişinin plakası silinir.', 'Daireden ayrılan kişinin plakası silinir. Mesajlar 180 gün sonra silinir.'),
      'metin_calisan', replace(replace(replace(deger->>'metin_calisan', 'uygulamada yaptığınız kayıtlar; ', 'uygulamada yaptığınız kayıtlar; uygulama içi mesajlarınız; '),
        'izninizin nedenini göremez.', 'izninizin nedenini göremez. Nöbette olduğunuz sürece adınızı ve nöbet saatinizi daire sakinleri görür ve size mesaj yazabilir; mesajları uygulamada yalnızca siz ve yazıştığınız kişi görür.'),
        'Çalışma kayıtları ilgili', 'Mesajlar 180 gün sonra silinir. Çalışma kayıtları ilgili'))
      where anahtar = 'kvkk' and deger ? 'metin' and deger ? 'metin_calisan'$q$, t);
  end loop;
end $$;

-- ---- Olay kaydını yalnızca yönetici siler; silinen kayıt işlem geçmişinde kalır ----
grant delete on public.olaylar to authenticated;
create policy sil on public.olaylar for delete to authenticated using (site_id = (select app.site()) and (select app.yonetici()));
do $$ begin if not exists (select 1 from pg_trigger where tgrelid = 'public.olaylar'::regclass and tgname = 'z_gecmis') then create trigger z_gecmis after insert or update or delete on public.olaylar for each row execute function app.gecmise_yaz(); end if; end $$;
create policy "yonetici olay fotografi silme" on storage.objects for delete to authenticated using (bucket_id = 'belgeler' and (select app.yonetici()) and (storage.foldername(name))[1] = app.site()::text and (storage.foldername(name))[2] = 'olay');

-- ---- Bildirim silme. Tekrarı engellenen bildirimler (tekil) gizlenir; silinseydi beş dakika sonra yeniden gelirdi. ----
alter table public.bildirimler add column silindi boolean not null default false;
drop policy oku on public.bildirimler;
create policy oku on public.bildirimler for select to authenticated using (site_id = (select app.site()) and kullanici_id = (select auth.uid()) and not silindi);
create or replace function public.bildirim_sil(p_id uuid default null) returns void language sql security definer set search_path = '' as $$
  delete from public.bildirimler where kullanici_id = auth.uid() and tekil is null and (p_id is null or id = p_id);
  update public.bildirimler set silindi = true, okundu = true where kullanici_id = auth.uid() and not silindi and (p_id is null or id = p_id) $$;

-- ---- Şu an nöbette: yayınlanmış plandaki danışma ve güvenlik; planda kimse yoksa göreve giriş yapmış olan ----
create or replace function app.nobetciler(p_site uuid) returns table (kullanici_id uuid, personel_id uuid, ad text, baslangic timestamptz, bitis timestamptz, giris timestamptz) language sql stable security definer set search_path = '' as $$
  with p as (select x.id, x.ad, x.sira, (select m.giris from public.mesai_kayitlari m where m.personel_id = x.id and m.cikis is null and m.giris > now() - interval '16 hours' order by m.giris desc limit 1) giris from public.personel x where x.site_id = p_site and x.aktif and x.gorev in ('danisma','guvenlik')),
    plan as (select p.id, v.baslangic, v.bitis from p join public.vardiyalar v on v.personel_id = p.id and now() >= v.baslangic and now() < v.bitis
      where exists (select 1 from public.vardiya_planlari l where l.site_id = p_site and l.durum = 'yayinda' and l.ay = date_trunc('month', v.tarih)::date) and not exists (select 1 from public.izinler i where i.personel_id = p.id and i.durum = 'onayli' and v.tarih between i.baslangic and i.bitis))
  select (select h.id from public.profiller h where h.personel_id = p.id and h.aktif and h.rol in ('danisma','guvenlik') limit 1), p.id, p.ad, plan.baslangic, plan.bitis, p.giris
  from p left join plan on plan.id = p.id where plan.id is not null or (p.giris is not null and not exists (select 1 from plan)) order by p.sira, p.ad $$;
create or replace function public.nobetci() returns table (kullanici_id uuid, ad text, baslangic timestamptz, bitis timestamptz, giris timestamptz) language plpgsql stable security definer set search_path = '' as $$
begin
  if app.rol() is null then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return query select n.kullanici_id, n.ad, n.baslangic, n.bitis, n.giris from app.nobetciler(app.site()) n;
end $$;

-- ---- Mesajlar: yalnızca yazan ve alan görür, kimse değiştiremez ----
create table public.mesajlar (id uuid primary key default gen_random_uuid(), site_id uuid not null references public.siteler(id), created_at timestamptz not null default now(), gonderen uuid not null references auth.users(id) on delete cascade, alici uuid not null references auth.users(id) on delete cascade,
  metin text not null check (length(metin) between 1 and 1000), okundu_zamani timestamptz, check (gonderen <> alici));
create index on public.mesajlar (gonderen, alici, created_at desc);
create index on public.mesajlar (alici, gonderen, created_at desc);
create index on public.mesajlar (site_id);
alter table public.mesajlar enable row level security;
revoke all on public.mesajlar from anon, authenticated;
grant select on public.mesajlar to authenticated;
grant all on public.mesajlar to service_role;
create policy oku on public.mesajlar for select to authenticated using (site_id = (select app.site()) and (select auth.uid()) in (gonderen, alici));

-- Sakin nöbettekine yazar. Yönetici nöbettekine ve daha önce yazıştığı görevliye yazar. Görevli, kendisine yazmış olana yanıt verir.
create or replace function app.mesaj_izni(p_alici uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiller a where a.id = p_alici and a.aktif and a.site_id = app.site() and case
    when app.rol() in ('danisma','guvenlik') then a.rol in ('sakin','yonetici') and exists (select 1 from public.mesajlar m where m.gonderen = p_alici and m.alici = auth.uid())
    when app.rol() in ('sakin','yonetici') then a.rol in ('danisma','guvenlik') and (exists (select 1 from app.nobetciler(app.site()) n where n.kullanici_id = p_alici) or (app.rol() = 'yonetici' and exists (select 1 from public.mesajlar m where (m.gonderen, m.alici) in ((auth.uid(), p_alici), (p_alici, auth.uid())))))
    else false end) $$;
create or replace function public.mesaj_gonder(p_alici uuid, p_metin text) returns void language plpgsql security definer set search_path = '' as $$
declare b public.profiller := app.ben(); m text := trim(coalesce(p_metin,'')); d text;
begin
  if b.id is null or b.rol not in ('sakin','yonetici','danisma','guvenlik') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  if length(m) not between 1 and 1000 then raise exception 'Mesaj en çok 1000 karakter olabilir.'; end if;
  if not app.mesaj_izni(p_alici) then raise exception '%', case when b.rol in ('danisma','guvenlik') then 'Yalnızca size yazmış kişilere yanıt verebilirsiniz.' else 'Bu görevli şu anda nöbette değil. Ana ekranda görünen nöbetçiye yazın.' end; end if;
  if (select count(*) from public.mesajlar where gonderen = b.id and created_at > now() - interval '10 minutes') >= 30 then raise exception 'Çok fazla mesaj gönderdiniz. Biraz sonra yeniden deneyin.'; end if;
  insert into public.mesajlar (site_id, gonderen, alici, metin) values (b.site_id, b.id, p_alici, m);
  select string_agg('Daire ' || x.kapi_no, ', ' order by x.kapi_no) into d from public.daire_kisileri k join public.daireler x on x.id = k.daire_id where b.rol = 'sakin' and k.kisi_id = b.kisi_id and (k.bitis is null or k.bitis >= app.bugun());
  perform app.bildir(p_alici, 'Yeni mesaj: ' || case when b.rol = 'yonetici' then 'Yönetici' else b.ad end || coalesce(', ' || d, ''), left(m, 140), '/mesajlar?kisi=' || b.id);
end $$;
create or replace function public.mesaj_okundu(p_kisi uuid) returns void language sql security definer set search_path = '' as $$
  update public.mesajlar set okundu_zamani = now() where alici = auth.uid() and gonderen = p_kisi and okundu_zamani is null;
  update public.bildirimler set okundu = true where kullanici_id = auth.uid() and not okundu and baglanti = '/mesajlar?kisi=' || p_kisi $$;
-- Yazışılan kişiler ve (sakin ile yönetici için) şu an nöbettekiler
create or replace function public.mesaj_kisileri() returns table (kisi uuid, ad text, alt text, nobette boolean, yazilabilir boolean, son_metin text, son_zaman timestamptz, son_benim boolean, okunmamis int) language plpgsql stable security definer set search_path = '' as $$
declare ben uuid := auth.uid(); r text := app.rol();
begin
  if r is null or r not in ('sakin','yonetici','danisma','guvenlik') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return query
  with nb as (select n.kullanici_id k from app.nobetciler(app.site()) n where n.kullanici_id is not null and r in ('sakin','yonetici')),
    son as (select distinct on (q.k) q.k, q.metin, q.created_at, q.benim from (select case when m.gonderen = ben then m.alici else m.gonderen end k, m.metin, m.created_at, m.gonderen = ben benim from public.mesajlar m where ben in (m.gonderen, m.alici)) q order by q.k, q.created_at desc),
    l as (select k from nb union select k from son)
  select p.id, case when p.rol = 'yonetici' then 'Yönetici' else coalesce(x.ad, p.ad) end,
    case when p.rol = 'sakin' then (select string_agg('Daire ' || d.kapi_no, ', ' order by d.kapi_no) from public.daire_kisileri dk join public.daireler d on d.id = dk.daire_id where dk.kisi_id = p.kisi_id and (dk.bitis is null or dk.bitis >= app.bugun())) end,
    exists (select 1 from nb where nb.k = p.id), app.mesaj_izni(p.id), son.metin, son.created_at, son.benim,
    (select count(*)::int from public.mesajlar m where m.alici = ben and m.gonderen = p.id and m.okundu_zamani is null)
  from l join public.profiller p on p.id = l.k left join public.personel x on x.id = p.personel_id left join son on son.k = l.k order by exists (select 1 from nb where nb.k = p.id) desc, son.created_at desc nulls last, p.ad;
end $$;
create or replace function app.mesaj_temizle() returns void language sql security definer set search_path = '' as $$ delete from public.mesajlar where created_at < now() - interval '180 days' $$;

revoke all on function app.nobetciler(uuid), app.mesaj_izni(uuid), app.mesaj_temizle() from public, anon, authenticated;
revoke all on function public.bildirim_sil(uuid), public.nobetci(), public.mesaj_gonder(uuid,text), public.mesaj_okundu(uuid), public.mesaj_kisileri() from public, anon;
grant execute on function public.bildirim_sil(uuid), public.nobetci(), public.mesaj_gonder(uuid,text), public.mesaj_okundu(uuid), public.mesaj_kisileri() to authenticated, service_role;
do $$ begin if exists (select 1 from pg_namespace where nspname = 'cron') then perform cron.schedule('mesaj-temizle', '25 21 * * *', 'select app.mesaj_temizle()'); end if; end $$;
