-- 25) KİRA BİLGİSİ (yalnızca yönetici görür), KİME BİLDİRİLDİĞİ BELLİ İSTEKLER, MESAJ SİLME VE ARŞİV
do $$ declare t text; begin
  foreach t in array array['app.ayar_varsayilan','public.ayarlar'] loop
    execute format($q$update %s set deger = deger || jsonb_build_object(
      'metin', replace(replace(replace(deger->>'metin', 'malik, kiracı veya aile bireyi olduğunuz;', 'malik, kiracı veya aile bireyi olduğunuz; kiracıysanız kira sözleşmenizin tarihleri ile ev sahibinizin adı ve iletişim bilgisi;'),
        'Mesajlarınızı uygulamada yalnızca siz ve yazıştığınız kişi görür.', 'Kira ve ev sahibi bilgisini yalnızca yönetici görür. Mesajlarınızı uygulamada yalnızca siz ve yazıştığınız kişi görür; görevli, mesajınızdaki bir isteği arıza ve istek kaydına dönüştürürse o kaydı yönetici de görür.'),
        'Mesajlar 180 gün sonra silinir.', 'Arşivlenmeyen mesajlar 180 gün sonra silinir.'),
      'metin_calisan', replace(deger->>'metin_calisan', 'Mesajlar 180 gün sonra silinir.', 'Arşivlenmeyen mesajlar 180 gün sonra silinir.'))
      where anahtar = 'kvkk' and deger ? 'metin' and deger ? 'metin_calisan'$q$, t);
  end loop;
end $$;

-- ---- Kira bilgisi: kiracının daire kaydına bağlıdır ----
create table public.kira_bilgileri (like app.sablon including all, bag_id uuid not null unique references public.daire_kisileri(id) on delete cascade, baslangic date, bitis date, sahip_ad text not null check (length(sahip_ad) between 2 and 120), sahip_telefon text not null, sahip_eposta text, notlar text check (length(notlar) <= 1000), guncelleme timestamptz not null default now(),
  constraint kira_bilgileri_site_fk foreign key (site_id) references public.siteler(id), check (bitis is null or baslangic is null or bitis >= baslangic));
alter table public.kira_bilgileri enable row level security;
revoke all on public.kira_bilgileri from anon, authenticated;
grant select on public.kira_bilgileri to authenticated;
grant all on public.kira_bilgileri to service_role;
-- Yönetici hepsini, kiracı yalnızca kendi yazdığını görür; malik, görevliler ve diğer sakinler göremez
create policy oku on public.kira_bilgileri for select to authenticated using (site_id = (select app.site()) and ((select app.yonetici()) or exists (select 1 from public.daire_kisileri k where k.id = bag_id and k.kisi_id = (select app.kisi()))));
create trigger a_sahip_koru before insert or update on public.kira_bilgileri for each row execute function app.sahip_koru();
create trigger z_gecmis after insert or update or delete on public.kira_bilgileri for each row execute function app.gecmise_yaz();

