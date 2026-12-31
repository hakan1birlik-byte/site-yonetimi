-- 6) İŞLETME PROJESİ, GENEL KURUL, ANKET, RAPORLAR, PANEL ÖZETLERİ
create table public.toplantilar (like app.sablon including all, tarih timestamptz not null, tur text not null default 'olagan' check (tur in ('olagan','olaganustu')), yer text, gundem text, katilan int, vekaleten int, tutanak_yol text);
create table public.kararlar (like app.sablon including all, toplanti_id uuid not null references public.toplantilar(id) on delete cascade, no int not null, metin text not null, kabul int not null default 0, ret int not null default 0, cekimser int not null default 0);

create table public.isletme_projeleri (
  like app.sablon including all,
  ad text not null, baslangic date not null, bitis date not null check (bitis > baslangic), durum text not null default 'taslak' check (durum in ('taslak','gecici','onayli','arsiv')),
  onceki_toplam bigint check (onceki_toplam > 0), gecici_baslangic date, gecici_bitis date, karar_tarihi date, karar_id uuid references public.kararlar(id), tutanak_yol text, notlar text
);
create table public.butce_kalemleri (like app.sablon including all, proje_id uuid not null references public.isletme_projeleri(id) on delete cascade, kategori_id uuid not null references public.gider_kategorileri(id), tutar bigint not null check (tutar > 0), aciklama text, unique (proje_id, kategori_id));
create or replace function app.butce_koru() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.isletme_projeleri where id = coalesce(new.proje_id, old.proje_id) and durum <> 'taslak') then raise exception 'Yalnızca taslak projenin bütçesi değiştirilebilir.'; end if;
  return coalesce(new, old);
end $$;
create trigger butce_koru before insert or update or delete on public.butce_kalemleri for each row execute function app.butce_koru();

create or replace function public.proje_durum(p_id uuid, p_durum text, p_tarih date default null, p_karar uuid default null, p_tutanak text default null) returns void language plpgsql security definer set search_path = '' as $$
declare p public.isletme_projeleri; t bigint; oran numeric; artis numeric; k jsonb := app.ayar('isletme_projesi'); v public.kararlar; esik numeric;
begin
  perform app.yonetici_sart();
  select * into p from public.isletme_projeleri where id = p_id and site_id = app.site() for update;
  if p.id is null then raise exception 'Proje bulunamadı.'; end if;
  select coalesce(sum(tutar),0) into t from public.butce_kalemleri where proje_id = p_id;
  if p_durum in ('gecici','onayli') and t = 0 then raise exception 'Önce bütçe kalemlerini girin.'; end if;
  if p_durum = 'gecici' then
    if p.durum <> 'taslak' then raise exception 'Yalnızca taslak proje geçici olarak yürürlüğe alınır.'; end if;
    if p.onceki_toplam is null then raise exception 'Artışı denetlemek için önceki projenin toplam bütçesini girin.'; end if;
    oran := (app.ayar('yeniden_degerleme')->>extract(year from p.baslangic)::text)::numeric;
    if oran is null then raise exception '% yılı için yeniden değerleme oranı tanımlı değil. Ayarlardan girin.', extract(year from p.baslangic); end if;
    artis := (t - p.onceki_toplam)::numeric * 100 / p.onceki_toplam;
    if artis > oran then raise exception 'Artış yüzde %, sınır yüzde %. Bu artış geçici projeyle uygulanamaz; kat malikleri kurulunun onayı gerekir.', replace(round(artis,2)::text,'.',','), replace(oran::text,'.',','); end if;
    update public.isletme_projeleri set durum = 'gecici', gecici_baslangic = coalesce(p_tarih, app.bugun()), gecici_bitis = (coalesce(p_tarih, app.bugun()) + make_interval(months => (k->>'gecici_ay')::int))::date where id = p_id;
  elsif p_durum = 'onayli' then
    if p.durum not in ('taslak','gecici') then raise exception 'Bu proje onaylanamaz.'; end if;
    if p_tarih is null or p_karar is null then raise exception 'Kurul karar tarihini ve ilgili kararı seçin.'; end if;
    select x.* into v from public.kararlar x where x.id = p_karar and x.site_id = app.site();
    if v.id is null then raise exception 'Karar bulunamadı.'; end if;
    esik := (k->>'kabul_orani')::numeric;
    if esik is not null and coalesce(v.kabul * 100.0 / nullif(v.kabul + v.ret + v.cekimser, 0), 0) < esik then raise exception 'Karar için gereken yüzde % kabul oranı sağlanmamış.', esik; end if;
    update public.isletme_projeleri set durum = 'onayli', karar_tarihi = p_tarih, karar_id = p_karar, tutanak_yol = coalesce(p_tutanak, tutanak_yol) where id = p_id;
  elsif p_durum in ('taslak','arsiv') then
    if p_durum = 'taslak' and p.durum = 'onayli' then raise exception 'Kurul onaylı proje taslağa döndürülemez.'; end if;
    update public.isletme_projeleri set durum = p_durum where id = p_id;
  else raise exception 'Bilinmeyen durum.'; end if;
