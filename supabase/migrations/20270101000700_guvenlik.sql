-- 7) GÜVENLİK: satır düzeyi güvenlik (RLS), yetkiler, işlem geçmişi tetikleyicileri
-- Kural: para, rol, vardiya ve mesai tablolarına kimse doğrudan yazamaz; yalnızca yetkiyi denetleyen işlevler yazar.

-- site_id bağları ve RLS bütün tablolarda
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' loop
    execute format('alter table public.%I enable row level security', t);
    if t not in ('siteler','profiller','islem_gecmisi') then execute format('alter table public.%I add constraint %I foreign key (site_id) references public.siteler(id)', t, t || '_site_fk'); end if;
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;
revoke all on all tables in schema app from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema app revoke execute on functions from public;
grant usage on schema app to authenticated;
grant select on all tables in schema public to authenticated;
revoke select on public.siteler from authenticated;
grant select (id, ad, adres, daire_sayisi, created_at) on public.siteler to authenticated; -- gizli anahtar hiç kimseye görünmez
grant execute on all functions in schema public to authenticated;
grant execute on function app.ben(), app.rol(), app.kisi(), app.personel(), app.yonetici(), app.calisan(), app.site(), app.bugun(), app.ayar(text), app.dairelerim(), app.kalem_gorur(uuid,date,uuid),
  app.gecikme_canli(public.tahakkuklar,date), app.gecikme_toplam(public.tahakkuklar,date), app.plan_yayinda(date), app.net_saat(public.vardiyalar), app.duyuru_hedefi(public.duyurular, public.profiller) to authenticated;
-- Edge Function (service_role) gerekli tablolara erişebilir
grant usage on schema public, app to service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema app to service_role;