-- Denetler ve düzenler: {baslangic, bitis, sahip_ad, sahip_telefon, sahip_eposta, notlar}
create or replace function app.kira_temiz(p jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare b date; s date; t text; e text := nullif(lower(trim(p->>'sahip_eposta')),''); a text := trim(coalesce(p->>'sahip_ad',''));
begin
  if length(a) not between 2 and 120 then raise exception 'Ev sahibinin adını ve soyadını yazın.'; end if;
  t := app.telefon(p->>'sahip_telefon'); if t is null then raise exception 'Ev sahibinin telefonunu yazın.'; end if;
  if e is not null and e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Ev sahibinin e-posta adresini kontrol edin.'; end if;
  begin b := nullif(p->>'baslangic','')::date; s := nullif(p->>'bitis','')::date; exception when others then raise exception 'Kira tarihlerini kontrol edin.'; end;
  if s < b then raise exception 'Kira bitiş tarihi başlangıçtan önce olamaz.'; end if;
  return jsonb_build_object('baslangic', b, 'bitis', s, 'sahip_ad', a, 'sahip_telefon', t, 'sahip_eposta', e, 'notlar', nullif(left(trim(p->>'notlar'),1000),''));
end $$;
create or replace function app.kira_yaz(p_bag uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare k jsonb := app.kira_temiz(p);
begin
  insert into public.kira_bilgileri (site_id, bag_id, baslangic, bitis, sahip_ad, sahip_telefon, sahip_eposta, notlar) select d.site_id, d.id, (k->>'baslangic')::date, (k->>'bitis')::date, k->>'sahip_ad', k->>'sahip_telefon', k->>'sahip_eposta', k->>'notlar' from public.daire_kisileri d where d.id = p_bag
  on conflict (bag_id) do update set baslangic = excluded.baslangic, bitis = excluded.bitis, sahip_ad = excluded.sahip_ad, sahip_telefon = excluded.sahip_telefon, sahip_eposta = excluded.sahip_eposta, notlar = excluded.notlar, guncelleme = now();
end $$;
create or replace function public.kira_kaydet(p_bag uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare d public.daire_kisileri;
begin
  select * into d from public.daire_kisileri where id = p_bag and site_id = app.site() and iliski = 'kiraci' and (app.yonetici() or (kisi_id = app.kisi() and (bitis is null or bitis >= app.bugun())));
  if d.id is null then raise exception 'Kiracı kaydı bulunamadı.' using errcode = '42501'; end if;
  perform app.kira_yaz(p_bag, p);
  if not app.yonetici() then perform app.bildir_yonetici('Kira bilgisi güncellendi', (select 'Daire ' || x.kapi_no from public.daireler x where x.id = d.daire_id) || ', ' || (app.ben()).ad, '/sakinler?sekme=kiraci'); end if;
end $$;
revoke all on function app.kira_temiz(jsonb), app.kira_yaz(uuid,jsonb) from public, anon, authenticated;
revoke all on function public.kira_kaydet(uuid,jsonb) from public, anon;
grant execute on function public.kira_kaydet(uuid,jsonb) to authenticated, service_role;

-- Kayıt başvurusu kira bilgisini taşır; onayda daire kaydına yazılır. Başvuruda seçilen malik/kiracı/aile durumu kayıtla farklıysa onayda düzeltilir.
alter table public.kayit_basvurulari add column kira jsonb;
create or replace function app.basvuru_bag(b public.kayit_basvurulari, p_kisi uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if b.rol <> 'sakin' then return; end if;
  select id into v from public.daire_kisileri where kisi_id = p_kisi and daire_id = b.daire_id and bitis is null limit 1;
  if v is null then return; end if;
  update public.daire_kisileri set iliski = b.iliski where id = v and iliski <> b.iliski;
  if b.iliski = 'kiraci' and b.kira is not null then perform app.kira_yaz(v, b.kira); end if;
end $$;
revoke all on function app.basvuru_bag(public.kayit_basvurulari,uuid) from public, anon, authenticated;
create function app.metin_degistir(p regprocedure, eski text, yeni text) returns void language plpgsql set search_path = '' as $$
declare t text := pg_get_functiondef(p); begin if (length(t) - length(replace(t, eski, ''))) <> length(eski) then raise exception '% beklenen biçimde değil: %', p, eski; end if; execute replace(t, eski, yeni); end $$;
select app.metin_degistir('public.basvuru_denetle(jsonb)', 'raise exception ''Malik, kiracı veya aile bireyi seçin.''; end if;', 'raise exception ''Malik, kiracı veya aile bireyi seçin.''; end if;
    if p->>''iliski'' = ''kiraci'' then perform app.kira_temiz(coalesce(p->''kira'',''{}'')); end if;');
select app.metin_degistir('public.basvuru_ekle(uuid,jsonb)', 'kosullar_surum, eposta)', 'kosullar_surum, eposta, kira)');
select app.metin_degistir('public.basvuru_ekle(uuid,jsonb)', 'nullif(lower(trim(p->>''eposta'')),''''));', 'nullif(lower(trim(p->>''eposta'')),''''), case when p->>''rol'' = ''sakin'' and p->>''iliski'' = ''kiraci'' then app.kira_temiz(p->''kira'') end);');
select app.metin_degistir('public.basvuru_karar(uuid,boolean,uuid)', 'delete from auth.users where id = b.auth_id;', 'perform app.basvuru_bag(b, h.kisi_id);
    delete from auth.users where id = b.auth_id;');
select app.metin_degistir('public.basvuru_karar(uuid,boolean,uuid)', 'delete from public.kayit_basvurulari where id = b.id;', 'perform app.basvuru_bag(b, v);
  delete from public.kayit_basvurulari where id = b.id;');
drop function public.basvurular();
create function public.basvurular() returns table (id uuid, zaman timestamptz, rol text, ad text, telefon text, daire_id uuid, blok text, kapi_no text, iliski text, eslesen text, dairedekiler text, hesap text, hesap_acik boolean, kira jsonb, kayitli_iliski text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.yonetici_sart();
  return query select b.id, b.created_at, b.rol, b.ad || ' ' || b.soyad, b.telefon, b.daire_id, bl.ad, d.kapi_no, b.iliski,
    case when b.rol = 'sakin' then (select k.ad from public.kisiler k where k.id = app.basvuru_eslesme(b)) else (select p.ad from public.personel p where p.id = app.basvuru_eslesme(b)) end,
    (select string_agg(k.ad, ', ' order by k.ad) from public.daire_kisileri dk join public.kisiler k on k.id = dk.kisi_id where dk.daire_id = b.daire_id and dk.bitis is null), h.ad, h.aktif, b.kira,
    (select dk.iliski from public.daire_kisileri dk where b.rol = 'sakin' and dk.daire_id = b.daire_id and dk.bitis is null and dk.kisi_id = coalesce(app.basvuru_eslesme(b), h.kisi_id) limit 1)
  from public.kayit_basvurulari b left join public.daireler d on d.id = b.daire_id left join public.bloklar bl on bl.id = d.blok_id left join public.profiller h on h.id = app.basvuru_hesap(b) where b.site_id = app.site() order by b.created_at;
end $$;
revoke all on function public.basvurular() from public, anon;
grant execute on function public.basvurular() to authenticated, service_role;
select app.metin_degistir('public.yonetici_ozet()', 'union all select jsonb_build_object(''onem'',''3'',''tur'',''belge''', 'union all select jsonb_build_object(''onem'',''3'',''tur'',''kira'',''metin'', count(*) || '' kira sözleşmesi 30 gün içinde bitiyor'',''link'',''/sakinler?sekme=kiraci'') from public.kira_bilgileri r join public.daire_kisileri dk on dk.id = r.bag_id where r.site_id = s and dk.bitis is null and r.bitis between g and g + 30 having count(*) > 0
      union all select jsonb_build_object(''onem'',''3'',''tur'',''belge''');

-- ---- İstek kime bildirildi: danışma veya bina görevlisi ----
alter table public.talepler add column hedef text not null default 'danisma' check (hedef in ('danisma','kapici')), add column bildiren text default ((app.ben()).ad);
update public.talepler t set bildiren = (select h.yapan from public.talep_hareketleri h where h.talep_id = t.id order by h.created_at limit 1), hedef = case when exists (select 1 from public.personel p where p.id = t.atanan_id and p.gorev = 'kapici') then 'kapici' else 'danisma' end;
do $$ declare t text := pg_get_functiondef('public.talep_ac(text,text,text,text,text,text,uuid,uuid)'::regprocedure); i int; cift text[] := array[
  'p_atanan uuid DEFAULT NULL::uuid)', 'p_atanan uuid DEFAULT NULL::uuid, p_hedef text DEFAULT ''danisma''::text)',
  'perform 1 from public.siteler', 'if coalesce(p_hedef,'''') not in (''danisma'',''kapici'') then raise exception ''Kime bildirileceğini seçin.''; end if;
  if p_hedef = ''kapici'' and p_atanan is null then select x.id into p_atanan from public.personel x where x.site_id = app.site() and x.gorev = ''kapici'' and x.aktif order by x.sira, x.ad limit 1;
  elsif exists (select 1 from public.personel x where x.id = p_atanan and x.gorev = ''kapici'') then p_hedef := ''kapici''; end if;
  perform 1 from public.siteler',
  'foto_yol, atanan_id) values', 'foto_yol, atanan_id, hedef) values', 'p_foto, p_atanan) returning', 'p_foto, p_atanan, p_hedef) returning',
  'if p_atanan is not null then perform app.bildir_personel', 'if r = ''sakin'' and p_hedef = ''danisma'' then perform app.bildir(n.kullanici_id, ''Yeni istek'', ''#'' || v_no || '' '' || p_konu, ''/talepler'') from app.nobetciler(app.site()) n where n.kullanici_id is not null; end if; -- nöbetteki görevli de haberdar olur
  if p_atanan is not null then perform app.bildir_personel'];
begin
  for i in 1..array_length(cift,1) by 2 loop if (length(t) - length(replace(t, cift[i], ''))) <> length(cift[i]) then raise exception 'talep_ac beklenen biçimde değil: %', cift[i]; end if; t := replace(t, cift[i], cift[i+1]); end loop;
  drop function public.talep_ac(text,text,text,text,text,text,uuid,uuid); execute t;
end $$;
revoke all on function public.talep_ac(text,text,text,text,text,text,uuid,uuid,text) from public, anon;
grant execute on function public.talep_ac(text,text,text,text,text,text,uuid,uuid,text) to authenticated, service_role;
drop function app.metin_degistir(regprocedure, text, text);

-- ---- Mesaj silme ve arşiv: her iki taraf yalnızca kendi ekranından siler; iki taraf da silince kayıt tamamen kalkar ----
alter table public.mesajlar add column gonderen_sildi boolean not null default false, add column alici_sildi boolean not null default false;
drop policy oku on public.mesajlar;
create policy oku on public.mesajlar for select to authenticated using (site_id = (select app.site()) and ((gonderen = (select auth.uid()) and not gonderen_sildi) or (alici = (select auth.uid()) and not alici_sildi)));
create table public.mesaj_arsivi (kullanici_id uuid not null references auth.users(id) on delete cascade, kisi uuid not null references auth.users(id) on delete cascade, zaman timestamptz not null default now(), primary key (kullanici_id, kisi));
create index on public.mesaj_arsivi (kisi);
alter table public.mesaj_arsivi enable row level security;
revoke all on public.mesaj_arsivi from anon, authenticated;
grant all on public.mesaj_arsivi to service_role;
-- p_id verilirse o mesaj, verilmezse p_kisi ile bütün yazışma
create or replace function public.mesaj_sil(p_id uuid default null, p_kisi uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare ben uuid := auth.uid();
begin
  if ben is null or num_nonnulls(p_id, p_kisi) <> 1 then raise exception 'Silinecek mesaj seçilmedi.'; end if;
  update public.mesajlar m set gonderen_sildi = m.gonderen_sildi or m.gonderen = ben, alici_sildi = m.alici_sildi or m.alici = ben, okundu_zamani = case when m.alici = ben then coalesce(m.okundu_zamani, now()) else m.okundu_zamani end
    where ben in (m.gonderen, m.alici) and (m.id = p_id or p_kisi in (m.gonderen, m.alici));
  delete from public.mesajlar m where m.gonderen_sildi and m.alici_sildi and ben in (m.gonderen, m.alici);
  if p_kisi is not null then delete from public.mesaj_arsivi where kullanici_id = ben and kisi = p_kisi; update public.bildirimler set okundu = true where kullanici_id = ben and not okundu and baglanti = '/mesajlar?kisi=' || p_kisi; end if;
end $$;
-- Yeni mesaj gelince yazışma arşivden kendiliğinden çıkar
create or replace function public.mesaj_arsivle(p_kisi uuid, p_arsiv boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_arsiv then
    if not exists (select 1 from public.mesajlar where (gonderen = auth.uid() and alici = p_kisi) or (alici = auth.uid() and gonderen = p_kisi)) then raise exception 'Arşivlenecek yazışma yok.'; end if;
    insert into public.mesaj_arsivi (kullanici_id, kisi) values (auth.uid(), p_kisi) on conflict (kullanici_id, kisi) do update set zaman = now();
  else delete from public.mesaj_arsivi where kullanici_id = auth.uid() and kisi = p_kisi; end if;
end $$;
create or replace function app.mesaj_temizle() returns void language sql security definer set search_path = '' as $$
  delete from public.mesajlar m where m.created_at < now() - interval '180 days' and not exists (select 1 from public.mesaj_arsivi a where (a.kullanici_id = m.gonderen and a.kisi = m.alici and not m.gonderen_sildi) or (a.kullanici_id = m.alici and a.kisi = m.gonderen and not m.alici_sildi)) $$;
drop function public.mesaj_kisileri();
create function public.mesaj_kisileri() returns table (kisi uuid, ad text, alt text, daire_id uuid, nobette boolean, yazilabilir boolean, son_metin text, son_zaman timestamptz, son_benim boolean, okunmamis int, arsiv boolean) language plpgsql stable security definer set search_path = '' as $$
declare ben uuid := auth.uid(); r text := app.rol();
begin
  if r is null or r not in ('sakin','yonetici','danisma','guvenlik') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return query
  with nb as (select n.kullanici_id k from app.nobetciler(app.site()) n where n.kullanici_id is not null and r in ('sakin','yonetici')),
    son as (select distinct on (q.k) q.k, q.metin, q.created_at, q.benim from (select case when m.gonderen = ben then m.alici else m.gonderen end k, m.metin, m.created_at, m.gonderen = ben benim from public.mesajlar m where (m.gonderen = ben and not m.gonderen_sildi) or (m.alici = ben and not m.alici_sildi)) q order by q.k, q.created_at desc),
    l as (select k from nb union select k from son)
  select p.id, case when p.rol = 'yonetici' then 'Yönetici' else coalesce(x.ad, p.ad) end, d.ad, d.id,
    exists (select 1 from nb where nb.k = p.id), app.mesaj_izni(p.id), son.metin, son.created_at, son.benim,
    (select count(*)::int from public.mesajlar m where m.alici = ben and m.gonderen = p.id and m.okundu_zamani is null and not m.alici_sildi),
    exists (select 1 from public.mesaj_arsivi a where a.kullanici_id = ben and a.kisi = p.id and a.zaman >= son.created_at)
  from l join public.profiller p on p.id = l.k left join public.personel x on x.id = p.personel_id left join son on son.k = l.k
    left join lateral (select string_agg('Daire ' || z.kapi_no, ', ' order by z.kapi_no) ad, (array_agg(z.id order by z.kapi_no))[1] id from public.daire_kisileri dk join public.daireler z on z.id = dk.daire_id where p.rol = 'sakin' and dk.kisi_id = p.kisi_id and (dk.bitis is null or dk.bitis >= app.bugun())) d on true
  order by exists (select 1 from nb where nb.k = p.id) desc, son.created_at desc nulls last, 2;
end $$;
revoke all on function public.mesaj_kisileri(), public.mesaj_sil(uuid,uuid), public.mesaj_arsivle(uuid,boolean) from public, anon;
grant execute on function public.mesaj_kisileri(), public.mesaj_sil(uuid,uuid), public.mesaj_arsivle(uuid,boolean) to authenticated, service_role;