end $$;

create table public.anketler (like app.sablon including all, soru text not null, aciklama text, secenekler text[] not null check (cardinality(secenekler) >= 2), bitis date, aktif boolean not null default true);
create table public.anket_oylari (like app.sablon including all, anket_id uuid not null references public.anketler(id) on delete cascade, kullanici_id uuid not null default auth.uid() references auth.users(id) on delete cascade, secenek int not null, unique (anket_id, kullanici_id));
create or replace function public.anket_oyla(p_anket uuid, p_secenek int) returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.rol() is distinct from 'sakin' then raise exception 'Yalnızca sakinler oy verebilir.' using errcode = '42501'; end if;
  if not exists (select 1 from public.anketler a where a.id = p_anket and a.site_id = app.site() and a.aktif and (a.bitis is null or a.bitis >= app.bugun()) and p_secenek between 1 and cardinality(a.secenekler)) then raise exception 'Anket kapalı.'; end if;
  insert into public.anket_oylari (anket_id, secenek) values (p_anket, p_secenek) on conflict (anket_id, kullanici_id) do update set secenek = excluded.secenek;
end $$;
create or replace function public.anket_sonuclari() returns table (anket_id uuid, secenek int, oy bigint) language sql stable security definer set search_path = '' as $$
  select o.anket_id, o.secenek, count(*) from public.anket_oylari o where o.site_id = app.site() and app.rol() is not null group by 1, 2 $$;

