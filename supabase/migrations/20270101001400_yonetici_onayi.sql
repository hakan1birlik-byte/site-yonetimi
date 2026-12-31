-- 14) YÖNETİCİ ONAYI: sakin ve danışma, araç ve telefon bilgisini doğrudan değiştiremez; talep açar, yönetici onaylayınca uygulanır
create table public.bilgi_degisiklik_talepleri (
  like app.sablon including all,
  tur text not null check (tur in ('arac_ekle','arac_degistir','arac_sil','telefon')),
  daire_id uuid references public.daireler(id), kisi_id uuid references public.kisiler(id), arac_id uuid references public.araclar(id) on delete set null,
  eski jsonb not null default '{}', yeni jsonb not null default '{}', isteyen text,
  durum text not null default 'bekliyor' check (durum in ('bekliyor','onayli','reddedildi','iptal')), karar_notu text, karar_zamani timestamptz,
  constraint bilgi_degisiklik_talepleri_site_fk foreign key (site_id) references public.siteler(id)
);
create index on public.bilgi_degisiklik_talepleri (site_id, durum);
alter table public.bilgi_degisiklik_talepleri enable row level security;
revoke all on public.bilgi_degisiklik_talepleri from anon, authenticated;
grant select on public.bilgi_degisiklik_talepleri to authenticated;
grant all on public.bilgi_degisiklik_talepleri to service_role;
create policy oku on public.bilgi_degisiklik_talepleri for select to authenticated using (site_id = (select app.site()) and ((select app.yonetici()) or created_by = (select auth.uid())));
create trigger a_sahip_koru before insert or update on public.bilgi_degisiklik_talepleri for each row execute function app.sahip_koru();
create trigger z_gecmis after insert or update or delete on public.bilgi_degisiklik_talepleri for each row execute function app.gecmise_yaz();

-- Araç tablosuna artık yalnızca yönetici doğrudan yazar
drop policy ekle on public.araclar; drop policy degistir on public.araclar; drop policy sil on public.araclar;
create policy ekle on public.araclar for insert to authenticated with check (site_id = (select app.site()) and (select app.yonetici()) and exists (select 1 from public.daireler d where d.id = daire_id));
create policy degistir on public.araclar for update to authenticated using (site_id = (select app.site()) and (select app.yonetici())) with check (site_id = (select app.site()));
create policy sil on public.araclar for delete to authenticated using (site_id = (select app.site()) and (select app.yonetici()));