create or replace function app.ekip_vardiyasi(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select p = app.personel() or exists (select 1 from public.personel a join public.personel b on b.gorev = a.gorev and b.site_id = a.site_id where a.id = app.personel() and a.gorev = 'guvenlik' and b.id = p) $$;
grant execute on function app.ekip_vardiyasi(uuid) to authenticated;

-- Kural üretici: her koşula site denetimi eklenir. Boş bırakılan işlem kimseye açık değildir.
create or replace function app.kural(t text, oku text, ekle text default null, degistir text default null, sil text default null) returns void language plpgsql set search_path = '' as $$
declare s text := 'site_id = (select app.site()) and ';
begin
  execute format('create policy oku on public.%I for select to authenticated using (%s(%s))', t, s, oku);
  if ekle is not null then execute format('grant insert on public.%I to authenticated', t); execute format('create policy ekle on public.%I for insert to authenticated with check (%s(%s))', t, s, ekle); end if;
  if degistir is not null then execute format('grant update on public.%I to authenticated', t); execute format('create policy degistir on public.%I for update to authenticated using (%s(%s)) with check (%s(%s))', t, s, degistir, s, degistir); end if;
  if sil is not null then execute format('grant delete on public.%I to authenticated', t); execute format('create policy sil on public.%I for delete to authenticated using (%s(%s))', t, s, sil); end if;
end $$;

create policy oku on public.siteler for select to authenticated using (id = (select app.site()));
create policy degistir on public.siteler for update to authenticated using (id = (select app.site()) and (select app.yonetici())) with check (id = (select app.site()));
grant update (ad, adres, daire_sayisi) on public.siteler to authenticated;
create policy oku on public.profiller for select to authenticated using (id = (select auth.uid()) or (site_id = (select app.site()) and (select app.yonetici())));
create policy oku on public.islem_gecmisi for select to authenticated using (site_id = (select app.site()) and (select app.yonetici()));

do $$ declare y text := '(select app.yonetici())'; c text := '(select app.calisan())'; r text := '(select app.rol())'; ben text := '(select app.personel())'; t text; begin
  -- Daire ve kişi
  perform app.kural('ayarlar', y || ' or herkese');
  perform app.kural('bloklar', r || ' is not null', y, y, y);
  perform app.kural('daireler', y || ' or ' || c || ' or id in (select app.dairelerim())', y, y, y);
  perform app.kural('kisiler', y || ' or id = (select app.kisi())', y, y);
  perform app.kural('daire_kisileri', y || ' or kisi_id = (select app.kisi())', y, y);
  perform app.kural('bildirimler', 'kullanici_id = (select auth.uid())', null, 'kullanici_id = (select auth.uid())', 'kullanici_id = (select auth.uid())');
  -- Para: personele tamamen kapalı
  perform app.kural('tahakkuklar', y || ' or app.kalem_gorur(daire_id, donem, sorumlu_kisi_id)');
  perform app.kural('tahsilatlar', y || ' or app.kalem_gorur(daire_id, tarih, kisi_id)');
  perform app.kural('tahsilat_dagitimlari', y || ' or exists (select 1 from public.tahakkuklar t where t.id = tahakkuk_id) or exists (select 1 from public.tahsilatlar t where t.id = tahsilat_id)');
  perform app.kural('odeme_bildirimleri', y || ' or created_by = (select auth.uid())');
  perform app.kural('hatirlatmalar', y, y);
  foreach t in array array['hesaplar','hesap_hareketleri','giderler','banka_satirlari'] loop perform app.kural(t, y); end loop;
  grant update (ad, iban, aktif) on public.hesaplar to authenticated;
  execute 'create policy degistir on public.hesaplar for update to authenticated using (site_id = (select app.site()) and (select app.yonetici())) with check (site_id = (select app.site()))';
  foreach t in array array['gider_kategorileri','tedarikciler','butce_kalemleri','kararlar','toplantilar'] loop perform app.kural(t, y, y, y, y); end loop;
  perform app.kural('isletme_projeleri', y);
  grant insert (ad, baslangic, bitis, onceki_toplam, notlar), update (ad, baslangic, bitis, onceki_toplam, notlar) on public.isletme_projeleri to authenticated;
  execute 'create policy ekle on public.isletme_projeleri for insert to authenticated with check (site_id = (select app.site()) and (select app.yonetici()))';
  execute 'create policy degistir on public.isletme_projeleri for update to authenticated using (site_id = (select app.site()) and (select app.yonetici()) and durum = ''taslak'') with check (site_id = (select app.site()))';
  -- Personel ve vardiya
  perform app.kural('personel', y || ' or id = ' || ben, y, y);
  perform app.kural('personel_belgeleri', y || ' or personel_id = ' || ben, y, y, y);
  perform app.kural('vardiya_turleri', y || ' or ' || c, y, y);
  perform app.kural('vardiya_planlari', y || ' or (' || c || ' and durum = ''yayinda'')');
  perform app.kural('vardiyalar', y || ' or (app.plan_yayinda(tarih) and app.ekip_vardiyasi(personel_id))');
  perform app.kural('devir_notlari', y || ' or ' || r || ' in (''guvenlik'',''danisma'')');
  foreach t in array array['izinler','mesai_kayitlari','mesai_duzeltmeleri'] loop perform app.kural(t, y || ' or personel_id = ' || ben); end loop;
  perform app.kural('vardiya_degisimleri', y || ' or isteyen_id = ' || ben || ' or hedef_id = ' || ben);
  -- Isıtma
  perform app.kural('kazan_kayitlari', y || ' or ' || r || ' = ''kapici''', y || ' or ' || r || ' = ''kapici''');
  perform app.kural('ekipmanlar', y || ' or ' || r || ' = ''kapici''', y, y);
  perform app.kural('bakimlar', y || ' or ' || r || ' = ''kapici''', y, y, y);
  perform app.kural('isitma_donemleri', y || ' or exists (select 1 from public.isitma_paylari p where p.donem_id = isitma_donemleri.id)', y || ' and durum = ''taslak''', y || ' and durum = ''taslak''', y || ' and durum = ''taslak''');
  perform app.kural('sayaclar', y || ' or daire_id in (select app.dairelerim())', y, y, y);
  perform app.kural('sayac_okumalari', y || ' or daire_id in (select app.dairelerim())');
  perform app.kural('isitma_paylari', y || ' or exists (select 1 from public.tahakkuklar t where t.id = tahakkuk_id)');
  -- Operasyon
  perform app.kural('gorev_sablonlari', y, y, y);
  perform app.kural('gorevler', y || ' or atanan_id = ' || ben, y, y);
  perform app.kural('talepler', y || ' or created_by = (select auth.uid()) or ' || r || ' = ''danisma'' or atanan_id = ' || ben || ' or daire_id in (select app.dairelerim())');
  perform app.kural('talep_hareketleri', 'exists (select 1 from public.talepler t where t.id = talep_id)');
  perform app.kural('ziyaretciler', y || ' or ' || r || ' in (''guvenlik'',''danisma'') or (created_by = (select auth.uid()) and daire_id in (select app.dairelerim()))',
    y || ' or ' || r || ' in (''guvenlik'',''danisma'') or (durum = ''bekleniyor'' and beklenen_tarih is not null and daire_id in (select app.dairelerim()))',
    y || ' or ' || r || ' in (''guvenlik'',''danisma'') or (durum in (''bekleniyor'',''iptal'') and created_by = (select auth.uid()) and daire_id in (select app.dairelerim()))', y);
  perform app.kural('kargolar', y || ' or ' || c || ' or daire_id in (select app.dairelerim())', y || ' or ' || r || ' in (''guvenlik'',''danisma'')', y || ' or ' || r || ' in (''guvenlik'',''danisma'')');
  perform app.kural('olaylar', y || ' or ' || r || ' in (''guvenlik'',''danisma'')', y || ' or ' || r || ' in (''guvenlik'',''danisma'')');
  perform app.kural('devriye_noktalari', y || ' or ' || r || ' = ''guvenlik''', y, y);
  perform app.kural('devriyeler', y || ' or ' || r || ' = ''guvenlik''', r || ' = ''guvenlik''');
  perform app.kural('duyurular', y || ' or app.duyuru_hedefi(duyurular, app.ben())', y, y, y);
  perform app.kural('duyuru_okumalari', y || ' or kullanici_id = (select auth.uid())', 'kullanici_id = (select auth.uid())');
  perform app.kural('ortak_alanlar', r || ' is not null', y, y);
  perform app.kural('rezervasyonlar', y || ' or ' || r || ' = ''danisma'' or daire_id in (select app.dairelerim())', y || ' or ' || r || ' = ''danisma'' or daire_id in (select app.dairelerim())', y || ' or ' || r || ' = ''danisma'' or daire_id in (select app.dairelerim())');
  perform app.kural('demirbaslar', y, y, y, y);
  perform app.kural('stok_urunleri', y || ' or ' || r || ' = ''kapici''', y, y);
  perform app.kural('stok_hareketleri', y || ' or ' || r || ' = ''kapici''');
  perform app.kural('anketler', y || ' or ' || r || ' = ''sakin''', y, y, y);
  perform app.kural('anket_oylari', 'kullanici_id = (select auth.uid())');
end $$;
drop function app.kural(text, text, text, text, text);

-- Başkası adına kayıt açılamaz, kaydın sahibi ve sitesi sonradan değişmez
create or replace function app.sahip_koru() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); new.created_at := now(); end if;
  else new.created_by := old.created_by; new.created_at := old.created_at; new.site_id := old.site_id; new.id := old.id; end if;
  return new;
