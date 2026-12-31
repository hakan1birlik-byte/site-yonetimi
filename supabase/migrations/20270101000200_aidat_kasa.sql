-- 2) AİDAT, TAHSİLAT, KASA, GİDER. Bütün tutarlar kuruştur (bigint).
create table public.hesaplar (like app.sablon including all, ad text not null, tur text not null check (tur in ('kasa','banka')), iban text, aktif boolean not null default true);

create table public.hesap_hareketleri (
  like app.sablon including all,
  hesap_id uuid not null references public.hesaplar(id),
  tarih date not null, tutar bigint not null check (tutar <> 0),
  tur text not null check (tur in ('acilis','tahsilat','gider','aktarim','diger_gelir')),
  kaynak_id uuid, aciklama text, ters_kayit_id uuid references public.hesap_hareketleri(id)
);
create index on public.hesap_hareketleri (hesap_id, tarih);
create unique index tek_ters_kayit on public.hesap_hareketleri (ters_kayit_id) where ters_kayit_id is not null;

create table public.gider_kategorileri (like app.sablon including all, ad text not null, dagitim text not null default 'arsa_payi' check (dagitim in ('esit','arsa_payi','m2')), unique (site_id, ad));
create table public.tedarikciler (like app.sablon including all, ad text not null, telefon text, konu text, notlar text);

create table public.giderler (
  like app.sablon including all,
  kategori_id uuid not null references public.gider_kategorileri(id),
  tedarikci_id uuid references public.tedarikciler(id),
  tutar bigint not null check (tutar > 0), tarih date not null, vade date, aciklama text, fatura_yol text,
  durum text not null default 'odenecek' check (durum in ('odenecek','odendi','iptal')),
  hesap_id uuid references public.hesaplar(id), odeme_tarihi date,
  tekrar_gunu int check (tekrar_gunu between 1 and 28), kaynak_id uuid references public.giderler(id), donem date,
  iptal_neden text, unique (kaynak_id, donem)
);

create table public.tahakkuklar (
  like app.sablon including all,
  daire_id uuid not null references public.daireler(id),
  donem date not null check (extract(day from donem) = 1),
  kalem text not null check (kalem in ('aidat','isinma','sicak_su','demirbas','ek_odeme','gecikme','acilis','diger')),
  aciklama text, tutar bigint not null check (tutar > 0), vade date not null,
  sorumlu_kisi_id uuid references public.kisiler(id),
  otomatik boolean not null default false, kaynak_id uuid,
  gecikme_orani numeric, -- borç yazıldığı andaki aylık oran
  gecikme_kaynak_id uuid references public.tahakkuklar(id), tahsilat_kaynak_id uuid,
  durum text not null default 'aktif' check (durum in ('aktif','iptal')),
  iptal_neden text, iptal_zamani timestamptz
);
create unique index tek_otomatik_tahakkuk on public.tahakkuklar (daire_id, donem, kalem) where otomatik and durum = 'aktif';
create index on public.tahakkuklar (site_id, donem);
create index on public.tahakkuklar (gecikme_kaynak_id);

create table public.tahsilatlar (
  like app.sablon including all,
  makbuz_no bigint not null, daire_id uuid not null references public.daireler(id), kisi_id uuid references public.kisiler(id),
  tarih date not null, tutar bigint not null check (tutar > 0),
  yontem text not null check (yontem in ('nakit','havale','kart')),
  hesap_id uuid not null references public.hesaplar(id), aciklama text, dekont_yol text,
  istek_no uuid, durum text not null default 'aktif' check (durum in ('aktif','iptal')), iptal_neden text, iptal_zamani timestamptz,
  unique (site_id, makbuz_no), unique (site_id, istek_no)
);
create index on public.tahsilatlar (daire_id);

create table public.tahsilat_dagitimlari (
  like app.sablon including all,
  tahsilat_id uuid not null references public.tahsilatlar(id), tahakkuk_id uuid not null references public.tahakkuklar(id),
  tutar bigint not null check (tutar > 0), tarih date not null, aktif boolean not null default true
);
create index on public.tahsilat_dagitimlari (tahakkuk_id);
create index on public.tahsilat_dagitimlari (tahsilat_id);

-- Son savunma: dağıtım toplamı ne tahsilatı ne borcu aşabilir
create or replace function app.dagitim_denetle() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select sum(tutar) from public.tahsilat_dagitimlari where tahsilat_id = new.tahsilat_id and aktif) > (select tutar from public.tahsilatlar where id = new.tahsilat_id) then
    raise exception 'Dağıtım toplamı tahsilat tutarını aşamaz.'; end if;
  if (select sum(tutar) from public.tahsilat_dagitimlari where tahakkuk_id = new.tahakkuk_id and aktif) > (select tutar from public.tahakkuklar where id = new.tahakkuk_id) then
    raise exception 'Dağıtım, borç tutarını aşamaz.'; end if;
  if (select daire_id from public.tahsilatlar where id = new.tahsilat_id) <> (select daire_id from public.tahakkuklar where id = new.tahakkuk_id) then
    raise exception 'Ödeme yalnızca aynı dairenin borcuna dağıtılabilir.'; end if;
  return new;