create or replace function public.degisiklik_iste(p_tur text, p_daire uuid default null, p_arac uuid default null, p_plaka text default null, p_aciklama text default null, p_telefon text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare rl text := app.rol(); a public.araclar; v_daire uuid := p_daire; v_kisi uuid; v_eski jsonb := '{}'; v_yeni jsonb := '{}'; v_plaka text; v uuid; v_ad text; v_tel text;
begin
  if rl is null or rl not in ('sakin','danisma') or (p_tur = 'telefon' and rl <> 'sakin') then raise exception 'Bu işlem için yetkiniz yok.' using errcode = '42501'; end if;
  if (select count(*) from public.bilgi_degisiklik_talepleri where created_by = auth.uid() and durum = 'bekliyor') >= 20 then raise exception 'Çok sayıda bekleyen talebiniz var. Önce onların sonuçlanmasını bekleyin.'; end if;
  if p_tur in ('arac_degistir','arac_sil') then
    select * into a from public.araclar where id = p_arac and site_id = app.site() and (rl = 'danisma' or kisi_id = app.kisi());
    if a.id is null then raise exception 'Araç bulunamadı.' using errcode = '42501'; end if;
    if exists (select 1 from public.bilgi_degisiklik_talepleri t where t.arac_id = a.id and t.durum = 'bekliyor') then raise exception 'Bu araç için onay bekleyen bir talep zaten var.'; end if;
    v_daire := a.daire_id; v_kisi := a.kisi_id; v_eski := jsonb_build_object('plaka', a.plaka, 'aciklama', a.aciklama);
  elsif p_tur = 'arac_ekle' then
    if not exists (select 1 from public.daireler d where d.id = v_daire and d.site_id = app.site()) or (rl = 'sakin' and v_daire not in (select app.dairelerim())) then raise exception 'Yalnızca kendi daireniz için talep açabilirsiniz.' using errcode = '42501'; end if;
    v_kisi := case when rl = 'sakin' then app.kisi() else app.sorumlu(v_daire, 'aidat') end;
  elsif p_tur = 'telefon' then
    v_kisi := app.kisi(); v_tel := app.telefon(p_telefon); v_daire := (select d from app.dairelerim() d limit 1);
    if v_kisi is null then raise exception 'Hesabınıza bağlı kişi kaydı yok.'; end if;
    if v_tel is null then raise exception 'Yeni telefon numarasını yazın.'; end if;
    if exists (select 1 from public.bilgi_degisiklik_talepleri t where t.kisi_id = v_kisi and t.tur = 'telefon' and t.durum = 'bekliyor') then raise exception 'Onay bekleyen bir telefon talebiniz zaten var.'; end if;
    v_eski := jsonb_build_object('telefon', (select k.telefon from public.kisiler k where k.id = v_kisi)); v_yeni := jsonb_build_object('telefon', v_tel);
  else raise exception 'Talep türü geçersiz.'; end if;
  if p_tur in ('arac_ekle','arac_degistir') then
    v_plaka := app.plaka(p_plaka);
    if exists (select 1 from public.araclar x where x.site_id = app.site() and x.plaka = v_plaka and x.id is distinct from a.id) then raise exception '% plakası zaten kayıtlı.', v_plaka using errcode = '23505'; end if;
    if exists (select 1 from public.bilgi_degisiklik_talepleri t where t.site_id = app.site() and t.durum = 'bekliyor' and t.yeni->>'plaka' = v_plaka) then raise exception '% plakası için onay bekleyen bir talep zaten var.', v_plaka; end if;
    v_yeni := jsonb_build_object('plaka', v_plaka, 'aciklama', nullif(trim(p_aciklama),''));
  end if;
  v_ad := (select p.ad from public.profiller p where p.id = auth.uid());
  insert into public.bilgi_degisiklik_talepleri (tur, daire_id, kisi_id, arac_id, eski, yeni, isteyen) values (p_tur, v_daire, v_kisi, a.id, v_eski, v_yeni, v_ad) returning id into v;
  perform app.bildir_yonetici('Onay bekleyen değişiklik', v_ad || case p_tur when 'telefon' then ' telefonunu değiştirmek istiyor.' when 'arac_ekle' then ' araç eklemek istiyor: ' || v_plaka when 'arac_sil' then ' araç silmek istiyor: ' || a.plaka else ' araç bilgisini değiştirmek istiyor: ' || a.plaka end, '/sakinler');
  return v;
end $$;

create or replace function public.degisiklik_karar(p_id uuid, p_onay boolean, p_not text default null) returns void language plpgsql security definer set search_path = '' as $$
declare t public.bilgi_degisiklik_talepleri;
begin
  perform app.yonetici_sart();
  select * into t from public.bilgi_degisiklik_talepleri where id = p_id and site_id = app.site() for update;
  if t.id is null or t.durum <> 'bekliyor' then raise exception 'Bu talep zaten sonuçlanmış.'; end if;
  if p_onay then
    if t.tur = 'telefon' then update public.kisiler set telefon = t.yeni->>'telefon' where id = t.kisi_id;
    elsif t.tur = 'arac_ekle' then insert into public.araclar (daire_id, kisi_id, plaka, aciklama) values (t.daire_id, t.kisi_id, t.yeni->>'plaka', t.yeni->>'aciklama');
    elsif t.arac_id is null then raise exception 'Araç kaydı artık yok. Talebi reddedin.';
    elsif t.tur = 'arac_degistir' then update public.araclar set plaka = t.yeni->>'plaka', aciklama = t.yeni->>'aciklama' where id = t.arac_id; end if;
  end if;
  update public.bilgi_degisiklik_talepleri set durum = case when p_onay then 'onayli' else 'reddedildi' end, karar_notu = nullif(trim(p_not),''), karar_zamani = now() where id = p_id;
  if p_onay and t.tur = 'arac_sil' then delete from public.araclar where id = t.arac_id; end if;
  perform app.bildir(t.created_by, case when p_onay then 'Değişiklik onaylandı' else 'Değişiklik onaylanmadı' end, coalesce(t.yeni->>'plaka', t.yeni->>'telefon', t.eski->>'plaka') || coalesce('. ' || nullif(trim(p_not),''), ''), case when t.tur = 'telefon' then '/' else '/araclar' end)
    where exists (select 1 from public.profiller p where p.id = t.created_by);
end $$;

create or replace function public.degisiklik_geri_cek(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.bilgi_degisiklik_talepleri set durum = 'iptal', karar_zamani = now() where id = p_id and site_id = app.site() and created_by = auth.uid() and durum = 'bekliyor';
  if not found then raise exception 'Bu talep zaten sonuçlanmış.'; end if;
end $$;
revoke all on function public.degisiklik_iste(text,uuid,uuid,text,text,text), public.degisiklik_karar(uuid,boolean,text), public.degisiklik_geri_cek(uuid) from public, anon;
grant execute on function public.degisiklik_iste(text,uuid,uuid,text,text,text), public.degisiklik_karar(uuid,boolean,text), public.degisiklik_geri_cek(uuid) to authenticated, service_role;

-- Sonuçlanmış talepler 90 gün sonra silinir (işlem geçmişi kalır)
create or replace function app.arac_temizle() returns void language sql security definer set search_path = '' as $$
  delete from public.araclar a where a.kisi_id is not null and not exists (select 1 from public.daire_kisileri k where k.daire_id = a.daire_id and k.kisi_id = a.kisi_id and (k.bitis is null or k.bitis >= app.bugun()));
  delete from public.bilgi_degisiklik_talepleri where durum <> 'bekliyor' and karar_zamani < now() - interval '90 days' $$;

-- Ana ekrandaki "Dikkat isteyenler" listesine eklenir
do $$ declare t text := pg_get_functiondef('public.yonetici_ozet()'::regprocedure);
  isaret text := 'union all select jsonb_build_object(''onem'',''2'',''tur'',''bakim'''; begin
  if position(isaret in t) = 0 then raise exception 'yonetici_ozet beklenen biçimde değil'; end if;
  execute replace(t, isaret, 'union all select jsonb_build_object(''onem'',''2'',''tur'',''degisiklik'',''metin'', count(*) || '' araç veya telefon değişikliği onay bekliyor'',''link'',''/sakinler'') from public.bilgi_degisiklik_talepleri where site_id = s and durum = ''bekliyor'' having count(*) > 0
      ' || isaret);
end $$;
