-- 4) MERKEZİ ISITMA: kazan dairesi, bakım, sayaç okuma, gider dağıtımı
create table public.kazan_kayitlari (
  like app.sablon including all,
  zaman timestamptz not null default now(), durum text not null check (durum in ('calisiyor','kapali','ariza')),
  gidis numeric(5,1), donus numeric(5,1), basinc numeric(5,2), dis_sicaklik numeric(4,1), sayac numeric(14,3), sayac_degisti boolean not null default false,
  ariza_kodu text, notlar text, foto_yol text, uyarilar text[] not null default '{}'
);
create index on public.kazan_kayitlari (site_id, zaman desc);
create or replace function app.kazan_denetle() returns trigger language plpgsql security definer set search_path = '' as $$
declare s jsonb := app.ayar('kazan_sinirlari'); u text[] := '{}'; r record; onceki numeric;
begin
  new.zaman := now();
  for r in select * from (values ('gidis','Gidiş suyu',new.gidis),('donus','Dönüş suyu',new.donus),('basinc','Basınç',new.basinc::numeric)) q(k, ad, d) loop
    if r.d > (s->r.k->>'ust')::numeric then u := u || format('%s üst sınırı aştı: %s', r.ad, replace(trim_scale(r.d)::text, '.', ',')); end if;
    if r.d < (s->r.k->>'alt')::numeric then u := u || format('%s alt sınırın altında: %s', r.ad, replace(trim_scale(r.d)::text, '.', ',')); end if;
  end loop;
  select sayac into onceki from public.kazan_kayitlari where site_id = new.site_id and sayac is not null order by zaman desc limit 1;
  if new.sayac < onceki and not new.sayac_degisti then u := u || format('Sayaç önceki değerden düşük (%s). Sayaç değiştiyse işaretleyin.', replace(trim_scale(onceki)::text, '.', ',')); end if;
  if new.durum = 'ariza' then u := u || ('Kazan arızada' || coalesce(': ' || new.ariza_kodu, '')); end if;
  new.uyarilar := u;
  if array_length(u,1) > 0 then perform app.bildir_yonetici('Kazan dairesi uyarısı', array_to_string(u, '. '), '/isitma'); end if;
  return new;
end $$;
create trigger kazan_denetimi before insert on public.kazan_kayitlari for each row execute function app.kazan_denetle();

create table public.ekipmanlar (like app.sablon including all, ad text not null, tur text not null check (tur in ('kazan','brulor','baca','pompa','genlesme_tanki','diger')), marka text, seri_no text, bakim_araligi_gun int not null default 365 check (bakim_araligi_gun > 0), aktif boolean not null default true);
create table public.bakimlar (like app.sablon including all, ekipman_id uuid not null references public.ekipmanlar(id), tarih date not null, sonraki_tarih date, firma text, aciklama text, belge_yol text);
create view public.ekipman_durum with (security_invoker = true) as
select e.*, b.tarih son_bakim, coalesce(b.sonraki_tarih, b.tarih + e.bakim_araligi_gun) sonraki_bakim, b.firma, coalesce(b.sonraki_tarih, b.tarih + e.bakim_araligi_gun) < app.bugun() gecikti
from public.ekipmanlar e left join lateral (select * from public.bakimlar x where x.ekipman_id = e.id order by x.tarih desc limit 1) b on true;

create table public.isitma_donemleri (
  like app.sablon including all,
  ad text not null, tur text not null default 'isinma' check (tur in ('isinma','sicak_su')), donem date not null check (extract(day from donem) = 1),
  toplam_gider bigint not null check (toplam_gider > 0), tuketim_orani numeric not null default 70 check (tuketim_orani between 0 and 100),
  yakit_miktari numeric, vade date not null, fatura_yol text, durum text not null default 'taslak' check (durum in ('taslak','onayli','iptal')), onay_zamani timestamptz, iptal_neden text
);
create unique index tek_isitma_donemi on public.isitma_donemleri (site_id, tur, donem) where durum <> 'iptal';
create table public.sayaclar (like app.sablon including all, daire_id uuid references public.daireler(id), tur text not null check (tur in ('isi','sicak_su','dogalgaz')), seri_no text not null, takilma date, sokulme date, notlar text);
create table public.sayac_okumalari (
  like app.sablon including all,
  donem_id uuid not null references public.isitma_donemleri(id) on delete cascade, daire_id uuid not null references public.daireler(id),
  ilk numeric(14,3), son numeric(14,3), tahmini boolean not null default false, notlar text, check (son is null or ilk is null or son >= ilk), unique (donem_id, daire_id)
);
create table public.isitma_paylari (
  like app.sablon including all,
  donem_id uuid not null references public.isitma_donemleri(id), daire_id uuid not null references public.daireler(id),
  tuketim numeric not null, toplam_tuketim numeric not null, m2 numeric not null, toplam_m2 numeric not null, tuketim_payi bigint not null, sabit_pay bigint not null, tutar bigint not null, tahmini boolean not null, tahakkuk_id uuid references public.tahakkuklar(id),
  unique (donem_id, daire_id)
);