end $$;
create trigger dagitim_denetimi after insert or update on public.tahsilat_dagitimlari for each row execute function app.dagitim_denetle();

create table public.odeme_bildirimleri (
  like app.sablon including all,
  daire_id uuid not null references public.daireler(id), tutar bigint not null check (tutar > 0), tarih date not null default app.bugun(),
  aciklama text, dekont_yol text, durum text not null default 'bekliyor' check (durum in ('bekliyor','onaylandi','reddedildi')),
  red_neden text, tahsilat_id uuid references public.tahsilatlar(id)
);
create table public.hatirlatmalar (like app.sablon including all, daire_id uuid not null references public.daireler(id), tahakkuk_id uuid references public.tahakkuklar(id), tur text not null, kanal text not null default 'whatsapp');

create table public.banka_satirlari (
  like app.sablon including all,
  hesap_id uuid not null references public.hesaplar(id), tarih date not null, aciklama text, tutar bigint not null, parmak_izi text not null,
  durum text not null default 'bekliyor' check (durum in ('bekliyor','eslesti','yoksayildi')),
  oneri_daire_id uuid references public.daireler(id), oneri_puan int, oneri_neden text, tahsilat_id uuid references public.tahsilatlar(id),
  unique (hesap_id, parmak_izi)
);

-- ---- Gecikme tazminatı ----
-- Yalnızca anaparaya işler. Ödeme geçmişinden parça parça hesaplanır: tazminat = kalan × oran × gün / 30
create or replace function app.gecikme_toplam(t public.tahakkuklar, p_tarih date) returns bigint
language plpgsql stable set search_path = '' as $$
declare kalan bigint := t.tutar; onceki date := t.vade; toplam numeric := 0; r record;
begin
  if t.durum <> 'aktif' or t.kalem = 'gecikme' or t.gecikme_orani is null or p_tarih <= t.vade then return 0; end if;
  for r in select d.tarih, sum(d.tutar) tutar from public.tahsilat_dagitimlari d where d.tahakkuk_id = t.id and d.aktif and d.tarih <= p_tarih group by d.tarih order by d.tarih loop
    if r.tarih > onceki then toplam := toplam + kalan::numeric * (r.tarih - onceki); onceki := r.tarih; end if;
    kalan := kalan - r.tutar;
  end loop;
  toplam := toplam + kalan::numeric * (p_tarih - onceki);
  return round(toplam * t.gecikme_orani / 100 / 30);
end $$;

-- Şu an gösterilecek, henüz kesinleşmemiş tazminat
create or replace function app.gecikme_canli(t public.tahakkuklar, p_tarih date) returns bigint
language sql stable set search_path = '' as $$
  select case when t.kalem = 'gecikme' or t.durum <> 'aktif' or p_tarih <= t.vade or not coalesce((app.ayar('gecikme')->>'aktif')::boolean, false) then 0
    else greatest(0, app.gecikme_toplam(t, p_tarih) - coalesce((select sum(g.tutar) from public.tahakkuklar g where g.gecikme_kaynak_id = t.id and g.durum = 'aktif'), 0))::bigint end $$;

create view public.tahakkuk_durum with (security_invoker = true) as
select t.id, t.site_id, t.daire_id, b.ad blok, d.kat, d.kapi_no, t.donem, t.kalem, t.aciklama, t.tutar, t.vade, t.sorumlu_kisi_id, t.durum, t.iptal_neden, t.kaynak_id, t.created_at,
  case when t.durum = 'aktif' then coalesce(o.odenen, 0) else 0 end::bigint odenen,
  case when t.durum = 'aktif' then t.tutar - coalesce(o.odenen, 0) else 0 end::bigint kalan,
  app.gecikme_canli(t, app.bugun()) gecikme,
  case when t.durum = 'iptal' then 'iptal' when t.tutar <= coalesce(o.odenen,0) then 'odendi' when t.vade < app.bugun() then 'gecikti'
       when coalesce(o.odenen,0) > 0 then 'kismi' else 'bekliyor' end odeme_durumu
from public.tahakkuklar t join public.daireler d on d.id = t.daire_id join public.bloklar b on b.id = d.blok_id
left join lateral (select sum(x.tutar) odenen from public.tahsilat_dagitimlari x where x.tahakkuk_id = t.id and x.aktif) o on true;

create view public.daire_bakiye with (security_invoker = true) as
-- materialized: toplamlar daire başına değil, bir kez hesaplanır
with t as materialized (select x.daire_id, sum(x.kalan) kalan, sum(x.gecikme) gecikme, bool_or(x.odenen > 0 and x.kalan > 0) kismi,
    count(*) filter (where x.odeme_durumu = 'gecikti' or x.gecikme > 0) gecikmis, min(x.vade) filter (where x.kalan > 0) en_eski_vade
  from public.tahakkuk_durum x where x.durum = 'aktif' group by x.daire_id),
