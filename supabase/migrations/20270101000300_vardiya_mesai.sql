-- 3) VARDİYA PLANI, OTOMATİK KONTROLLER, GERÇEK MESAİ, İZİN, PUANTAJ
create table public.vardiya_turleri (
  like app.sablon including all,
  ad text not null, kod text not null, baslangic time not null, bitis time not null, ara_dk int not null default 0 check (ara_dk >= 0),
  renk text not null default '#17494d', gorevler text[] not null default '{guvenlik}', aktif boolean not null default true, unique (site_id, kod)
);
create table public.vardiya_planlari (like app.sablon including all, ay date not null check (extract(day from ay) = 1), durum text not null default 'taslak' check (durum in ('taslak','yayinda')), yayin_zamani timestamptz, unique (site_id, ay));

create table public.vardiyalar (
  like app.sablon including all,
  personel_id uuid not null references public.personel(id), tur_id uuid not null references public.vardiya_turleri(id),
  tarih date not null, -- gece yarısını geçen vardiya başladığı güne yazılır
  baslangic timestamptz not null, bitis timestamptz not null, ara_dk int not null, notlar text,
  unique (personel_id, tarih, tur_id)
);
create index on public.vardiyalar (site_id, tarih);

create or replace function app.vardiya_saatleri() returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.vardiya_turleri;
begin
  select * into t from public.vardiya_turleri where id = new.tur_id;
  new.baslangic := (new.tarih + t.baslangic) at time zone 'Europe/Istanbul';
  new.bitis := (new.tarih + case when t.bitis <= t.baslangic then 1 else 0 end + t.bitis) at time zone 'Europe/Istanbul';
  new.ara_dk := t.ara_dk;
  return new;
end $$;
create trigger vardiya_saatleri before insert or update of tur_id, tarih on public.vardiyalar for each row execute function app.vardiya_saatleri();

create table public.izinler (
  like app.sablon including all,
  personel_id uuid not null references public.personel(id), tur text not null check (tur in ('yillik','rapor','mazeret','ucretsiz')),
  baslangic date not null, bitis date not null check (bitis >= baslangic), aciklama text,
  durum text not null default 'bekliyor' check (durum in ('bekliyor','onayli','reddedildi','iptal')), cozum text, karar_notu text
);
create table public.vardiya_degisimleri (
  like app.sablon including all,
  vardiya_id uuid not null references public.vardiyalar(id) on delete cascade, isteyen_id uuid not null references public.personel(id), hedef_id uuid not null references public.personel(id),
  aciklama text, durum text not null default 'bekliyor' check (durum in ('bekliyor','onayli','reddedildi')), karar_notu text
);
create table public.devir_notlari (
  like app.sablon including all,
  personel_id uuid not null references public.personel(id), metin text not null, onaylayan_id uuid references public.personel(id), onay_zamani timestamptz, gerekce text
);
create table public.mesai_kayitlari (
  like app.sablon including all,
  personel_id uuid not null references public.personel(id), vardiya_id uuid references public.vardiyalar(id) on delete set null,
  gun date not null, giris timestamptz not null, cikis timestamptz, yontem text not null default 'dugme' check (yontem in ('dugme','qr','yonetici')), duzeltildi boolean not null default false,
  check (cikis is null or cikis > giris)
);
create unique index tek_acik_mesai on public.mesai_kayitlari (personel_id) where cikis is null;
create index on public.mesai_kayitlari (site_id, gun);
create table public.mesai_duzeltmeleri (
  like app.sablon including all,
  mesai_id uuid references public.mesai_kayitlari(id), personel_id uuid not null references public.personel(id),
  eski_giris timestamptz, eski_cikis timestamptz, yeni_giris timestamptz not null, yeni_cikis timestamptz, gerekce text not null,
  durum text not null default 'bekliyor' check (durum in ('bekliyor','onayli','reddedildi')), karar_notu text
);

-- Aralığın gece dönemine (varsayılan 20:00-06:00) düşen dakikası
create or replace function app.gece_dk(p_bas timestamptz, p_bit timestamptz) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(greatest(0, extract(epoch from least(p_bit, (g + 1 + (k->>'gece_bitis')::time) at time zone 'Europe/Istanbul') - greatest(p_bas, (g + (k->>'gece_baslangic')::time) at time zone 'Europe/Istanbul')) / 60)), 0)
  from (select app.ayar('vardiya_kurallari') k) a,
       lateral (select x::date g from generate_series(((p_bas at time zone 'Europe/Istanbul')::date - 1)::timestamp, (p_bit at time zone 'Europe/Istanbul')::date::timestamp, '1 day') x) s $$;

create or replace function app.net_saat(v public.vardiyalar) returns numeric language sql immutable set search_path = '' as
$$ select round((extract(epoch from v.bitis - v.baslangic) / 60 - v.ara_dk) / 60, 2) $$;