-- Sakinlere de açık gelir-gider özeti: kişi adı ve daire borcu içermez
create or replace function public.gelir_gider(p_bas date, p_bit date) returns table (yon text, baslik text, tutar bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  if app.rol() not in ('yonetici','sakin') or app.rol() is null then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return query
    select 'gelir', case h.tur when 'tahsilat' then 'Aidat ve diğer tahsilatlar' else 'Diğer gelirler' end, sum(h.tutar)::bigint from public.hesap_hareketleri h
      where h.site_id = app.site() and h.tur in ('tahsilat','diger_gelir') and h.tarih between p_bas and p_bit group by h.tur having sum(h.tutar) <> 0
    union all
    select 'gider', k.ad, (-sum(h.tutar))::bigint from public.hesap_hareketleri h join public.giderler g on g.id = h.kaynak_id join public.gider_kategorileri k on k.id = g.kategori_id
      where h.site_id = app.site() and h.tur = 'gider' and h.tarih between p_bas and p_bit group by k.ad having sum(h.tutar) <> 0 order by 1, 3 desc;
end $$;

create or replace function public.rapor_aylik(p_yil int) returns table (ay date, tahakkuk bigint, tahsil bigint, gelir bigint, gider bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.yonetici_sart();
  return query select g::date,
    coalesce((select sum(t.tutar) from public.tahakkuklar t where t.site_id = app.site() and t.durum = 'aktif' and t.donem = g::date),0)::bigint,
    coalesce((select sum(d.tutar) from public.tahsilat_dagitimlari d join public.tahakkuklar t on t.id = d.tahakkuk_id where d.site_id = app.site() and d.aktif and t.donem = g::date),0)::bigint,
    coalesce((select sum(h.tutar) from public.hesap_hareketleri h where h.site_id = app.site() and h.tur in ('tahsilat','diger_gelir') and date_trunc('month', h.tarih) = g),0)::bigint,
    coalesce((select -sum(h.tutar) from public.hesap_hareketleri h where h.site_id = app.site() and h.tur = 'gider' and date_trunc('month', h.tarih) = g),0)::bigint
  from generate_series(make_date(p_yil,1,1)::timestamp, make_date(p_yil,12,1)::timestamp, '1 month') g;
end $$;

create or replace function public.rapor_butce(p_proje uuid) returns table (kategori text, butce bigint, gerceklesen bigint) language plpgsql stable security definer set search_path = '' as $$
declare p public.isletme_projeleri;
begin
  perform app.yonetici_sart(); select * into p from public.isletme_projeleri where id = p_proje and site_id = app.site();
  return query select k.ad, coalesce(b.tutar,0)::bigint, coalesce((select sum(g.tutar) from public.giderler g where g.kategori_id = k.id and g.durum <> 'iptal' and g.tarih between p.baslangic and p.bitis),0)::bigint
  from public.gider_kategorileri k left join public.butce_kalemleri b on b.kategori_id = k.id and b.proje_id = p_proje
  where k.site_id = app.site() and (b.id is not null or exists (select 1 from public.giderler g where g.kategori_id = k.id and g.durum <> 'iptal' and g.tarih between p.baslangic and p.bitis)) order by k.ad;
end $$;

-- Yönetici ana ekranı tek sorguda
create or replace function public.yonetici_ozet() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s uuid := app.site(); g date := app.bugun(); a date := date_trunc('month', app.bugun())::date; j jsonb := '{}';
begin
  perform app.yonetici_sart();
  j := jsonb_build_object(
    'dikkat', (select coalesce(jsonb_agg(x order by x->>'onem'), '[]') from (
      select jsonb_build_object('onem','1','tur','gelmedi','metin', p.ad || ' göreve gelmedi (' || to_char(k.baslangic at time zone 'Europe/Istanbul','HH24:MI') || ')','link','/personel?sekme=mesai') x
        from public.mesai_karsilastirma k join public.personel p on p.id = k.personel_id where k.site_id = s and k.sonuc in ('gecikiyor','gelmedi') and k.bitis > now() - interval '4 hours' and app.plan_yayinda(k.tarih)
      union all select jsonb_build_object('onem','1','tur','acil','metin','Acil talep: #' || no || ' ' || konu,'link','/talepler') from public.talepler where site_id = s and oncelik = 'acil' and durum in ('yeni','devam')
      union all select jsonb_build_object('onem','1','tur','kazan','metin','Kazan: ' || array_to_string(uyarilar,'. '),'link','/isitma') from (select * from public.kazan_kayitlari where site_id = s order by zaman desc limit 1) z where cardinality(uyarilar) > 0
      union all select jsonb_build_object('onem','2','tur','bos','metin', d.mesaj,'link','/personel') from app.vardiya_denetle(g) d where d.kural = 'bos' and d.tarih between g and g + 7 and app.plan_yayinda(g)
      union all select jsonb_build_object('onem','2','tur','plan','metin', to_char(g,'MM.YYYY') || ' vardiya planı henüz yayınlanmadı','link','/personel') where not app.plan_yayinda(g) and exists (select 1 from public.personel where site_id = s and aktif)
      union all select jsonb_build_object('onem','2','tur','odeme','metin', count(*) || ' ödeme bildirimi onay bekliyor','link','/aidat?sekme=bildirim') from public.odeme_bildirimleri where site_id = s and durum = 'bekliyor' having count(*) > 0
      union all select jsonb_build_object('onem','2','tur','bakim','metin','Bakımı gecikti: ' || ad,'link','/isitma?sekme=bakim') from public.ekipman_durum where site_id = s and aktif and gecikti
      union all select jsonb_build_object('onem','2','tur','izin','metin', count(*) || ' izin veya değişim talebi bekliyor','link','/personel?sekme=izin') from (select id from public.izinler where site_id = s and durum = 'bekliyor' union all select id from public.vardiya_degisimleri where site_id = s and durum = 'bekliyor') q having count(*) > 0
      union all select jsonb_build_object('onem','2','tur','proje','metin','Geçici işletme projesi ' || to_char(gecici_bitis,'DD.MM.YYYY') || ' tarihinde bitiyor','link','/kurul') from public.isletme_projeleri where site_id = s and durum = 'gecici' and gecici_bitis <= g + 30
      union all select jsonb_build_object('onem','3','tur','belge','metin', p.ad || ': ' || b.ad || case when b.bitis < g then ' süresi doldu' else ' ' || to_char(b.bitis,'DD.MM.YYYY') || ' tarihinde bitiyor' end,'link','/personel?sekme=kart') from public.personel_belgeleri b join public.personel p on p.id = b.personel_id where b.site_id = s and p.aktif and b.bitis <= g + 60
      union all select jsonb_build_object('onem','3','tur','stok','metin','Stok azaldı: ' || ad,'link','/demirbas') from public.stok_durum where site_id = s and aktif and miktar <= asgari and asgari > 0
      union all select jsonb_build_object('onem','3','tur','yedek','metin','Bir haftadır yedek alınmadı','link','/ayarlar?sekme=yedek') where coalesce((app.ayar('yedek')->>'son')::timestamptz, '-infinity') < now() - interval '7 days'
    ) q),
    'tahsilat', (select jsonb_build_object('tahakkuk', coalesce(sum(tutar),0), 'tahsil', coalesce(sum(odenen),0), 'kalan', coalesce(sum(kalan),0), 'odemeyen', count(distinct daire_id) filter (where kalan > 0)) from public.tahakkuk_durum where site_id = s and donem = a and durum = 'aktif'),
    'toplam_borc', (select coalesce(sum(greatest(bakiye,0)),0) from public.daire_bakiye where site_id = s),
    'gorevde', (select coalesce(jsonb_agg(jsonb_build_object('ad', p.ad, 'gorev', p.gorev, 'giris', m.giris, 'bitis', v.bitis) order by m.giris), '[]') from public.mesai_kayitlari m join public.personel p on p.id = m.personel_id left join public.vardiyalar v on v.id = m.vardiya_id where m.site_id = s and m.cikis is null),
    'siradaki', (select coalesce(jsonb_agg(q), '[]') from (select p.ad, p.gorev, v.baslangic from public.vardiyalar v join public.personel p on p.id = v.personel_id where v.site_id = s and v.baslangic > now() and app.plan_yayinda(v.tarih) order by v.baslangic limit 2) q),
    'para', jsonb_build_object('kasa', (select coalesce(sum(bakiye),0) from public.hesap_bakiye where site_id = s and tur = 'kasa'), 'banka', (select coalesce(sum(bakiye),0) from public.hesap_bakiye where site_id = s and tur = 'banka'),
      'gelir', (select coalesce(sum(tutar),0) from public.hesap_hareketleri where site_id = s and tur in ('tahsilat','diger_gelir') and tarih >= a), 'gider', (select coalesce(-sum(tutar),0) from public.hesap_hareketleri where site_id = s and tur = 'gider' and tarih >= a)),
    'isitma', jsonb_build_object('son', (select to_jsonb(k) from public.kazan_kayitlari k where k.site_id = s order by zaman desc limit 1),
      'bu_ay', app.gaz_tuketimi(a, (a + interval '1 month')::date), 'gecen_ay', app.gaz_tuketimi((a - interval '1 month')::date, a)),
    'acik_talep', (select count(*) from public.talepler where site_id = s and durum in ('yeni','devam')), 'acik_gorev', (select count(*) from public.gorevler where site_id = s and durum in ('yeni','devam') and son_tarih <= g));
  return j;
end $$;

-- Sayaç farklarının toplamı; sayaç değişen kayıtta fark alınmaz
create or replace function app.gaz_tuketimi(p_bas date, p_bit date) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(0, q.fark)),0) from (select k.zaman, case when k.sayac_degisti then 0 else k.sayac - lag(k.sayac) over (order by k.zaman) end fark from public.kazan_kayitlari k where k.site_id = app.site() and k.sayac is not null) q
  where q.zaman >= p_bas::timestamp at time zone 'Europe/Istanbul' and q.zaman < p_bit::timestamp at time zone 'Europe/Istanbul' $$;