a as materialized (select s.daire_id, sum(s.tutar - coalesce((select sum(x.tutar) from public.tahsilat_dagitimlari x where x.tahsilat_id = s.id and x.aktif),0)) alacak
  from public.tahsilatlar s where s.durum = 'aktif' group by s.daire_id)
select d.id daire_id, d.site_id, b.ad blok, b.sira blok_sira, d.kat, d.kapi_no, d.durum doluluk,
  coalesce(t.kalan,0)::bigint anapara, coalesce(t.gecikme,0)::bigint gecikme, coalesce(a.alacak,0)::bigint alacak,
  (coalesce(t.kalan,0) + coalesce(t.gecikme,0) - coalesce(a.alacak,0))::bigint bakiye, t.en_eski_vade,
  case when coalesce(t.gecikmis,0) > 0 then 'gecikti' when coalesce(t.kalan,0) + coalesce(t.gecikme,0) = 0 then case when d.durum = 'bos' then 'bos' else 'odendi' end
       when t.kismi then 'kismi' else 'bekliyor' end odeme_durumu
from public.daireler d join public.bloklar b on b.id = d.blok_id
left join t on t.daire_id = d.id
left join a on a.daire_id = d.id
where not app.calisan(); -- personel hiçbir dairenin borcunu göremez

-- Daire hesap özeti: borç, ödeme ve iptallerin ters kayıtları alt alta
create view public.daire_hareketleri with (security_invoker = true) as
select t.id, t.site_id, t.daire_id, t.created_at zaman, coalesce(least(t.vade, t.created_at::date), t.vade) tarih, 'borc' tur, t.kalem, t.aciklama, t.donem, t.tutar, null::bigint makbuz_no from public.tahakkuklar t
union all select t.id, t.site_id, t.daire_id, t.iptal_zamani, t.iptal_zamani::date, 'borc_iptal', t.kalem, t.iptal_neden, t.donem, -t.tutar, null from public.tahakkuklar t where t.durum = 'iptal'
union all select s.id, s.site_id, s.daire_id, s.created_at, s.tarih, 'odeme', s.yontem, s.aciklama, null, -s.tutar, s.makbuz_no from public.tahsilatlar s
union all select s.id, s.site_id, s.daire_id, s.iptal_zamani, s.iptal_zamani::date, 'odeme_iptal', s.yontem, s.iptal_neden, null, s.tutar, s.makbuz_no from public.tahsilatlar s where s.durum = 'iptal';

create view public.hesap_bakiye with (security_invoker = true) as
select h.id, h.site_id, h.ad, h.tur, h.iban, h.aktif, coalesce((select sum(x.tutar) from public.hesap_hareketleri x where x.hesap_id = h.id),0)::bigint bakiye from public.hesaplar h;