-- Planı 8.4'teki kurallara göre denetler
create or replace function app.vardiya_denetle(p_ay date, p_personel uuid default null) returns table (personel_id uuid, tarih date, kural text, seviye text, mesaj text)
language plpgsql stable security definer set search_path = '' as $$
declare k jsonb := app.ayar('vardiya_kurallari'); s jsonb := app.ayar('vardiya_kurallari')->'seviye'; b date := date_trunc('month', p_ay)::date; e date; v_site uuid := app.site();
  dinlenme numeric := (k->>'dinlenme_saat')::numeric; tatil numeric := (k->>'tatil_saat')::numeric; gunluk numeric := (k->>'gunluk_saat')::numeric;
  gece numeric := (k->>'gece_saat')::numeric; hafta numeric := (k->>'haftalik_saat')::numeric; kisi int := (k->>'nokta_kisi')::int; t0 timestamptz; t1 timestamptz;
begin
  e := (b + interval '1 month')::date;
  -- 1. Çakışma
  return query select x.personel_id, y.tarih, 'cakisma', s->>'cakisma', 'Aynı saatte iki vardiya var.'
    from public.vardiyalar x join public.vardiyalar y on y.personel_id = x.personel_id and y.id <> x.id and (y.baslangic, y.id) > (x.baslangic, x.id) and y.baslangic < x.bitis
    where x.site_id = v_site and y.tarih >= b and y.tarih < e and (p_personel is null or x.personel_id = p_personel);
  -- 2. İki vardiya arası dinlenme
  return query select q.personel_id, q.tarih, 'dinlenme', s->>'dinlenme', format('Önceki vardiyadan sonra yalnızca %s saat dinlenme var (en az %s).', round(q.ara, 1), dinlenme)
    from (select v.personel_id, v.tarih, extract(epoch from v.baslangic - lag(v.bitis) over (partition by v.personel_id order by v.baslangic)) / 3600 ara from public.vardiyalar v
          where v.site_id = v_site and v.tarih >= b - 3 and v.tarih < e and (p_personel is null or v.personel_id = p_personel)) q
    where q.tarih >= b and q.ara >= 0 and q.ara < dinlenme;
  -- 3. Her 7 günlük pencerede kesintisiz hafta tatili
  return query
    with p as (select distinct v.personel_id pid from public.vardiyalar v where v.site_id = v_site and v.tarih >= b and v.tarih < e and (p_personel is null or v.personel_id = p_personel)),
    w as (select p.pid, g::date gun, g at time zone 'Europe/Istanbul' bas, (g + interval '7 day') at time zone 'Europe/Istanbul' bit from p, generate_series((b - 6)::timestamp, (e - 1)::timestamp, '1 day') g),
    a as (select w.pid, w.gun, w.bas, w.bit, greatest(v.baslangic, w.bas) vb, least(v.bitis, w.bit) vs from w join public.vardiyalar v on v.personel_id = w.pid and v.baslangic < w.bit and v.bitis > w.bas),
    o as (select a.pid, a.gun, a.bit, a.vs, a.vb - coalesce(max(a.vs) over (partition by a.pid, a.gun order by a.vb rows between unbounded preceding and 1 preceding), a.bas) bosluk from a),
    z as (select o.pid, o.gun, greatest(max(o.bosluk), max(o.bit) - max(o.vs)) enb from o group by o.pid, o.gun)
    select z.pid, min(greatest(z.gun + 6, b)), 'tatil', s->>'tatil', format('7 gün içinde kesintisiz %s saat hafta tatili yok.', tatil) from z where z.enb < make_interval(hours => tatil::int) group by z.pid;
  -- 4. Günlük net çalışma
  return query select v.personel_id, v.tarih, 'gunluk', s->>'gunluk', format('Günlük net çalışma %s saat (en çok %s).', sum(app.net_saat(v)), gunluk)
    from public.vardiyalar v where v.site_id = v_site and v.tarih >= b and v.tarih < e and (p_personel is null or v.personel_id = p_personel) group by v.personel_id, v.tarih having sum(app.net_saat(v)) > gunluk;
  -- 5. Gece çalışması (vardiyanın yarısından fazlası geceye düşüyorsa gece vardiyasıdır)
  return query select v.personel_id, v.tarih, 'gece',
      case when pr.gorev = 'guvenlik' and pr.gece_onay then 'uyar' else s->>'gece' end,
      format('Gece vardiyası net %s saat (en çok %s).', app.net_saat(v), gece) || case when pr.gorev = 'guvenlik' and pr.gece_onay then ' Yazılı onay var.' when pr.gorev = 'guvenlik' then ' Personelin yazılı onayı yok.' else '' end
    from public.vardiyalar v join public.personel pr on pr.id = v.personel_id
    where v.site_id = v_site and v.tarih >= b and v.tarih < e and (p_personel is null or v.personel_id = p_personel) and app.net_saat(v) > gece
      and app.gece_dk(v.baslangic, v.bitis) > extract(epoch from v.bitis - v.baslangic) / 120;
  -- 6. Haftalık (pazartesi-pazar) net çalışma
  return query select v.personel_id, greatest(date_trunc('week', v.tarih)::date, b), 'haftalik', s->>'haftalik', format('Haftalık net %s saat: %s saat fazla mesai.', sum(app.net_saat(v)), sum(app.net_saat(v)) - hafta)
    from public.vardiyalar v where v.site_id = v_site and v.tarih >= date_trunc('week', b)::date and v.tarih < (date_trunc('week', e - 1) + interval '7 day')::date and (p_personel is null or v.personel_id = p_personel)
    group by v.personel_id, date_trunc('week', v.tarih) having sum(app.net_saat(v)) > hafta;
  -- 7. İzinli kişiye vardiya
  return query select v.personel_id, v.tarih, 'izinli', s->>'izinli', 'Personel bu gün izinli.' from public.vardiyalar v join public.izinler i on i.personel_id = v.personel_id and i.durum = 'onayli' and v.tarih between i.baslangic and i.bitis
    where v.site_id = v_site and v.tarih >= b and v.tarih < e and (p_personel is null or v.personel_id = p_personel);
  -- 8. Güvenlik noktası boş. Ayın vardiya günü ilk vardiyanın saatinden başlar, ertesi ayın aynı saatinde biter.
  if p_personel is null and kisi > 0 and exists (select 1 from public.personel pr where pr.site_id = v_site and pr.gorev = 'guvenlik' and pr.aktif) then
    select coalesce(min(v.baslangic), b::timestamp at time zone 'Europe/Istanbul') into t0 from public.vardiyalar v join public.personel pr on pr.id = v.personel_id where v.site_id = v_site and v.tarih = b and pr.gorev = 'guvenlik';
    t1 := t0 + (e - b) * interval '1 day';
    return query
      with v as (select x.baslangic, x.bitis from public.vardiyalar x join public.personel pr on pr.id = x.personel_id where x.site_id = v_site and pr.gorev = 'guvenlik' and x.bitis > t0 and x.baslangic < t1),
      n as (select t0 z union select v.baslangic from v where v.baslangic > t0 union select v.bitis from v where v.bitis < t1),
      a as (select n.z, lead(n.z, 1, t1) over (order by n.z) son, (select count(*) from v where v.baslangic <= n.z and v.bitis > n.z) c from n)
      select null::uuid, (a.z at time zone 'Europe/Istanbul')::date, 'bos', s->>'bos', format('Güvenlik noktası boş: %s – %s', to_char(a.z at time zone 'Europe/Istanbul','DD.MM HH24:MI'), to_char(a.son at time zone 'Europe/Istanbul','DD.MM HH24:MI')) from a where a.c < kisi order by a.z;
  end if;