create or replace function public.rapor_isitma(p_yil int) returns table (ay date, tuketim numeric, gecen_yil numeric, maliyet bigint, m2_maliyet numeric, ariza int) language plpgsql stable security definer set search_path = '' as $$
declare m numeric;
begin
  perform app.yonetici_sart(); select sum(d.m2) into m from public.daireler d where d.site_id = app.site();
  return query select g::date, app.gaz_tuketimi(g::date, (g + interval '1 month')::date), app.gaz_tuketimi((g - interval '1 year')::date, (g - interval '11 month')::date), q.t::bigint, round(q.t / 100 / nullif(m,0), 2),
    (select count(*)::int from public.kazan_kayitlari k where k.site_id = app.site() and k.durum = 'ariza' and date_trunc('month', k.zaman at time zone 'Europe/Istanbul') = g)
  from generate_series(make_date(p_yil,1,1)::timestamp, make_date(p_yil,12,1)::timestamp, '1 month') g, lateral (select coalesce(sum(d.toplam_gider),0) t from public.isitma_donemleri d where d.site_id = app.site() and d.durum = 'onayli' and d.tur = 'isinma' and d.donem = g::date) q;
end $$;

-- ---- Günlük otomatik işler (cron çağırır; elle tekrar çalışsa da çift kayıt oluşmaz) ----
create or replace function app.gunluk_isler() returns void language plpgsql security definer set search_path = '' as $$
declare s record; r record; g date := app.bugun(); a jsonb; d date := date_trunc('month', app.bugun())::date; k int;
begin
  for s in select id from public.siteler loop
    perform set_config('app.site', s.id::text, true);
    begin
      perform app.gorev_uret(g);
      a := app.ayar('aidat');
      if (a->>'otomatik')::boolean and (a->>'tutar')::bigint > 0 and extract(day from g) >= (a->>'tahakkuk_gunu')::int then
        for r in select * from app.tahakkuk_hesapla(a->>'yontem', (a->>'tutar')::bigint, a->>'tutar_tipi', '{}') h where not exists (select 1 from public.tahakkuklar t where t.daire_id = h.daire_id and t.donem = d and t.kalem = 'aidat' and t.otomatik) loop
          perform app.borc_yaz(r.daire_id, d, 'aidat', r.tutar, d + (a->>'son_odeme_gunu')::int - 1, to_char(d,'MM.YYYY') || ' aidatı', true); end loop;
      end if;
      insert into public.giderler (kategori_id, tedarikci_id, tutar, tarih, vade, aciklama, kaynak_id, donem, site_id)
      select x.kategori_id, x.tedarikci_id, x.tutar, d + x.tekrar_gunu - 1, d + x.tekrar_gunu - 1, x.aciklama, x.id, d, x.site_id from public.giderler x
      where x.site_id = s.id and x.tekrar_gunu is not null and x.durum <> 'iptal' and date_trunc('month', x.tarih) < d and extract(day from g) >= x.tekrar_gunu on conflict (kaynak_id, donem) do nothing;
      for r in select b.*, p.ad kisi from public.personel_belgeleri b join public.personel p on p.id = b.personel_id and p.aktif where b.site_id = s.id and b.bitis is not null loop
        for k in select x::int from jsonb_array_elements_text(app.ayar('belge_uyari')->'gunler') x loop
          if r.bitis - g <= k and r.bitis >= g then perform app.bildir_yonetici('Belge süresi doluyor', r.kisi || ': ' || r.ad || ' ' || to_char(r.bitis,'DD.MM.YYYY'), '/personel?sekme=kart', 'belge-' || r.id || '-' || r.bitis || '-' || k); end if; end loop; end loop;
      for r in select * from public.isletme_projeleri p where p.site_id = s.id and p.durum = 'gecici' loop
        for k in select x::int from jsonb_array_elements_text(app.ayar('isletme_projesi')->'uyari_gunleri') x loop
          if r.gecici_bitis - g <= k then perform app.bildir_yonetici('Geçici işletme projesi bitiyor', r.ad || ' ' || to_char(r.gecici_bitis,'DD.MM.YYYY') || ' tarihinde sona erer. Kurul kararı alın.', '/kurul', 'proje-' || r.id || '-' || r.gecici_bitis || '-' || k); end if; end loop; end loop;
      for r in select * from public.ekipman_durum e where e.site_id = s.id and e.aktif and e.sonraki_bakim <= g + 7 loop
        perform app.bildir_yonetici('Bakım zamanı', r.ad || ': ' || to_char(r.sonraki_bakim,'DD.MM.YYYY'), '/isitma?sekme=bakim', 'bakim-' || r.id || '-' || r.sonraki_bakim); end loop;
      delete from public.ziyaretciler z where z.site_id = s.id and z.durum <> 'iceride' and coalesce(z.cikis, z.created_at) < now() - make_interval(days => (app.ayar('kvkk')->>'ziyaretci_gun')::int);
      delete from public.bildirimler b where b.site_id = s.id and b.okundu and b.created_at < now() - interval '180 days';
      for r in select p.id from public.personel p where p.site_id = s.id and p.isten_ayrilma <= g and p.aktif loop
        update public.personel set aktif = false where id = r.id; end loop;
    exception when others then
      perform app.bildir_yonetici('Günlük işler tamamlanamadı', sqlerrm, '/ayarlar', 'hata-' || g);
    end;
  end loop;
  perform set_config('app.site', '', true);