-- ---- Yardımcılar ----
create or replace function app.daire_kilitle(p_daire uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.daireler where id = p_daire and site_id = app.site() for update;
  if not found then raise exception 'Daire bulunamadı.'; end if;
end $$;

-- Dağıtılmamış ödemeleri (alacağı) en eski vadeden başlayarak borçlara sayar
create or replace function app.alacak_mahsup(p_daire uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s record; b record; bos bigint; pay bigint;
begin
  for s in select x.*, x.tutar - coalesce((select sum(d.tutar) from public.tahsilat_dagitimlari d where d.tahsilat_id = x.id and d.aktif),0) serbest
           from public.tahsilatlar x where x.daire_id = p_daire and x.durum = 'aktif' order by x.tarih, x.makbuz_no loop
    bos := s.serbest;
    continue when bos <= 0;
    for b in select t.id, t.tutar - coalesce((select sum(d.tutar) from public.tahsilat_dagitimlari d where d.tahakkuk_id = t.id and d.aktif),0) kalan
             from public.tahakkuklar t where t.daire_id = p_daire and t.durum = 'aktif' order by t.vade, (t.kalem = 'gecikme'), t.created_at, t.id loop
      continue when b.kalan <= 0;
      pay := least(bos, b.kalan);
      insert into public.tahsilat_dagitimlari (tahsilat_id, tahakkuk_id, tutar, tarih, site_id) values (s.id, b.id, pay, s.tarih, s.site_id);
      bos := bos - pay;
      exit when bos = 0;
    end loop;
  end loop;
end $$;

create or replace function app.borc_yaz(p_daire uuid, p_donem date, p_kalem text, p_tutar bigint, p_vade date, p_aciklama text, p_otomatik boolean, p_kaynak uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; g jsonb := app.ayar('gecikme');
begin
  if p_tutar = 0 then return null; end if;
  insert into public.tahakkuklar (daire_id, donem, kalem, tutar, vade, aciklama, otomatik, kaynak_id, sorumlu_kisi_id, gecikme_orani)
  values (p_daire, date_trunc('month', p_donem)::date, p_kalem, p_tutar, p_vade, p_aciklama, p_otomatik, p_kaynak, app.sorumlu(p_daire, p_kalem),
          case when (g->>'aktif')::boolean then (g->>'aylik_oran')::numeric end) returning id into v;
  perform app.alacak_mahsup(p_daire);
  return v;
end $$;

create or replace function app.hesap_denetle(p_hesap uuid) returns void language plpgsql set search_path = '' as $$
begin if not exists (select 1 from public.hesaplar where id = p_hesap and site_id = app.site() and aktif) then raise exception 'Geçerli bir kasa veya banka hesabı seçin.'; end if; end $$;

-- ---- Toplu tahakkuk ----
-- p_elle: yöntem "elle" ise {daire_id: kuruş}, "tip" ise {"2+1": kuruş}
create or replace function app.tahakkuk_hesapla(p_yontem text, p_tutar bigint, p_tutar_tipi text, p_elle jsonb) returns table (daire_id uuid, tutar bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid[]; v_ag numeric[]; v_eksik int;
begin
  select array_agg(d.id order by b.sira, b.ad, d.kat, length(d.kapi_no), d.kapi_no),
         array_agg(case p_yontem when 'arsa_payi' then d.arsa_payi when 'm2' then d.m2 else 1 end order by b.sira, b.ad, d.kat, length(d.kapi_no), d.kapi_no)
    into v_id, v_ag from public.daireler d join public.bloklar b on b.id = d.blok_id where d.site_id = app.site();
  if v_id is null then raise exception 'Henüz daire yok. Önce daireleri ekleyin.'; end if;
  if p_yontem = 'elle' then
    return query select u, coalesce((p_elle->>u::text)::bigint, 0) from unnest(v_id) u;
  elsif p_yontem = 'tip' then
    select count(*) into v_eksik from public.daireler d where d.site_id = app.site() and (d.tip is null or p_elle->>d.tip is null);
    if v_eksik > 0 then raise exception '% dairenin tipi için tutar girilmemiş.', v_eksik; end if;
    return query select u, (p_elle->>(select d.tip from public.daireler d where d.id = u))::bigint from unnest(v_id) u;
  else
    if coalesce(p_tutar,0) <= 0 then raise exception 'Tutar girin.'; end if;
    if p_yontem = 'esit' and p_tutar_tipi = 'daire_basi' then return query select u, p_tutar from unnest(v_id) u; return; end if;
    if p_yontem not in ('esit','arsa_payi','m2') then raise exception 'Bilinmeyen dağıtım yöntemi.'; end if;
    if array_position(v_ag, null) is not null then
      raise exception '% dairenin % bilgisi eksik. Daireler ekranından tamamlayın.', (select count(*) from unnest(v_ag) x where x is null), case p_yontem when 'm2' then 'm²' else 'arsa payı' end; end if;
    return query select u.i, u.t from unnest(v_id, app.dagit(p_tutar, v_ag)) u(i, t);
  end if;
end $$;

create or replace function public.tahakkuk_onizle(p_yontem text, p_tutar bigint, p_tutar_tipi text default 'toplam', p_elle jsonb default '{}') returns table (daire_id uuid, tutar bigint)
language plpgsql stable security definer set search_path = '' as $$
begin perform app.yonetici_sart(); return query select * from app.tahakkuk_hesapla(p_yontem, p_tutar, p_tutar_tipi, p_elle); end $$;

create or replace function public.toplu_tahakkuk(p_kalem text, p_donem date, p_vade date, p_aciklama text, p_yontem text, p_tutar bigint, p_tutar_tipi text default 'toplam', p_elle jsonb default '{}')
returns int language plpgsql security definer set search_path = '' as $$
declare n int; r record; v_donem date := date_trunc('month', p_donem)::date;
begin
  perform app.yonetici_sart();
  if p_kalem in ('gecikme','isinma','sicak_su') then raise exception 'Bu kalem kendi ekranından oluşturulur.'; end if;
  if p_vade is null then raise exception 'Son ödeme tarihi girin.'; end if;
  perform 1 from public.siteler where id = app.site() for update;
  select count(*) into n from public.tahakkuklar where site_id = app.site() and donem = v_donem and kalem = p_kalem and otomatik and durum = 'aktif';
  if n > 0 then raise exception 'Bu dönem için "%" zaten borçlandırılmış (% daire). Aynı ay ikinci kez borçlandırılamaz.', p_kalem, n using errcode = '23505'; end if;
  n := 0;
  for r in select * from app.tahakkuk_hesapla(p_yontem, p_tutar, p_tutar_tipi, p_elle) loop
    if app.borc_yaz(r.daire_id, v_donem, p_kalem, r.tutar, p_vade, p_aciklama, true) is not null then n := n + 1; end if;
  end loop;
  return n;
end $$;

create or replace function public.tahakkuk_ekle(p_daire uuid, p_kalem text, p_donem date, p_tutar bigint, p_vade date, p_aciklama text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform app.yonetici_sart(); perform app.daire_kilitle(p_daire);
  if p_kalem = 'gecikme' then raise exception 'Gecikme tazminatını sistem hesaplar.'; end if;
  return app.borc_yaz(p_daire, p_donem, p_kalem, p_tutar, p_vade, p_aciklama, false);
end $$;

-- Eski borçların aktarımı: [{daire_id, tutar}]
create or replace function public.acilis_borcu_yukle(p_satirlar jsonb, p_tarih date) returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  perform app.yonetici_sart();
  for r in select * from jsonb_to_recordset(p_satirlar) x(daire_id uuid, tutar bigint) where x.tutar > 0 loop
    perform app.daire_kilitle(r.daire_id);
    if exists (select 1 from public.tahakkuklar where daire_id = r.daire_id and kalem = 'acilis' and durum = 'aktif') then raise exception 'Açılış borcu daha önce aktarılmış. Önce eskisini iptal edin.'; end if;
    perform app.borc_yaz(r.daire_id, p_tarih, 'acilis', r.tutar, p_tarih, 'Önceki dönemden devreden borç', false); n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.tahakkuk_iptal(p_id uuid, p_neden text) returns void language plpgsql security definer set search_path = '' as $$
declare t public.tahakkuklar;
begin
  perform app.yonetici_sart();
  if coalesce(trim(p_neden),'') = '' then raise exception 'İptal gerekçesi yazın.'; end if;
  select * into t from public.tahakkuklar where id = p_id and site_id = app.site() for update;
  if t.id is null or t.durum = 'iptal' then raise exception 'Kayıt bulunamadı veya zaten iptal.'; end if;
  perform app.daire_kilitle(t.daire_id);
  update public.tahsilat_dagitimlari set aktif = false where aktif and tahakkuk_id in (select id from public.tahakkuklar where id = p_id or gecikme_kaynak_id = p_id);
  update public.tahakkuklar set durum = 'iptal', iptal_neden = p_neden, iptal_zamani = now() where durum = 'aktif' and (id = p_id or gecikme_kaynak_id = p_id);
  perform app.alacak_mahsup(t.daire_id);
end $$;

-- ---- Tahsilat ----
create or replace function app.tahsilat_yaz(p_daire uuid, p_tutar bigint, p_tarih date, p_yontem text, p_hesap uuid, p_aciklama text, p_dekont text, p_dagitim jsonb, p_istek uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; t public.tahakkuklar; g bigint; r record;
begin
  if p_istek is not null then select id into v from public.tahsilatlar where site_id = app.site() and istek_no = p_istek; if v is not null then return v; end if; end if;
  if coalesce(p_tutar,0) <= 0 then raise exception 'Tutar sıfırdan büyük olmalı.'; end if;
  if p_tarih > app.bugun() then raise exception 'İleri tarihli tahsilat girilemez.'; end if;
  perform app.hesap_denetle(p_hesap);
  perform 1 from public.siteler where id = app.site() for update; -- makbuz sırası
  perform app.daire_kilitle(p_daire);
  insert into public.tahsilatlar (makbuz_no, daire_id, kisi_id, tarih, tutar, yontem, hesap_id, aciklama, dekont_yol, istek_no)
  values ((select coalesce(max(makbuz_no),0) + 1 from public.tahsilatlar where site_id = app.site()), p_daire, app.sorumlu(p_daire,'aidat'), p_tarih, p_tutar, p_yontem, p_hesap, p_aciklama, p_dekont, p_istek)
  returning id into v;
  -- Tahsilat anında tazminat kesinleşir. Tazminata tazminat işlemez (oran boş).
  for t in select * from public.tahakkuklar where daire_id = p_daire and durum = 'aktif' and kalem <> 'gecikme' and vade < p_tarih loop
    g := app.gecikme_canli(t, p_tarih);
    if g > 0 then
      insert into public.tahakkuklar (daire_id, donem, kalem, tutar, vade, aciklama, sorumlu_kisi_id, gecikme_kaynak_id, tahsilat_kaynak_id)
      values (p_daire, date_trunc('month', p_tarih)::date, 'gecikme', g, p_tarih, to_char(t.donem,'MM.YYYY') || ' dönemi gecikme tazminatı', t.sorumlu_kisi_id, t.id, v);
    end if;
  end loop;
  if p_dagitim is not null then
    for r in select key::uuid id, value::bigint tutar from jsonb_each_text(p_dagitim) where value::bigint > 0 loop
      insert into public.tahsilat_dagitimlari (tahsilat_id, tahakkuk_id, tutar, tarih) values (v, r.id, r.tutar, p_tarih);
    end loop;
  end if;
  perform app.alacak_mahsup(p_daire);
  insert into public.hesap_hareketleri (hesap_id, tarih, tutar, tur, kaynak_id, aciklama)
  select p_hesap, p_tarih, p_tutar, 'tahsilat', v, 'Makbuz ' || s.makbuz_no || ' · ' || b.ad || ' / ' || d.kapi_no
  from public.tahsilatlar s join public.daireler d on d.id = s.daire_id join public.bloklar b on b.id = d.blok_id where s.id = v;
  return v;
end $$;

create or replace function public.tahsilat_ekle(p_daire uuid, p_tutar bigint, p_tarih date, p_yontem text, p_hesap uuid, p_aciklama text default null, p_dekont text default null, p_dagitim jsonb default null, p_istek uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
begin perform app.yonetici_sart(); return app.tahsilat_yaz(p_daire, p_tutar, p_tarih, p_yontem, p_hesap, p_aciklama, p_dekont, p_dagitim, p_istek); end $$;

create or replace function app.hareket_ters(p_kaynak uuid, p_neden text) returns void language sql security definer set search_path = '' as $$
  insert into public.hesap_hareketleri (hesap_id, tarih, tutar, tur, kaynak_id, aciklama, ters_kayit_id)
  select h.hesap_id, app.bugun(), -h.tutar, h.tur, h.kaynak_id, 'İptal: ' || p_neden, h.id from public.hesap_hareketleri h
  where h.kaynak_id = p_kaynak and h.site_id = app.site() and h.ters_kayit_id is null and not exists (select 1 from public.hesap_hareketleri x where x.ters_kayit_id = h.id) $$;

create or replace function public.tahsilat_iptal(p_id uuid, p_neden text) returns void language plpgsql security definer set search_path = '' as $$
declare s public.tahsilatlar;
begin
  perform app.yonetici_sart();
  if coalesce(trim(p_neden),'') = '' then raise exception 'İptal gerekçesi yazın.'; end if;
  select * into s from public.tahsilatlar where id = p_id and site_id = app.site() for update;
  if s.id is null or s.durum = 'iptal' then raise exception 'Kayıt bulunamadı veya zaten iptal.'; end if;
  perform app.daire_kilitle(s.daire_id);
  update public.tahsilat_dagitimlari set aktif = false where aktif and (tahsilat_id = p_id or tahakkuk_id in (select id from public.tahakkuklar where tahsilat_kaynak_id = p_id));
  update public.tahakkuklar set durum = 'iptal', iptal_neden = 'Tahsilat iptali: ' || p_neden, iptal_zamani = now() where tahsilat_kaynak_id = p_id and durum = 'aktif';
  update public.tahsilatlar set durum = 'iptal', iptal_neden = p_neden, iptal_zamani = now() where id = p_id;
  update public.odeme_bildirimleri set durum = 'bekliyor', tahsilat_id = null where tahsilat_id = p_id;
  update public.banka_satirlari set durum = 'bekliyor', tahsilat_id = null where tahsilat_id = p_id;
  perform app.hareket_ters(p_id, p_neden);
  perform app.alacak_mahsup(s.daire_id);
end $$;

create or replace function public.odeme_bildir(p_daire uuid, p_tutar bigint, p_tarih date, p_aciklama text, p_dekont text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if app.rol() is distinct from 'sakin' or p_daire not in (select app.dairelerim()) then raise exception 'Yalnızca kendi daireniz için bildirim yapabilirsiniz.' using errcode = '42501'; end if;
  if p_tarih > app.bugun() then raise exception 'Ödeme tarihi ileri bir gün olamaz.'; end if;
  insert into public.odeme_bildirimleri (daire_id, tutar, tarih, aciklama, dekont_yol) values (p_daire, p_tutar, p_tarih, p_aciklama, p_dekont) returning id into v;
  perform app.bildir_yonetici('Ödeme bildirimi geldi', 'Onayınızı bekleyen yeni bir ödeme bildirimi var.', '/aidat?sekme=bildirim');
  return v;
end $$;
create or replace function public.odeme_bildirimi_karar(p_id uuid, p_onay boolean, p_hesap uuid default null, p_neden text default null) returns void language plpgsql security definer set search_path = '' as $$
declare o public.odeme_bildirimleri; v uuid;
begin
  perform app.yonetici_sart();
  select * into o from public.odeme_bildirimleri where id = p_id and site_id = app.site() for update;
  if o.id is null or o.durum <> 'bekliyor' then raise exception 'Bu bildirim zaten sonuçlanmış.'; end if;
  if p_onay then
    v := app.tahsilat_yaz(o.daire_id, o.tutar, o.tarih, 'havale', p_hesap, o.aciklama, o.dekont_yol, null, null);
    update public.odeme_bildirimleri set durum = 'onaylandi', tahsilat_id = v where id = p_id;
    perform app.bildir_daire(o.daire_id, 'Ödemeniz onaylandı', 'Makbuzunuz hazır.', '/borcum');
  else
    if coalesce(trim(p_neden),'') = '' then raise exception 'Ret nedenini yazın.'; end if;
    update public.odeme_bildirimleri set durum = 'reddedildi', red_neden = p_neden where id = p_id;
    perform app.bildir_daire(o.daire_id, 'Ödeme bildiriminiz onaylanmadı', p_neden, '/borcum');
  end if;
end $$;

-- ---- Kasa, gider ----
create or replace function public.hesap_ekle(p_ad text, p_tur text, p_iban text, p_acilis bigint default 0) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform app.yonetici_sart();
  insert into public.hesaplar (ad, tur, iban) values (p_ad, p_tur, p_iban) returning id into v;
  if coalesce(p_acilis,0) <> 0 then insert into public.hesap_hareketleri (hesap_id, tarih, tutar, tur, aciklama) values (v, app.bugun(), p_acilis, 'acilis', 'Açılış bakiyesi'); end if;
  return v;
end $$;

-- Açılış bakiyesini yazar veya düzeltir. Eski kayıt silinmez, aradaki fark ayrı satır olur.
create or replace function public.hesap_acilis(p_hesap uuid, p_tutar bigint, p_tarih date) returns void language plpgsql security definer set search_path = '' as $$
declare eski bigint;
begin
  perform app.yonetici_sart(); perform app.hesap_denetle(p_hesap);
  if p_tutar is null or p_tarih is null or p_tarih > app.bugun() then raise exception 'Tutarı ve bugünden ileri olmayan bir tarih girin.'; end if;
  select coalesce(sum(tutar),0) into eski from public.hesap_hareketleri where hesap_id = p_hesap and tur = 'acilis';
  if p_tutar <> eski then insert into public.hesap_hareketleri (hesap_id, tarih, tutar, tur, aciklama) values (p_hesap, p_tarih, p_tutar - eski, 'acilis', case when eski = 0 then 'Açılış bakiyesi' else 'Açılış bakiyesi düzeltmesi' end); end if;
end $$;

create or replace function public.gider_ode(p_id uuid, p_hesap uuid, p_tarih date) returns void language plpgsql security definer set search_path = '' as $$
declare g public.giderler;
begin
  perform app.yonetici_sart(); perform app.hesap_denetle(p_hesap);
  select * into g from public.giderler where id = p_id and site_id = app.site() for update;
  if g.id is null or g.durum <> 'odenecek' then raise exception 'Bu gider ödenecek durumda değil.'; end if;
  if p_tarih > app.bugun() then raise exception 'İleri tarihli ödeme girilemez.'; end if;
  update public.giderler set durum = 'odendi', hesap_id = p_hesap, odeme_tarihi = p_tarih where id = p_id;
  insert into public.hesap_hareketleri (hesap_id, tarih, tutar, tur, kaynak_id, aciklama)
  values (p_hesap, p_tarih, -g.tutar, 'gider', p_id, coalesce(g.aciklama, (select ad from public.gider_kategorileri where id = g.kategori_id)));
end $$;
create or replace function public.gider_ekle(p_kategori uuid, p_tutar bigint, p_tarih date, p_aciklama text, p_tedarikci uuid default null, p_vade date default null, p_fatura text default null, p_hesap uuid default null, p_tekrar_gunu int default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform app.yonetici_sart();
  if not exists (select 1 from public.gider_kategorileri where id = p_kategori and site_id = app.site()) then raise exception 'Gider kategorisi seçin.'; end if;
  insert into public.giderler (kategori_id, tedarikci_id, tutar, tarih, vade, aciklama, fatura_yol, tekrar_gunu) values (p_kategori, p_tedarikci, p_tutar, p_tarih, p_vade, p_aciklama, p_fatura, p_tekrar_gunu) returning id into v;
  if p_hesap is not null then perform public.gider_ode(v, p_hesap, p_tarih); end if;
  return v;
end $$;
create or replace function public.gider_iptal(p_id uuid, p_neden text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.yonetici_sart();
  if coalesce(trim(p_neden),'') = '' then raise exception 'İptal gerekçesi yazın.'; end if;
  update public.giderler set durum = 'iptal', iptal_neden = p_neden, tekrar_gunu = null where id = p_id and site_id = app.site() and durum <> 'iptal';
  if not found then raise exception 'Kayıt bulunamadı veya zaten iptal.'; end if;
  perform app.hareket_ters(p_id, p_neden);
end $$;
create or replace function public.tekrari_durdur(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.yonetici_sart(); update public.giderler set tekrar_gunu = null where id = p_id and site_id = app.site(); end $$;
create or replace function public.aktarim_ekle(p_kaynak uuid, p_hedef uuid, p_tutar bigint, p_tarih date, p_aciklama text) returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := gen_random_uuid();
begin
  perform app.yonetici_sart(); perform app.hesap_denetle(p_kaynak); perform app.hesap_denetle(p_hedef);
  if p_kaynak = p_hedef then raise exception 'İki farklı hesap seçin.'; end if;
  if p_tutar <= 0 then raise exception 'Tutar sıfırdan büyük olmalı.'; end if;
  insert into public.hesap_hareketleri (hesap_id, tarih, tutar, tur, kaynak_id, aciklama) values (p_kaynak, p_tarih, -p_tutar, 'aktarim', v, p_aciklama), (p_hedef, p_tarih, p_tutar, 'aktarim', v, p_aciklama);
end $$;
create or replace function public.diger_gelir_ekle(p_hesap uuid, p_tutar bigint, p_tarih date, p_aciklama text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.yonetici_sart(); perform app.hesap_denetle(p_hesap);
  if p_tutar <= 0 then raise exception 'Tutar sıfırdan büyük olmalı.'; end if;
  insert into public.hesap_hareketleri (hesap_id, tarih, tutar, tur, kaynak_id, aciklama) values (p_hesap, p_tarih, p_tutar, 'diger_gelir', gen_random_uuid(), p_aciklama);
end $$;
create or replace function public.hareket_iptal(p_id uuid, p_neden text) returns void language plpgsql security definer set search_path = '' as $$
declare h public.hesap_hareketleri;
begin
  perform app.yonetici_sart();
  if coalesce(trim(p_neden),'') = '' then raise exception 'İptal gerekçesi yazın.'; end if;
  select * into h from public.hesap_hareketleri where id = p_id and site_id = app.site();
  if h.tur is null or h.tur not in ('aktarim','diger_gelir') or h.ters_kayit_id is not null then raise exception 'Bu hareket kendi ekranından iptal edilir.'; end if;
  if exists (select 1 from public.hesap_hareketleri where ters_kayit_id = p_id) then raise exception 'Bu hareket zaten iptal edilmiş.'; end if;
  perform app.hareket_ters(h.kaynak_id, p_neden);
end $$;

-- ---- Banka dosyası ----
create or replace function app.sade(p text) returns text language sql immutable set search_path = '' as
$$ select lower(translate(coalesce(p,''), 'İIıŞşĞğÜüÖöÇçÂâ', 'iiissgguuooccaa')) $$;

create or replace function public.banka_yukle(p_hesap uuid, p_satirlar jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v uuid; yeni int := 0; tekrar int := 0; o record; m text; bakiyeler jsonb;
begin
  perform app.yonetici_sart(); perform app.hesap_denetle(p_hesap);
  select jsonb_agg(jsonb_build_object('daire_id', b.daire_id, 'kapi_no', b.kapi_no, 'bakiye', b.bakiye)) into bakiyeler from public.daire_bakiye b where b.site_id = app.site();
  for r in select x.tarih, x.aciklama, x.tutar, row_number() over (partition by x.tarih, x.aciklama, x.tutar) sira from jsonb_to_recordset(p_satirlar) x(tarih date, aciklama text, tutar bigint) loop
    v := null;
    insert into public.banka_satirlari (hesap_id, tarih, aciklama, tutar, parmak_izi)
    values (p_hesap, r.tarih, r.aciklama, r.tutar, md5(r.tarih::text || '|' || coalesce(r.aciklama,'') || '|' || r.tutar || '|' || r.sira)) on conflict do nothing returning id into v;
    if v is null then tekrar := tekrar + 1; continue; end if;
    yeni := yeni + 1;
    continue when r.tutar <= 0;
    m := app.sade(r.aciklama);
    -- Puan: ad 50, daire no 40, tutar borca eşit 20
    select q.* into o from (
      select k.daire_id, (case when k.ad_var then 50 else 0 end + case when k.no_var then 40 else 0 end + case when k.tutar_var then 20 else 0 end) puan,
        concat_ws(', ', case when k.ad_var then 'ad' end, case when k.no_var then 'daire no' end, case when k.tutar_var then 'borç tutarı' end) neden
      from (select b.daire_id,
          exists (select 1 from public.daire_kisileri dk join public.kisiler ki on ki.id = dk.kisi_id where dk.daire_id = b.daire_id and dk.bitis is null and length(ki.ad) > 4 and position(app.sade(ki.ad) in m) > 0) ad_var,
          (m ~ ('(daire|no|d)[ .:]*' || regexp_replace(b.kapi_no, '[^0-9a-zA-Z]', '', 'g') || '([^0-9]|$)')) no_var,
          b.bakiye = r.tutar tutar_var
        from jsonb_to_recordset(bakiyeler) b(daire_id uuid, kapi_no text, bakiye bigint)) k) q where q.puan >= 40 order by q.puan desc limit 1;
    if o.daire_id is not null then update public.banka_satirlari set oneri_daire_id = o.daire_id, oneri_puan = o.puan, oneri_neden = o.neden where id = v; end if;
  end loop;
  return jsonb_build_object('yeni', yeni, 'tekrar', tekrar);
end $$;
create or replace function public.banka_onayla(p_id uuid, p_daire uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.banka_satirlari; v uuid;
begin
  perform app.yonetici_sart();
  select * into s from public.banka_satirlari where id = p_id and site_id = app.site() for update;
  if s.id is null or s.durum <> 'bekliyor' or s.tutar <= 0 then raise exception 'Bu satır onaylanamaz.'; end if;
  v := app.tahsilat_yaz(p_daire, s.tutar, s.tarih, 'havale', s.hesap_id, s.aciklama, null, null, null);
  update public.banka_satirlari set durum = 'eslesti', tahsilat_id = v where id = p_id;
  return v;
end $$;
create or replace function public.banka_yoksay(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.yonetici_sart(); update public.banka_satirlari set durum = case durum when 'bekliyor' then 'yoksayildi' else 'bekliyor' end where id = p_id and site_id = app.site() and durum <> 'eslesti'; end $$;
