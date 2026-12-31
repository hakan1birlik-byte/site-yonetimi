-- 11) DANIŞMA ÇİZELGESİ, ARAÇ PLAKALARI, MİSAFİR GİRİŞİ

-- Üç vardiyalı düzen artık danışma için de seçilebilir
update public.vardiya_turleri set gorevler = gorevler || '{danisma}' where kod in ('S','A','G','GN','GC') and not 'danisma' = any(gorevler);
create or replace function app.tur_gorevleri() returns trigger language plpgsql security definer set search_path = '' as $$
begin update public.vardiya_turleri set gorevler = gorevler || '{danisma}' where site_id = new.id and kod in ('S','A','G','GN','GC') and not 'danisma' = any(gorevler); return new; end $$;
revoke all on function app.tur_gorevleri() from public;
create trigger site_kur_2 after insert on public.siteler for each row execute function app.tur_gorevleri(); -- site_kur'dan sonra çalışır

do $$ begin execute replace(pg_get_functiondef('public.vardiya_sablon_uygula(date,text,uuid[])'::regprocedure), 'tam 4 güvenlik ister', 'tam 4 kişi ister'); end $$;

-- Kim, hangi gün, hangi saatte görevde veya izinli. İznin türü ve açıklaması özeldir, burada verilmez.
create or replace function public.danisma_cizelgesi(p_bas date, p_gun int default 7)
returns table (personel_id uuid, ad text, gun date, durum text, saatler jsonb, giris timestamptz) language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.yonetici() or app.calisan()) then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return query
  select p.id, p.ad, g.g::date,
    case when exists (select 1 from public.izinler i where i.personel_id = p.id and i.durum = 'onayli' and g.g::date between i.baslangic and i.bitis) then 'izin'
         when s.l is not null then 'gorev' when app.plan_yayinda(g.g::date) or (app.yonetici() and exists (select 1 from public.vardiyalar v where v.personel_id = p.id and v.tarih >= date_trunc('month', g.g)::date and v.tarih < (date_trunc('month', g.g) + interval '1 month')::date)) then 'hafta' else 'plansiz' end,
    coalesce(s.l, '[]'::jsonb),
    (select m.giris from public.mesai_kayitlari m where m.personel_id = p.id and m.cikis is null)
  from public.personel p
  cross join generate_series(p_bas::timestamp, (p_bas + least(greatest(p_gun,1),31) - 1)::timestamp, '1 day') g(g)
  left join lateral (select jsonb_agg(jsonb_build_object('ad', t.ad, 'renk', t.renk, 'baslangic', v.baslangic, 'bitis', v.bitis) order by v.baslangic) l
    from public.vardiyalar v join public.vardiya_turleri t on t.id = v.tur_id
    where v.personel_id = p.id and v.tarih = g.g::date and (app.yonetici() or app.plan_yayinda(v.tarih))) s on true
  where p.site_id = app.site() and p.gorev = 'danisma' and p.aktif order by p.sira, p.ad, g.g;
end $$;
revoke all on function public.danisma_cizelgesi(date, int) from public, anon;
grant execute on function public.danisma_cizelgesi(date, int) to authenticated, service_role;

-- Araç plakaları
create table public.araclar (
  like app.sablon including all,
  daire_id uuid not null references public.daireler(id), kisi_id uuid references public.kisiler(id),
  plaka text not null, aciklama text,
  constraint araclar_site_fk foreign key (site_id) references public.siteler(id), constraint arac_tekil unique (site_id, plaka)
);
create index on public.araclar (daire_id);
alter table public.araclar enable row level security;
create or replace function app.arac_duzenle() returns trigger language plpgsql security definer set search_path = '' as $$
declare p text := regexp_replace(translate(upper(new.plaka), 'İıŞĞÜÖÇşğüöç', 'IISGUOCSGUOC'), '[^A-Z0-9]', '', 'g'); m text[];
begin
  if length(p) not between 4 and 12 or p !~ '[0-9]' then raise exception 'Plakayı kontrol edin. Örnek: 34 ABC 123'; end if;
  m := regexp_match(p, '^([0-9]{2})([A-Z]{1,3})([0-9]{2,5})$');
  new.plaka := case when m is null then p else m[1] || ' ' || m[2] || ' ' || m[3] end;
  if tg_op = 'UPDATE' then new.daire_id := old.daire_id; new.kisi_id := old.kisi_id;
  elsif app.rol() = 'sakin' then new.kisi_id := app.kisi();
  else new.kisi_id := app.sorumlu(new.daire_id, 'aidat'); end if;
  if exists (select 1 from public.araclar a where a.site_id = new.site_id and a.plaka = new.plaka and a.id <> new.id) then raise exception 'Bu plaka zaten kayıtlı. Değişiklik için danışmaya başvurun.' using errcode = '23505'; end if;
  return new;