end $$;
create or replace function public.vardiya_denetle(p_ay date) returns table (personel_id uuid, tarih date, kural text, seviye text, mesaj text) language plpgsql stable security definer set search_path = '' as $$
begin perform app.yonetici_sart(); return query select * from app.vardiya_denetle(p_ay) d order by d.seviye, d.tarih; end $$;

create or replace function app.plan_yayinda(p_tarih date) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.vardiya_planlari where site_id = app.site() and ay = date_trunc('month', p_tarih)::date and durum = 'yayinda') $$;

create or replace function app.engel_varsa_dur(p_personel uuid, p_tarih date) returns void language plpgsql security definer set search_path = '' as $$
declare m text;
begin
  select string_agg(distinct to_char(d.tarih,'DD.MM') || ': ' || d.mesaj, E'\n') into m from (select * from app.vardiya_denetle(p_tarih, p_personel) union select * from app.vardiya_denetle((p_tarih + 7), p_personel)) d
    where d.seviye = 'engelle' and d.tarih between p_tarih - 7 and p_tarih + 7;
  if m is not null then raise exception '%', m using errcode = 'P0001', hint = 'kural'; end if;
end $$;

-- Tek hücre: p_tur boşsa vardiya kaldırılır. Yayındaki planda kurallar hemen denetlenir ve personel bilgilendirilir.
create or replace function public.vardiya_ata(p_personel uuid, p_tarih date, p_tur uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.yonetici_sart();
  if not exists (select 1 from public.personel where id = p_personel and site_id = app.site()) then raise exception 'Personel bulunamadı.'; end if;
  insert into public.vardiya_planlari (ay) values (date_trunc('month', p_tarih)::date) on conflict do nothing;
  delete from public.vardiyalar where personel_id = p_personel and tarih = p_tarih;
  if p_tur is not null then
    if not exists (select 1 from public.vardiya_turleri where id = p_tur and site_id = app.site()) then raise exception 'Vardiya türü bulunamadı.'; end if;
    insert into public.vardiyalar (personel_id, tarih, tur_id) values (p_personel, p_tarih, p_tur);
  end if;
  if app.plan_yayinda(p_tarih) then
    if p_tur is not null then perform app.engel_varsa_dur(p_personel, p_tarih); end if;
    perform app.bildir_personel(p_personel, 'Vardiyanız değişti', to_char(p_tarih,'DD.MM.YYYY') || ' günü için planınız güncellendi.', '/vardiyam');
  end if;
end $$;

-- Şablon A: 8 günlük döngü S S A A G G - -   |   Şablon B: 4 günlük döngü 12 saat gündüz, 12 saat gece, 2 izin   |   haftaici: pazartesi-cuma
create or replace function public.vardiya_sablon_uygula(p_ay date, p_sablon text, p_personel uuid[]) returns int language plpgsql security definer set search_path = '' as $$
declare g date; i int; n int := 0; v_kod text; v_tur uuid; b date := date_trunc('month', p_ay)::date; gun int;
begin
  perform app.yonetici_sart();
  if app.plan_yayinda(b) then raise exception 'Bu ay yayında. Önce taslağa alın.'; end if;
  if p_sablon in ('A','B') and coalesce(array_length(p_personel,1),0) <> 4 then raise exception 'Bu şablon tam 4 güvenlik ister. Seçili: %', coalesce(array_length(p_personel,1),0); end if;
  if exists (select 1 from unnest(p_personel) u where not exists (select 1 from public.personel where id = u and site_id = app.site())) then raise exception 'Personel bulunamadı.'; end if;
  insert into public.vardiya_planlari (ay) values (b) on conflict do nothing;
  delete from public.vardiyalar where site_id = app.site() and personel_id = any(p_personel) and tarih >= b and tarih < b + interval '1 month';
  for g in select x::date from generate_series(b::timestamp, (b + interval '1 month' - interval '1 day')::timestamp, '1 day') x loop
    gun := g - date '2024-01-01'; -- sabit başlangıç: döngü ay değişiminde bozulmaz
    for i in 1..array_length(p_personel,1) loop
      v_kod := case p_sablon
        when 'A' then (array['S','S','A','A','G','G',null,null])[((gun + 2*(i-1)) % 8) + 1]
        when 'B' then (array['GN','GC',null,null])[((gun + (i-1)) % 4) + 1]
        when 'haftaici' then case when extract(isodow from g) <= 5 then 'HI' end end;
      continue when v_kod is null;
      select id into v_tur from public.vardiya_turleri where site_id = app.site() and kod = v_kod;
      if v_tur is null then raise exception 'Vardiya türü eksik: %', v_kod; end if;
      continue when exists (select 1 from public.izinler z where z.personel_id = p_personel[i] and z.durum = 'onayli' and g between z.baslangic and z.bitis);
      insert into public.vardiyalar (personel_id, tarih, tur_id) values (p_personel[i], g, v_tur); n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

create or replace function public.vardiya_kopyala(p_ay date) returns int language plpgsql security definer set search_path = '' as $$
declare b date := date_trunc('month', p_ay)::date; n int;
begin
  perform app.yonetici_sart();
  if app.plan_yayinda(b) then raise exception 'Bu ay yayında. Önce taslağa alın.'; end if;
  insert into public.vardiya_planlari (ay) values (b) on conflict do nothing;
  delete from public.vardiyalar where site_id = app.site() and tarih >= b and tarih < b + interval '1 month';
  -- Haftanın günleri tutsun diye geçen ayın aynı gününden (28 veya 35 gün önce) kopyalanır
  insert into public.vardiyalar (personel_id, tarih, tur_id)
  select v.personel_id, g::date, v.tur_id from generate_series(b::timestamp, (b + interval '1 month' - interval '1 day')::timestamp, '1 day') g
  join public.vardiyalar v on v.site_id = app.site() and v.tarih = case when g::date - 28 < b then g::date - 28 else g::date - 35 end
  join public.personel p on p.id = v.personel_id and p.aktif
  where not exists (select 1 from public.izinler z where z.personel_id = v.personel_id and z.durum = 'onayli' and g::date between z.baslangic and z.bitis);
  get diagnostics n = row_count; return n;
end $$;

create or replace function public.vardiya_yayinla(p_ay date, p_yayin boolean) returns void language plpgsql security definer set search_path = '' as $$
declare b date := date_trunc('month', p_ay)::date; n int; r record;
begin
  perform app.yonetici_sart();
  if p_yayin then
    select count(*) into n from app.vardiya_denetle(b) d where d.seviye = 'engelle';
    if n > 0 then raise exception 'Plan yayınlanamadı: düzeltilmesi gereken % kural ihlali var.', n; end if;
  end if;
  insert into public.vardiya_planlari (ay, durum, yayin_zamani) values (b, case when p_yayin then 'yayinda' else 'taslak' end, case when p_yayin then now() end)
  on conflict (site_id, ay) do update set durum = excluded.durum, yayin_zamani = excluded.yayin_zamani;
  if p_yayin then
    for r in select distinct personel_id from public.vardiyalar where site_id = app.site() and tarih >= b and tarih < b + interval '1 month' loop
      perform app.bildir_personel(r.personel_id, 'Vardiya planı yayınlandı', to_char(b,'MM.YYYY') || ' dönemi planınızı görebilirsiniz.', '/vardiyam'); end loop;
  end if;
end $$;

-- Boş vardiya için kurallara uyan kişiler (atamayı deneyip geri alır)
create or replace function public.uygun_personel(p_tarih date, p_tur uuid) returns table (personel_id uuid, ad text, aylik_saat numeric) language plpgsql security definer set search_path = '' as $$
declare p record; uygun boolean;
begin
  perform app.yonetici_sart();
  for p in select x.id, x.ad from public.personel x join public.vardiya_turleri t on t.id = p_tur and x.gorev = any(t.gorevler)
           where x.site_id = app.site() and x.aktif and not exists (select 1 from public.vardiyalar v where v.personel_id = x.id and v.tarih = p_tarih) order by x.sira, x.ad loop
    uygun := false;
    begin
      insert into public.vardiyalar (personel_id, tarih, tur_id) values (p.id, p_tarih, p_tur);
      perform app.engel_varsa_dur(p.id, p_tarih);
      raise exception 'geri al' using errcode = 'GA001';
    exception when sqlstate 'GA001' then uygun := true; when others then uygun := false; end;
    if uygun then personel_id := p.id; ad := p.ad;
      select coalesce(sum(app.net_saat(v)),0) into aylik_saat from public.vardiyalar v where v.personel_id = p.id and date_trunc('month', v.tarih) = date_trunc('month', p_tarih);
      return next; end if;
  end loop;
end $$;

-- ---- İzin ----
create or replace function public.izin_iste(p_tur text, p_baslangic date, p_bitis date, p_aciklama text, p_personel uuid default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; h uuid := case when app.yonetici() then p_personel else app.personel() end;
begin
  if h is null or not exists (select 1 from public.personel where id = h and site_id = app.site()) then raise exception 'Personel bulunamadı.' using errcode = '42501'; end if;
  insert into public.izinler (personel_id, tur, baslangic, bitis, aciklama) values (h, p_tur, p_baslangic, p_bitis, p_aciklama) returning id into v;
  if not app.yonetici() then perform app.bildir_yonetici('Yeni izin talebi', (select ad from public.personel where id = h) || ' izin istedi.', '/personel?sekme=izin'); end if;
  return v;
end $$;
create or replace function public.izin_etkisi(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i public.izinler; p public.personel; kalan int; ort numeric; k jsonb := app.ayar('vardiya_kurallari');
begin
  perform app.yonetici_sart();
  select * into i from public.izinler where id = p_id and site_id = app.site(); select * into p from public.personel where id = i.personel_id;
  select count(*) into kalan from public.personel x where x.site_id = p.site_id and x.gorev = p.gorev and x.aktif and x.id <> p.id
    and not exists (select 1 from public.izinler z where z.personel_id = x.id and z.durum = 'onayli' and z.baslangic <= i.bitis and z.bitis >= i.baslangic);
  if p.gorev = 'guvenlik' then -- üç vardiya × 7,5 saat × 7 gün = haftada 157,5 saat
    ort := case when kalan > 0 then round(157.5 * (k->>'nokta_kisi')::int / kalan, 1) end; end if;
  return jsonb_build_object('kalan_kisi', kalan, 'haftalik_ortalama', ort, 'sinir', (k->>'haftalik_saat')::numeric, 'asiyor', p.gorev = 'guvenlik' and coalesce(ort > (k->>'haftalik_saat')::numeric, true),
    'bosalacak_vardiya', (select count(*) from public.vardiyalar v where v.personel_id = p.id and v.tarih between i.baslangic and i.bitis),
    'kullanilan_yillik', (select coalesce(sum(z.bitis - z.baslangic + 1),0) from public.izinler z where z.personel_id = p.id and z.tur = 'yillik' and z.durum = 'onayli' and extract(year from z.baslangic) = extract(year from i.baslangic)), 'yillik_hak', p.yillik_izin);
end $$;
create or replace function public.izin_karar(p_id uuid, p_onay boolean, p_cozum text default null, p_not text default null) returns void language plpgsql security definer set search_path = '' as $$
declare i public.izinler;
begin
  perform app.yonetici_sart();
  select * into i from public.izinler where id = p_id and site_id = app.site() for update;
  if i.id is null or i.durum <> 'bekliyor' then raise exception 'Bu talep zaten sonuçlanmış.'; end if;
  if p_onay and (public.izin_etkisi(p_id)->>'asiyor')::boolean and coalesce(p_cozum,'') not in ('yedek','fazla_mesai') then
    raise exception 'Kalan güvenliklerin haftalık ortalaması % saat olur ve sınırı aşar. Yedek personel veya fazla mesai seçin.', public.izin_etkisi(p_id)->>'haftalik_ortalama'; end if;
  update public.izinler set durum = case when p_onay then 'onayli' else 'reddedildi' end, cozum = p_cozum, karar_notu = p_not where id = p_id;
  if p_onay then delete from public.vardiyalar where personel_id = i.personel_id and tarih between i.baslangic and i.bitis and baslangic > now(); end if;
  perform app.bildir_personel(i.personel_id, case when p_onay then 'İzniniz onaylandı' else 'İzin talebiniz onaylanmadı' end, to_char(i.baslangic,'DD.MM.YYYY') || ' – ' || to_char(i.bitis,'DD.MM.YYYY') || coalesce('. ' || p_not, ''), '/vardiyam');
end $$;

create or replace function public.degisim_iste(p_vardiya uuid, p_hedef uuid, p_aciklama text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.vardiyalar v where v.id = p_vardiya and v.personel_id = app.personel() and v.baslangic > now() and app.plan_yayinda(v.tarih)) then raise exception 'Yalnızca kendi gelecek vardiyanız için istek açabilirsiniz.'; end if;
  if not exists (select 1 from public.personel h join public.personel b on b.id = app.personel() where h.id = p_hedef and h.site_id = b.site_id and h.gorev = b.gorev and h.id <> b.id and h.aktif) then raise exception 'Aynı görevden bir kişi seçin.'; end if;
  insert into public.vardiya_degisimleri (vardiya_id, isteyen_id, hedef_id, aciklama) values (p_vardiya, app.personel(), p_hedef, p_aciklama);
  perform app.bildir_yonetici('Vardiya değişim talebi', (select ad from public.personel where id = app.personel()) || ' vardiya değişimi istedi.', '/personel?sekme=izin');
end $$;
create or replace function public.degisim_karar(p_id uuid, p_onay boolean, p_not text default null) returns void language plpgsql security definer set search_path = '' as $$
declare d public.vardiya_degisimleri; v public.vardiyalar;
begin
  perform app.yonetici_sart();
  select * into d from public.vardiya_degisimleri where id = p_id and site_id = app.site() for update;
  if d.id is null or d.durum <> 'bekliyor' then raise exception 'Bu talep zaten sonuçlanmış.'; end if;
  select * into v from public.vardiyalar where id = d.vardiya_id;
  if p_onay then
    if v.baslangic <= now() then raise exception 'Başlamış vardiya değiştirilemez.'; end if;
    update public.vardiyalar set personel_id = d.hedef_id where id = v.id;
    perform app.engel_varsa_dur(d.hedef_id, v.tarih);
  end if;
  update public.vardiya_degisimleri set durum = case when p_onay then 'onayli' else 'reddedildi' end, karar_notu = p_not where id = p_id;
  perform app.bildir_personel(d.isteyen_id, 'Vardiya değişim talebiniz ' || case when p_onay then 'onaylandı' else 'onaylanmadı' end, to_char(v.tarih,'DD.MM.YYYY'), '/vardiyam');
  if p_onay then perform app.bildir_personel(d.hedef_id, 'Size yeni vardiya yazıldı', to_char(v.tarih,'DD.MM.YYYY'), '/vardiyam'); end if;
end $$;

-- ---- Giriş / çıkış: saat her zaman sunucudan ----
create or replace function app.qr_uret(p_site uuid, p_an timestamptz) returns text language sql stable security definer set search_path = '' as $$
  select upper(substr(encode(sha256(convert_to(s.gizli_anahtar || floor(extract(epoch from p_an) / 30)::bigint || s.gizli_anahtar, 'UTF8')), 'hex'), 1, 8)) from public.siteler s where s.id = p_site $$;
create or replace function public.qr_kodu() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if app.rol() not in ('yonetici','danisma') or app.rol() is null then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return jsonb_build_object('kod', app.qr_uret(app.site(), now()), 'kalan', 30 - floor(extract(epoch from now()))::bigint % 30);
end $$;

create or replace function public.mesai_basla(p_kod text default null, p_devir_onay boolean default false, p_gerekce text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare p uuid := app.personel(); v uuid; k jsonb := app.ayar('mesai'); vr public.vardiyalar; dn public.devir_notlari; g text; qr boolean := false;
begin
  if p is null then raise exception 'Personel hesabı gerekir.' using errcode = '42501'; end if;
  if exists (select 1 from public.mesai_kayitlari where personel_id = p and cikis is null) then raise exception 'Zaten görevdesiniz.'; end if;
  if p_kod is not null then
    qr := upper(trim(p_kod)) in (app.qr_uret(app.site(), now()), app.qr_uret(app.site(), now() - interval '30 seconds'));
    if not qr then raise exception 'Kodun süresi dolmuş. Ekrandaki yeni kodu okutun.'; end if;
  elsif (k->>'qr_zorunlu')::boolean then raise exception 'Danışmadaki ekranda görünen QR kodu okutun.'; end if;
  select gorev into g from public.personel where id = p;
  if g = 'guvenlik' then
    select * into dn from public.devir_notlari where site_id = app.site() and onay_zamani is null and personel_id <> p order by created_at desc limit 1;
    if dn.id is not null then
      if not p_devir_onay and coalesce(trim(p_gerekce),'') = '' then raise exception 'Önce önceki vardiyanın devir notunu okuyup onaylayın.' using hint = 'devir'; end if;
      update public.devir_notlari set onaylayan_id = p, onay_zamani = now(), gerekce = case when not p_devir_onay then p_gerekce end where site_id = app.site() and onay_zamani is null and personel_id <> p;
    end if;
  end if;
  select * into vr from public.vardiyalar x where x.personel_id = p and now() between x.baslangic - make_interval(mins => (k->>'erken_giris_dk')::int) and x.bitis and app.plan_yayinda(x.tarih) order by x.baslangic limit 1;
  insert into public.mesai_kayitlari (personel_id, vardiya_id, gun, giris, yontem) values (p, vr.id, coalesce(vr.tarih, app.bugun()), now(), case when qr then 'qr' else 'dugme' end) returning id into v;
  return v;
end $$;

create or replace function public.mesai_bitir(p_devir_notu text default null) returns void language plpgsql security definer set search_path = '' as $$
declare p uuid := app.personel(); m public.mesai_kayitlari;
begin
  if p is null then raise exception 'Personel hesabı gerekir.' using errcode = '42501'; end if;
  select * into m from public.mesai_kayitlari where personel_id = p and cikis is null for update;
  if m.id is null then raise exception 'Açık bir mesai kaydınız yok.'; end if;
  if (select gorev from public.personel where id = p) = 'guvenlik' then
    if coalesce(trim(p_devir_notu),'') = '' then raise exception 'Sonraki vardiya için devir notu yazın. Olay yoksa "Olay yok" yazabilirsiniz.'; end if;
    insert into public.devir_notlari (personel_id, metin) values (p, p_devir_notu);
  end if;
  update public.mesai_kayitlari set cikis = greatest(now(), giris + interval '1 second') where id = m.id;
end $$;

create or replace function app.mesai_saat_denetle(p_giris timestamptz, p_cikis timestamptz) returns void language plpgsql stable set search_path = '' as $$
begin
  if p_giris is null then raise exception 'Giriş saatini yazın.'; end if;
  if p_giris > now() or p_cikis > now() then raise exception 'Gelecekteki bir saat yazılamaz.'; end if;
  if p_cikis <= p_giris then raise exception 'Çıkış saati girişten sonra olmalı.'; end if;
end $$;
create or replace function public.mesai_duzeltme_iste(p_mesai uuid, p_giris timestamptz, p_cikis timestamptz, p_gerekce text) returns void language plpgsql security definer set search_path = '' as $$
declare m public.mesai_kayitlari;
begin
  if app.personel() is null then raise exception 'Personel hesabı gerekir.' using errcode = '42501'; end if;
  if p_mesai is not null then select * into m from public.mesai_kayitlari where id = p_mesai and personel_id = app.personel(); if m.id is null then raise exception 'Kayıt bulunamadı.'; end if; end if;
  if coalesce(trim(p_gerekce),'') = '' then raise exception 'Gerekçe yazın.'; end if;
  perform app.mesai_saat_denetle(p_giris, p_cikis);
  insert into public.mesai_duzeltmeleri (mesai_id, personel_id, eski_giris, eski_cikis, yeni_giris, yeni_cikis, gerekce) values (m.id, app.personel(), m.giris, m.cikis, p_giris, p_cikis, p_gerekce);
  perform app.bildir_yonetici('Mesai düzeltme talebi', (select ad from public.personel where id = app.personel()) || ' mesai saatinin düzeltilmesini istedi.', '/personel?sekme=mesai');
end $$;
create or replace function app.mesai_uygula(p_mesai uuid, p_personel uuid, p_giris timestamptz, p_cikis timestamptz) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := p_mesai; vr public.vardiyalar;
begin
  perform app.mesai_saat_denetle(p_giris, p_cikis);
  if p_cikis is not null and p_cikis - p_giris > interval '24 hours' then raise exception 'Bir mesai 24 saatten uzun olamaz.'; end if;
  select * into vr from public.vardiyalar x where x.personel_id = p_personel and x.baslangic < coalesce(p_cikis, p_giris + interval '1 hour') and x.bitis > p_giris order by x.baslangic limit 1;
  if v is null then
    insert into public.mesai_kayitlari (personel_id, vardiya_id, gun, giris, cikis, yontem, duzeltildi) values (p_personel, vr.id, coalesce(vr.tarih, (p_giris at time zone 'Europe/Istanbul')::date), p_giris, p_cikis, 'yonetici', true) returning id into v;
  else
    update public.mesai_kayitlari set giris = p_giris, cikis = p_cikis, vardiya_id = vr.id, gun = coalesce(vr.tarih, (p_giris at time zone 'Europe/Istanbul')::date), duzeltildi = true where id = v and site_id = app.site();
    if not found then raise exception 'Kayıt bulunamadı.'; end if;
  end if;
  return v;
end $$;
create or replace function public.mesai_duzelt(p_mesai uuid, p_personel uuid, p_giris timestamptz, p_cikis timestamptz, p_gerekce text) returns void language plpgsql security definer set search_path = '' as $$
declare m public.mesai_kayitlari; v uuid;
begin
  perform app.yonetici_sart();
  if coalesce(trim(p_gerekce),'') = '' then raise exception 'Gerekçe yazın.'; end if;
  if not exists (select 1 from public.personel where id = p_personel and site_id = app.site()) then raise exception 'Personel bulunamadı.'; end if;
  if p_mesai is not null then select * into m from public.mesai_kayitlari where id = p_mesai and site_id = app.site() and personel_id = p_personel; if m.id is null then raise exception 'Kayıt bulunamadı.'; end if; end if;
  v := app.mesai_uygula(p_mesai, p_personel, p_giris, p_cikis);
  insert into public.mesai_duzeltmeleri (mesai_id, personel_id, eski_giris, eski_cikis, yeni_giris, yeni_cikis, gerekce, durum) values (v, p_personel, m.giris, m.cikis, p_giris, p_cikis, p_gerekce, 'onayli');
end $$;
create or replace function public.mesai_duzeltme_karar(p_id uuid, p_onay boolean, p_not text default null) returns void language plpgsql security definer set search_path = '' as $$
declare d public.mesai_duzeltmeleri;
begin
  perform app.yonetici_sart();
  select * into d from public.mesai_duzeltmeleri where id = p_id and site_id = app.site() for update;
  if d.id is null or d.durum <> 'bekliyor' then raise exception 'Bu talep zaten sonuçlanmış.'; end if;
  if p_onay then d.mesai_id := app.mesai_uygula(d.mesai_id, d.personel_id, d.yeni_giris, d.yeni_cikis); end if;
  update public.mesai_duzeltmeleri set durum = case when p_onay then 'onayli' else 'reddedildi' end, karar_notu = p_not, mesai_id = d.mesai_id where id = p_id;
  perform app.bildir_personel(d.personel_id, 'Mesai düzeltme talebiniz ' || case when p_onay then 'onaylandı' else 'onaylanmadı' end, p_not, '/vardiyam');
end $$;

-- Planlanan ile gerçekleşen yan yana
create view public.mesai_karsilastirma with (security_invoker = true) as
select v.id vardiya_id, v.site_id, v.personel_id, v.tarih, v.tur_id, v.baslangic, v.bitis, v.ara_dk, m.id mesai_id, m.giris, m.cikis, m.duzeltildi,
  case when m.id is null then case when now() > v.bitis then 'gelmedi' when now() > v.baslangic + make_interval(mins => (a.k->>'gec_dk')::int) then 'gecikiyor' when now() >= v.baslangic then 'bekleniyor' else 'planli' end
       when m.cikis is null and now() > v.bitis + interval '2 hours' then 'cikis_unutuldu'
       when m.giris > v.baslangic + make_interval(mins => (a.k->>'tolerans_dk')::int) and m.cikis < v.bitis - make_interval(mins => (a.k->>'tolerans_dk')::int) then 'gec_ve_erken'
       when m.giris > v.baslangic + make_interval(mins => (a.k->>'tolerans_dk')::int) then 'gec_geldi'
       when m.cikis < v.bitis - make_interval(mins => (a.k->>'tolerans_dk')::int) then 'erken_cikti'
       when m.cikis is null then 'gorevde' else 'tamam' end sonuc
from public.vardiyalar v left join lateral (select * from public.mesai_kayitlari x where x.vardiya_id = v.id order by x.giris limit 1) m on true cross join (select app.ayar('mesai') k) a;

-- Aylık puantaj. Fazla mesai: pazar günü bu aya düşen haftaların gerçek çalışmasından hesaplanır.
create or replace function public.puantaj(p_ay date) returns table (personel_id uuid, ad text, gorev text, planlanan_dk numeric, gercek_dk numeric, gece_dk numeric, fazla_dk numeric, izin_gun int, devamsiz_gun int, gec_sayisi int, acik_kayit int)
language plpgsql stable security definer set search_path = '' as $$
declare b date := date_trunc('month', p_ay)::date; e date := (date_trunc('month', p_ay) + interval '1 month')::date; hafta numeric := (app.ayar('vardiya_kurallari')->>'haftalik_saat')::numeric * 60;
begin
  if app.rol() is null or app.rol() = 'sakin' then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return query
  with m as (select x.personel_id pid, x.gun, x.giris, x.cikis, greatest(0, extract(epoch from x.cikis - x.giris) / 60 - case when extract(epoch from x.cikis - x.giris) / 60 > coalesce(v.ara_dk,0) * 2 then coalesce(v.ara_dk,0) else 0 end) dk
             from public.mesai_kayitlari x left join public.vardiyalar v on v.id = x.vardiya_id where x.site_id = app.site() and x.gun >= b - 7 and x.gun < e)
  select p.id, p.ad, p.gorev,
    (select coalesce(sum(app.net_saat(v)),0) * 60 from public.vardiyalar v where v.personel_id = p.id and v.tarih >= b and v.tarih < e and app.plan_yayinda(v.tarih)),
    (select round(coalesce(sum(m.dk),0)) from m where m.pid = p.id and m.gun >= b),
    (select round(coalesce(sum(app.gece_dk(m.giris, m.cikis)),0)) from m where m.pid = p.id and m.gun >= b and m.cikis is not null),
    (select round(coalesce(sum(greatest(0, h.t - hafta)),0)) from (select sum(m.dk) t from m where m.pid = p.id and date_trunc('week', m.gun)::date + 6 >= b and date_trunc('week', m.gun)::date + 6 < e group by date_trunc('week', m.gun)) h),
    (select coalesce(sum(least(i.bitis, e - 1) - greatest(i.baslangic, b) + 1),0)::int from public.izinler i where i.personel_id = p.id and i.durum = 'onayli' and i.bitis >= b and i.baslangic < e),
    (select count(*)::int from public.mesai_karsilastirma k where k.personel_id = p.id and k.tarih >= b and k.tarih < e and k.sonuc = 'gelmedi' and app.plan_yayinda(k.tarih)),
    (select count(*)::int from public.mesai_karsilastirma k where k.personel_id = p.id and k.tarih >= b and k.tarih < e and k.sonuc in ('gec_geldi','gec_ve_erken') and app.plan_yayinda(k.tarih)),
    (select count(*)::int from public.mesai_kayitlari k where k.personel_id = p.id and k.gun >= b and k.gun < e and k.cikis is null)
  from public.personel p where p.site_id = app.site() and (app.yonetici() or p.id = app.personel()) and (p.aktif or p.isten_ayrilma >= b) order by p.gorev, p.sira, p.ad;
end $$;