end $$;
-- Kartı kapatılan personelin hesabı da aynı anda kapanır
create or replace function app.personel_kapat() returns trigger language plpgsql security definer set search_path = '' as $$
begin if old.aktif and not new.aktif then update public.profiller set aktif = false where personel_id = new.id; end if; return new; end $$;
create trigger personel_kapat after update on public.personel for each row execute function app.personel_kapat();

create or replace function app.gec_kalan_kontrol() returns void language plpgsql security definer set search_path = '' as $$
declare s record; r record;
begin
  for s in select id from public.siteler loop
    perform set_config('app.site', s.id::text, true);
    for r in select k.*, p.ad from public.mesai_karsilastirma k join public.personel p on p.id = k.personel_id where k.site_id = s.id and k.sonuc in ('gecikiyor','gelmedi') and k.baslangic > now() - interval '12 hours' and app.plan_yayinda(k.tarih) loop
      perform app.bildir_yonetici('Personel göreve gelmedi', r.ad || ' ' || to_char(r.baslangic at time zone 'Europe/Istanbul','HH24:MI') || ' vardiyasına giriş yapmadı.', '/personel?sekme=mesai', 'gec-' || r.vardiya_id); end loop;
  end loop;
  perform set_config('app.site', '', true);
end $$;
-- Yönetici, cron beklemeden bugünün işlerini oluşturabilir
create or replace function public.bugunu_hazirla() returns int language plpgsql security definer set search_path = '' as $$
begin perform app.yonetici_sart(); return app.gorev_uret(app.bugun()); end $$;
