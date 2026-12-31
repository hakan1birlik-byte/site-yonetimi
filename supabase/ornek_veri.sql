-- ÖRNEK VERİ (DEMO). Bütün kişiler, telefonlar ve tutarlar uydurmadır.
-- Yalnızca BOŞ bir projede, yönetici hesabı tanımlandıktan sonra çalıştırın. Gerçek kullanımda çalıştırmayın.
do $$
declare y uuid; s uuid; v_daire uuid[]; g uuid[]; dn uuid; dl uuid[]; kp uuid; kasa uuid; banka uuid; b date := date_trunc('month', app.bugun())::date; m date; i int; k int; d uuid; t bigint; dd uuid; u uuid; r record; z timestamptz;
  adlar text[] := array['Ayşe','Mehmet','Zeynep','Ali','Elif','Mustafa','Fatma','Emre','Selin','Hasan','Derya','Burak','Gül','Okan','Nermin','Cem','Pınar'];
  soy text[] := array['Örnek','Deneme','Numune','Tasarım','Taslak','Prova','Şablon'];
begin
  select id, site_id into y, s from public.profiller where rol = 'yonetici' limit 1;
  if y is null then raise exception 'Önce yönetici hesabını tanımlayın.'; end if;
  if exists (select 1 from public.daireler where site_id = s) then raise exception 'Bu sitede daire var. Örnek veri yalnızca boş siteye yüklenir.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', y, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  -- 3 blok × 9 kat × 3 daire = 81
  perform public.daire_yukle((select jsonb_agg(jsonb_build_object('blok', chr(65 + (n/27)), 'kat', (n % 27)/3 + 1, 'kapi_no', (n % 27 + 1)::text, 'tip', (array['2+1','3+1','4+1'])[n%3+1], 'm2', (array[95,120,145])[n%3+1], 'arsa_payi', (array[10,12,15])[n%3+1],
    'durum', case when n in (13,40,66) then 'bos' else 'dolu' end, 'isi_sayac_no', 'DEMO-' || lpad((n+1)::text,3,'0'),
    'malik', 'DEMO ' || adlar[n%17+1] || ' ' || soy[(n*3)%7+1] || ' ' || (n+1), 'malik_telefon', '0500 000 ' || lpad((n/100)::text,2,'0') || ' ' || lpad((n%100)::text,2,'0'),
    'kiraci', case when n % 4 = 1 and n not in (13,40,66) then 'DEMO ' || adlar[(n+5)%17+1] || ' ' || soy[(n*5)%7+1] || ' K' || (n+1) end, 'kiraci_telefon', '0500 001 00 ' || lpad((n%100)::text,2,'0'), 'baslangic', (b - 800)::text)) from generate_series(0,80) n));
  select array_agg(x.id order by bl.ad, x.kat, length(x.kapi_no), x.kapi_no) into v_daire from public.daireler x join public.bloklar bl on bl.id = x.blok_id where x.site_id = s;
  with p as (insert into public.personel (ad, telefon, gorev, ise_baslama, gece_onay, sira) select 'DEMO Güvenlik ' || n, '0500 002 00 0' || n, 'guvenlik', b - 700, n <= 2, n from generate_series(1,4) n returning id, sira) select array_agg(id order by sira) into g from p;
  with p as (insert into public.personel (ad, telefon, gorev, ise_baslama, sira) select 'DEMO Danışma ' || n, '0500 002 00 1' || n, 'danisma', b - 500, n from generate_series(1,4) n returning id, sira) select array_agg(id order by sira) into dl from p; dn := dl[1];
  insert into public.personel (ad, telefon, gorev, ise_baslama) values ('DEMO Kapıcı', '0500 002 00 06', 'kapici', b - 900) returning id into kp;
  insert into public.personel_belgeleri (personel_id, ad, bitis) values (g[1], 'Güvenlik kimlik kartı', app.bugun() + 45), (g[2], 'Güvenlik kimlik kartı', app.bugun() + 400), (g[3], 'Güvenlik kimlik kartı', app.bugun() + 220), (g[4], 'Güvenlik kimlik kartı', app.bugun() + 610);
  select id into kasa from public.hesaplar where site_id = s and tur = 'kasa'; select id into banka from public.hesaplar where site_id = s and tur = 'banka';
  insert into public.hesap_hareketleri (hesap_id, tarih, tutar, tur, aciklama) values (kasa, (b - interval '4 month')::date, 1250000, 'acilis', 'DEMO açılış'), (banka, (b - interval '4 month')::date, 48500000, 'acilis', 'DEMO açılış');
  -- 4 ay aidat ve tahsilat
  for i in 0..3 loop
    m := (b - make_interval(months => 3 - i))::date;
    perform public.toplu_tahakkuk('aidat', m, m + 9, to_char(m,'MM.YYYY') || ' aidatı', 'esit', 275000, 'daire_basi');
    for k in 1..81 loop
      continue when k % 11 = 0 and i >= 1; continue when k % 7 = 3 and i = 3;
      z := null; m := (b - make_interval(months => 3 - i))::date;
      t := case when k % 13 = 5 and i = 3 then 150000 else 275000 end;
      perform public.tahsilat_ekle(v_daire[k], t, least(app.bugun(), m + (k % 9)), case when k % 5 = 0 then 'nakit' else 'havale' end, case when k % 5 = 0 then kasa else banka end, 'DEMO ödeme');
    end loop;
    for r in select * from (values ('Personel',9800000),('Elektrik',1240000),('Doğal gaz',6150000 + i*1450000),('Temizlik',480000),('Asansör',650000),('Su',310000)) q(ad, tutar) loop
      perform public.gider_ekle((select id from public.gider_kategorileri where site_id = s and ad = r.ad), r.tutar, least(app.bugun(), m + 14), 'DEMO ' || r.ad || ' ' || to_char(m,'MM.YYYY'), null, null, null, banka); end loop;
  end loop;
  insert into public.tedarikciler (ad, konu, telefon) values ('DEMO Isı Servisi','Kazan bakımı','0500 003 00 01'),('DEMO Asansör','Asansör bakımı','0500 003 00 02');
  perform public.gider_ekle((select id from public.gider_kategorileri where site_id = s and ad = 'Bakım ve onarım'), 375000, app.bugun(), 'DEMO hidrofor onarımı', (select id from public.tedarikciler where ad = 'DEMO Asansör'), app.bugun() + 10);
  -- Isıtma
  alter table public.kazan_kayitlari disable trigger kazan_denetimi;
  insert into public.kazan_kayitlari (zaman, durum, gidis, donus, basinc, dis_sicaklik, sayac) select (app.bugun() - n + time '08:30') at time zone 'Europe/Istanbul', 'calisiyor', 62 + (n % 5), 48 + (n % 4), 1.6 + (n % 3) * 0.1, 4 + (n % 8), 250000 - n * (190 + (case when n > 30 then -45 else 10 end)) from generate_series(1,75) n;
  alter table public.kazan_kayitlari enable trigger kazan_denetimi;
  insert into public.ekipmanlar (ad, tur, marka) values ('Kazan 1','kazan','DEMO'),('Brülör','brulor','DEMO'),('Baca','baca',null),('Sirkülasyon pompası','pompa','DEMO'),('Genleşme tankı','genlesme_tanki','DEMO');
  insert into public.bakimlar (ekipman_id, tarih, sonraki_tarih, firma) select id, b - 200, case when tur = 'pompa' then app.bugun() - 6 else app.bugun() + 160 end, 'DEMO Isı Servisi' from public.ekipmanlar where site_id = s;
  m := (b - interval '1 month')::date;
  insert into public.isitma_donemleri (ad, donem, toplam_gider, yakit_miktari, vade) values (to_char(m,'MM.YYYY') || ' ısınma gideri', m, 9050000, 5100, b + 19) returning id into d;
  perform public.okuma_kaydet(d, (select jsonb_agg(jsonb_build_object('daire_id', v_daire[n], 'ilk', 1000 + n * 13, 'son', 1000 + n * 13 + 180 + (n * 37) % 240, 'tahmini', n = 17)) from generate_series(1,81) n));
  perform public.isitma_onayla(d);
  for r in select x.tutar, x.daire_id, q.n from public.tahakkuklar x join unnest(v_daire) with ordinality q(id, n) on q.id = x.daire_id where x.kalem = 'isinma' and x.durum = 'aktif' and q.n % 11 <> 0 and q.n % 7 <> 3 and q.n % 13 <> 5 and q.n % 9 <> 4 loop
    perform public.tahsilat_ekle(r.daire_id, r.tutar, least(app.bugun(), b + 10 + (r.n % 6)::int), 'havale', banka, 'DEMO ısınma ödemesi');
  end loop;
  insert into public.isitma_donemleri (ad, donem, toplam_gider, yakit_miktari, vade) values (to_char(b,'MM.YYYY') || ' ısınma gideri', b, 10500000, 5900, (b + interval '1 month')::date + 19) returning id into d;
  perform public.okuma_kaydet(d, (select jsonb_agg(jsonb_build_object('daire_id', v_daire[n], 'ilk', 1180 + n * 13 + (n * 37) % 240, 'son', 1400 + n * 13 + (n * 37) % 240 + (n * 29) % 260)) from generate_series(1,78) n));
  -- Vardiya: bu ay ve gelecek ay
  for i in 0..1 loop
    m := (b + make_interval(months => i))::date;
    perform public.vardiya_sablon_uygula(m, 'A', g); perform public.vardiya_sablon_uygula(m, 'A', dl); perform public.vardiya_sablon_uygula(m, 'haftaici', array[kp]); perform public.vardiya_yayinla(m, true); end loop;
  insert into public.mesai_kayitlari (personel_id, vardiya_id, gun, giris, cikis) select v.personel_id, v.id, v.tarih, v.baslangic + make_interval(mins => (extract(day from v.tarih)::int * 7) % 13 - 6), v.bitis + interval '3 minutes' from public.vardiyalar v where v.site_id = s and v.bitis < now() - interval '1 hour' and extract(day from v.tarih)::int <> 9;
  insert into public.mesai_kayitlari (personel_id, vardiya_id, gun, giris) select v.personel_id, v.id, v.tarih, v.baslangic - interval '4 minutes' from public.vardiyalar v where v.site_id = s and now() between v.baslangic and v.bitis;
  insert into public.izinler (personel_id, tur, baslangic, bitis, aciklama) values (g[3], 'yillik', (b + interval '1 month')::date + 11, (b + interval '1 month')::date + 16, 'DEMO yıllık izin');
  insert into public.devir_notlari (personel_id, metin) values (g[4], 'DEMO: Garaj kapısı kumandası yavaş açılıyor, talep açıldı. Başka olay yok.');
  -- Operasyon
  insert into public.gorev_sablonlari (baslik, atanan_id, tekrar, gunler, ay_gunu, kontrol_listesi) values ('Çöp toplama', kp, 'gunluk', '{}', null, '{A Blok,B Blok,C Blok}'),('Merdiven temizliği', kp, 'haftalik', '{1,4}', null, '{A Blok,B Blok,C Blok}'),('Bahçe bakımı', kp, 'haftalik', '{2}', null, '{}'),('Kazan dairesi genel kontrol', kp, 'aylik', '{}', 1, '{}');
  perform app.gorev_uret(app.bugun());
  perform public.talep_ac('Garaj kapısı yavaş açılıyor','ariza','Garaj','DEMO: Kumanda ile geç tepki veriyor.','normal', null, null, kp);
  perform public.talep_ac('3. kat aydınlatması yanmıyor','ariza','B Blok 3. kat','DEMO','dusuk', null, v_daire[35], kp);
  insert into public.devriye_noktalari (ad, sira) values ('Ana giriş',1),('Garaj',2),('Kazan dairesi',3),('Arka bahçe',4),('Çatı kapıları',5);
  insert into public.araclar (daire_id, plaka, aciklama) values (v_daire[11], '34 DMO 011', 'DEMO beyaz otomobil'), (v_daire[4], '34 DMO 004', 'DEMO gri otomobil');
  insert into public.ziyaretciler (ad, daire_id, plaka, durum) values ('DEMO Misafir Bir', v_daire[4], '34 DEMO 01', 'iceride'),('DEMO Kurye', v_daire[52], null, 'iceride');
  insert into public.kargolar (daire_id, firma, alici) values (v_daire[1],'DEMO Kargo','DEMO Alıcı'),(v_daire[30],'DEMO Kargo','DEMO Alıcı');
  insert into public.duyurular (baslik, metin, onemli) values ('Asansör bakımı','DEMO: Cuma günü 10:00–12:00 arasında A Blok asansörü bakımda olacak.', true),('Yılbaşı düzeni','DEMO: Ortak alanda müzik saat 23:00’e kadar serbesttir.', false);
  insert into public.anketler (soru, aciklama, secenekler, bitis) values ('Bahçeye oturma alanı yapılsın mı?','DEMO görüş anketi','{Evet,Hayır,Kararsızım}', app.bugun() + 14);
  insert into public.stok_urunleri (ad, birim, asgari) values ('Çöp poşeti','paket',5),('Yüzey temizleyici','litre',4),('Ampul','adet',6);
  for r in select id, ad from public.stok_urunleri where site_id = s loop perform public.stok_isle(r.id, case r.ad when 'Ampul' then 6 else 20 end, 'DEMO giriş'); end loop;
  insert into public.demirbaslar (ad, yer, garanti_bitis) values ('Çim biçme makinesi','Depo', app.bugun() + 300),('Kamera kayıt cihazı','Danışma', app.bugun() + 90);
  insert into public.isletme_projeleri (ad, baslangic, bitis, onceki_toplam, notlar) values ('DEMO 2027 işletme projesi', date '2027-01-01', date '2027-12-31', 300000000, 'Örnek taslak') returning id into d;
  insert into public.butce_kalemleri (proje_id, kategori_id, tutar) select d, id, case ad when 'Personel' then 130000000 when 'Doğal gaz' then 140000000 else 100000000 end from public.gider_kategorileri where site_id = s and ad in ('Personel','Doğal gaz','Bakım ve onarım');
  insert into public.toplantilar (tarih, yer, gundem, katilan, vekaleten) values (app.bugun() - 340 + time '19:00', 'Toplantı salonu', 'DEMO: Yıllık bütçe ve yönetici seçimi', 47, 9) returning id into u;
  insert into public.kararlar (toplanti_id, no, metin, kabul, ret, cekimser) values (u, 1, 'DEMO: İşletme projesi kabul edildi.', 41, 12, 3);
  perform set_config('request.jwt.claims', '', true);
end $$;