end $$;
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname not in ('siteler','profiller','islem_gecmisi') loop
    execute format('create trigger a_sahip_koru before insert or update on public.%I for each row execute function app.sahip_koru()', t);
  end loop;
  foreach t in array array['profiller','ayarlar','daireler','daire_kisileri','kisiler','tahakkuklar','tahsilatlar','tahsilat_dagitimlari','hesaplar','hesap_hareketleri','giderler','odeme_bildirimleri','isletme_projeleri','butce_kalemleri','isitma_donemleri','sayac_okumalari','personel','vardiya_turleri','vardiya_planlari','vardiyalar','mesai_kayitlari','mesai_duzeltmeleri','izinler','vardiya_degisimleri'] loop
    execute format('create trigger z_gecmis after insert or update or delete on public.%I for each row execute function app.gecmise_yaz()', t);
  end loop;
  foreach t in array array['tahakkuklar','tahsilatlar','hesap_hareketleri','giderler','tahsilat_dagitimlari'] loop -- finans kaydı silinmez
    execute format('create trigger a_silinemez before delete on public.%I for each row execute function app.degistirilemez()', t);
  end loop;
end $$;

-- Yeni sitenin hazır gelen kayıtları
create or replace function app.site_kur() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.vardiya_turleri (site_id, ad, kod, baslangic, bitis, ara_dk, renk, gorevler) values
    (new.id,'Sabah','S','07:00','15:00',30,'#b7791f','{guvenlik}'),(new.id,'Akşam','A','15:00','23:00',30,'#2b6cb0','{guvenlik}'),(new.id,'Gece','G','23:00','07:00',30,'#553c9a','{guvenlik}'),
    (new.id,'Gündüz 12','GN','07:00','19:00',60,'#c05621','{guvenlik}'),(new.id,'Gece 12','GC','19:00','07:00',60,'#44337a','{guvenlik}'),(new.id,'Hafta içi','HI','09:00','18:00',60,'#2f855a','{danisma,kapici}');
  insert into public.gider_kategorileri (site_id, ad, dagitim) values (new.id,'Personel','esit'),(new.id,'Doğal gaz','arsa_payi'),(new.id,'Elektrik','arsa_payi'),(new.id,'Su','arsa_payi'),(new.id,'Temizlik','arsa_payi'),(new.id,'Bakım ve onarım','arsa_payi'),(new.id,'Asansör','arsa_payi'),(new.id,'Bahçe','esit'),(new.id,'Sigorta','arsa_payi'),(new.id,'Diğer','arsa_payi');
  insert into public.hesaplar (site_id, ad, tur) values (new.id,'Kasa','kasa'),(new.id,'Banka','banka');
  return new;
end $$;
create trigger site_kur after insert on public.siteler for each row execute function app.site_kur();
revoke execute on all functions in schema app from public;