end $$;
revoke all on function app.arac_duzenle() from public;
create trigger a_sahip_koru before insert or update on public.araclar for each row execute function app.sahip_koru();
create trigger b_arac before insert or update on public.araclar for each row execute function app.arac_duzenle();
create trigger z_gecmis after insert or update or delete on public.araclar for each row execute function app.gecmise_yaz();
revoke all on public.araclar from anon, authenticated;
grant select, insert, delete on public.araclar to authenticated;
grant update (plaka, aciklama) on public.araclar to authenticated;
grant all on public.araclar to service_role;
do $$ declare g text := '(select app.rol()) in (''yonetici'',''guvenlik'',''danisma'')'; b text := 'kisi_id = (select app.kisi())'; s text := 'site_id = (select app.site()) and ';
  y text := '(select app.rol()) in (''yonetici'',''danisma'')'; begin
  execute format('create policy oku on public.araclar for select to authenticated using (%s(%s or %s))', s, g, b);
  execute format('create policy ekle on public.araclar for insert to authenticated with check (%s((%s and exists (select 1 from public.daireler d where d.id = daire_id)) or (%s and daire_id in (select app.dairelerim()))))', s, y, b);
  execute format('create policy degistir on public.araclar for update to authenticated using (%s(%s or %s)) with check (%s(%s or %s))', s, y, b, s, y, b);
  execute format('create policy sil on public.araclar for delete to authenticated using (%s(%s or %s))', s, y, b);
end $$;
-- Daireden ayrılan kişinin plakası saklanmaz
create or replace function app.arac_temizle() returns void language sql security definer set search_path = '' as $$
  delete from public.araclar a where a.kisi_id is not null and not exists (select 1 from public.daire_kisileri k where k.daire_id = a.daire_id and k.kisi_id = a.kisi_id and (k.bitis is null or k.bitis >= app.bugun())) $$;
revoke all on function app.arac_temizle() from public;
do $$ begin if exists (select 1 from pg_namespace where nspname = 'cron') then perform cron.schedule('arac-temizle', '20 21 * * *', 'select app.arac_temizle()'); end if; end $$;

-- Misafir girişi: kaç kişi geldi, girişi kim kaydetti
alter table public.ziyaretciler add column kisi_sayisi int not null default 1 check (kisi_sayisi between 1 and 50), add column kaydeden text;
create or replace function app.ziyaret_saati() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.giris := case when new.durum = 'iceride' then now() end; new.cikis := null; new.kaydeden := null;
  else
    new.giris := old.giris; new.cikis := old.cikis; new.kaydeden := old.kaydeden; new.daire_id := coalesce(old.daire_id, new.daire_id);
    if new.durum = 'iceride' and old.durum = 'bekleniyor' then new.giris := now(); end if;
    if new.durum = 'cikti' and old.durum <> 'cikti' then new.cikis := now(); end if;
  end if;
  if new.durum = 'iceride' and (tg_op = 'INSERT' or old.durum = 'bekleniyor') then
    new.kaydeden := (select p.ad from public.profiller p where p.id = auth.uid());
    if new.daire_id is not null then perform app.bildir_daire(new.daire_id, 'Misafiriniz geldi', new.ad || ' giriş yaptı.', '/misafir'); end if;
  end if;
  return new;
end $$;

update app.ayar_varsayilan set deger = jsonb_set(deger, '{metin}', to_jsonb(replace(deger->>'metin', 'kargo ve çalışma', 'kargo, araç plakası ve çalışma'))) where anahtar = 'kvkk';