create or replace function app.isitma_hesapla(p_donem uuid) returns table (daire_id uuid, tuketim numeric, toplam_tuketim numeric, m2 numeric, toplam_m2 numeric, tuketim_payi bigint, sabit_pay bigint, tutar bigint, tahmini boolean)
language plpgsql stable security definer set search_path = '' as $$
declare d public.isitma_donemleri; ids uuid[]; tk numeric[]; mm numeric[]; th boolean[]; havuz bigint; a bigint[]; b bigint[]; tt numeric; tm numeric;
begin
  select * into d from public.isitma_donemleri where id = p_donem and site_id = app.site();
  if d.id is null then raise exception 'Dönem bulunamadı.'; end if;
  select array_agg(x.id order by bl.sira, bl.ad, x.kat, length(x.kapi_no), x.kapi_no), array_agg(o.son - o.ilk order by bl.sira, bl.ad, x.kat, length(x.kapi_no), x.kapi_no),
         array_agg(x.m2 order by bl.sira, bl.ad, x.kat, length(x.kapi_no), x.kapi_no), array_agg(coalesce(o.tahmini,false) order by bl.sira, bl.ad, x.kat, length(x.kapi_no), x.kapi_no)
    into ids, tk, mm, th from public.daireler x join public.bloklar bl on bl.id = x.blok_id left join public.sayac_okumalari o on o.daire_id = x.id and o.donem_id = p_donem where x.site_id = d.site_id;
  if ids is null then raise exception 'Henüz daire yok.'; end if;
  if array_position(tk, null) is not null then raise exception '% dairenin okuması eksik. Dağıtım onaylanamaz.', (select count(*) from unnest(tk) z where z is null); end if;
  if array_position(mm, null) is not null then raise exception '% dairenin m² bilgisi eksik.', (select count(*) from unnest(mm) z where z is null); end if;
  select sum(z) into tt from unnest(tk) z; select sum(z) into tm from unnest(mm) z;
  if tt = 0 then raise exception 'Toplam tüketim sıfır. Dağıtım durduruldu; okumaları kontrol edin.'; end if;
  havuz := round(d.toplam_gider * d.tuketim_orani / 100);
  a := app.dagit(havuz, tk); b := app.dagit(d.toplam_gider - havuz, mm);
  return query select u.i, u.t, tt, u.m, tm, u.x, u.y, u.x + u.y, u.h from unnest(ids, tk, mm, a, b, th) u(i, t, m, x, y, h);
end $$;
create or replace function public.isitma_onizle(p_donem uuid) returns table (daire_id uuid, tuketim numeric, toplam_tuketim numeric, m2 numeric, toplam_m2 numeric, tuketim_payi bigint, sabit_pay bigint, tutar bigint, tahmini boolean)
language plpgsql stable security definer set search_path = '' as $$ begin perform app.yonetici_sart(); return query select * from app.isitma_hesapla(p_donem); end $$;

create or replace function public.okuma_kaydet(p_donem uuid, p_satirlar jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform app.yonetici_sart();
  if not exists (select 1 from public.isitma_donemleri where id = p_donem and site_id = app.site() and durum = 'taslak') then raise exception 'Yalnızca taslak dönemin okumaları değişir.'; end if;
  insert into public.sayac_okumalari (donem_id, daire_id, ilk, son, tahmini, notlar)
  select p_donem, d.id, x.ilk, x.son, coalesce(x.tahmini,false), x.notlar from jsonb_to_recordset(p_satirlar) x(daire_id uuid, ilk numeric, son numeric, tahmini boolean, notlar text) join public.daireler d on d.id = x.daire_id and d.site_id = app.site()
  on conflict (donem_id, daire_id) do update set ilk = excluded.ilk, son = excluded.son, tahmini = excluded.tahmini, notlar = excluded.notlar;
  get diagnostics n = row_count; return n;
end $$;
create or replace function public.isitma_onayla(p_donem uuid) returns int language plpgsql security definer set search_path = '' as $$
declare d public.isitma_donemleri; r record; v uuid; n int := 0; t bigint := 0;
begin
  perform app.yonetici_sart();
  select * into d from public.isitma_donemleri where id = p_donem and site_id = app.site() for update;
  if d.id is null or d.durum <> 'taslak' then raise exception 'Bu dönem taslak değil.'; end if;
  for r in select * from app.isitma_hesapla(p_donem) loop
    v := app.borc_yaz(r.daire_id, d.donem, d.tur, r.tutar, d.vade, d.ad, true, p_donem);
    insert into public.isitma_paylari (donem_id, daire_id, tuketim, toplam_tuketim, m2, toplam_m2, tuketim_payi, sabit_pay, tutar, tahmini, tahakkuk_id)
    values (p_donem, r.daire_id, r.tuketim, r.toplam_tuketim, r.m2, r.toplam_m2, r.tuketim_payi, r.sabit_pay, r.tutar, r.tahmini, v);
    n := n + 1; t := t + r.tutar;
  end loop;
  if t <> d.toplam_gider then raise exception 'Dağıtım toplamı faturaya eşit değil.'; end if;
  update public.isitma_donemleri set durum = 'onayli', onay_zamani = now() where id = p_donem;
  return n;
end $$;
create or replace function public.isitma_iptal(p_donem uuid, p_neden text) returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform app.yonetici_sart();
  if coalesce(trim(p_neden),'') = '' then raise exception 'İptal gerekçesi yazın.'; end if;
  update public.isitma_donemleri set durum = 'iptal', iptal_neden = p_neden where id = p_donem and site_id = app.site() and durum <> 'iptal';
  if not found then raise exception 'Dönem bulunamadı veya zaten iptal.'; end if;
  for r in select t.id from public.tahakkuklar t where t.kaynak_id = p_donem and t.durum = 'aktif' loop perform public.tahakkuk_iptal(r.id, p_neden); end loop;
end $$;
