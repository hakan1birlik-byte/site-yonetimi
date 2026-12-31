-- 13) SAKİN KAYDI: soyad, ikinci telefon, aile bireyi, iletişim kişisi, plakayla birlikte kayıt, Excel listesi
alter table public.kisiler add column soyad text, add column telefon2 text; -- ad: tam ad (bütün ekranlar bunu gösterir), soyad: tam adın son bölümü
alter table public.daire_kisileri add column iletisim boolean not null default false;
alter table public.daire_kisileri drop constraint daire_kisileri_iliski_check;
alter table public.daire_kisileri add constraint daire_kisileri_iliski_check check (iliski in ('malik','kiraci','aile'));
create unique index daire_iletisim_tekil on public.daire_kisileri (daire_id) where iletisim and bitis is null;

-- Aile bireyi borçtan sorumlu tutulmaz
create or replace function app.sorumlu(p_daire uuid, p_kalem text) returns uuid language sql stable security definer set search_path = '' as $$
  select k.kisi_id from public.daire_kisileri k
  where k.daire_id = p_daire and k.iliski <> 'aile' and k.baslangic <= app.bugun() and (k.bitis is null or k.bitis >= app.bugun())
  order by (k.iliski = coalesce(app.ayar('kalem_sorumlu')->>p_kalem, 'kiraci')) desc, k.baslangic limit 1 $$;

-- Kişi notları: sakin kendi kaydını okuyabildiği için not ayrı tabloda durur, yalnızca yönetici görür
create table public.kisi_notlari (like app.sablon including all, kisi_id uuid not null unique references public.kisiler(id), metin text not null,
  constraint kisi_notlari_site_fk foreign key (site_id) references public.siteler(id));
insert into public.kisi_notlari (site_id, kisi_id, metin) select site_id, id, notlar from public.kisiler where coalesce(trim(notlar),'') <> '';
update public.kisiler set notlar = null where notlar is not null;
alter table public.kisi_notlari enable row level security;
revoke all on public.kisi_notlari from anon, authenticated;
grant select on public.kisi_notlari to authenticated;
grant all on public.kisi_notlari to service_role;
create policy oku on public.kisi_notlari for select to authenticated using (site_id = (select app.site()) and (select app.yonetici()));
create trigger a_sahip_koru before insert or update on public.kisi_notlari for each row execute function app.sahip_koru();
create trigger z_gecmis after insert or update or delete on public.kisi_notlari for each row execute function app.gecmise_yaz();

-- 5321234567, +90 532 …, 0532 … → 0532 123 45 67. Yurt dışı ve sabit numara yazıldığı gibi kalır.
create or replace function app.telefon(p text) returns text language plpgsql immutable set search_path = '' as $$
declare r text := regexp_replace(coalesce(p,''), '\D', '', 'g'); m text;
begin
  if r = '' then return null; end if;
  m := substring(r from '^(?:00)?(?:90)?0?(5[0-9]{9})$');
  if m is not null then return '0' || substr(m,1,3) || ' ' || substr(m,4,3) || ' ' || substr(m,7,2) || ' ' || substr(m,9,2); end if;
  if length(r) not between 10 and 15 then raise exception 'Telefon numarası geçersiz: %. Örnek: 0532 123 45 67', p; end if;
  return trim(p);
end $$;
create or replace function app.plaka(p text) returns text language plpgsql immutable set search_path = '' as $$
declare t text := regexp_replace(translate(upper(p), 'İıŞĞÜÖÇşğüöç', 'IISGUOCSGUOC'), '[^A-Z0-9]', '', 'g'); m text[];
begin
  if length(t) not between 4 and 12 or t !~ '[0-9]' then raise exception 'Plakayı kontrol edin: %. Örnek: 34 ABC 123', p; end if;
  m := regexp_match(t, '^([0-9]{2})([A-Z]{1,3})([0-9]{2,5})$');
  return case when m is null then t else m[1] || ' ' || m[2] || ' ' || m[3] end;
end $$;
create or replace function app.arac_duzenle() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.plaka := app.plaka(new.plaka);
  if tg_op = 'UPDATE' then new.daire_id := old.daire_id; new.kisi_id := old.kisi_id;
  elsif app.rol() = 'sakin' then new.kisi_id := app.kisi();
  else new.kisi_id := coalesce((select k.kisi_id from public.daire_kisileri k where k.daire_id = new.daire_id and k.kisi_id = new.kisi_id and k.bitis is null limit 1), app.sorumlu(new.daire_id, 'aidat')); end if;
  if exists (select 1 from public.araclar a where a.site_id = new.site_id and a.plaka = new.plaka and a.id <> new.id) then raise exception '% plakası zaten kayıtlı. Değişiklik için danışmaya başvurun.', new.plaka using errcode = '23505'; end if;
  return new;
end $$;

-- Kişi, daire bağı, not ve plakalar tek işlemde: ya hepsi ya hiçbiri
create or replace function public.sakin_kaydet(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_bag public.daire_kisileri; v_kisi uuid; v_daire uuid; v_ad text := trim(coalesce(p->>'ad','')); v_soyad text := trim(coalesce(p->>'soyad','')); v_plaka text[]; v_ilet boolean := coalesce((p->>'iletisim')::boolean, false);
begin
  perform app.yonetici_sart();
  if v_ad = '' or v_soyad = '' then raise exception 'Ad ve soyad boş olamaz.'; end if;
  if p->>'bag_id' is not null then
    select * into v_bag from public.daire_kisileri where id = (p->>'bag_id')::uuid and site_id = app.site() for update;
    if v_bag.id is null then raise exception 'Kişi kaydı bulunamadı.'; end if;
    v_kisi := v_bag.kisi_id; v_daire := v_bag.daire_id;
    update public.kisiler set ad = v_ad || ' ' || v_soyad, soyad = v_soyad, telefon = app.telefon(p->>'telefon'), telefon2 = app.telefon(p->>'telefon2'), eposta = nullif(trim(p->>'eposta'),'') where id = v_kisi;
  else
    select id into v_daire from public.daireler where id = (p->>'daire_id')::uuid and site_id = app.site();
    if v_daire is null then raise exception 'Daire seçin.'; end if;
    insert into public.kisiler (ad, soyad, telefon, telefon2, eposta) values (v_ad || ' ' || v_soyad, v_soyad, app.telefon(p->>'telefon'), app.telefon(p->>'telefon2'), nullif(trim(p->>'eposta'),'')) returning id into v_kisi;
  end if;
  if v_ilet then update public.daire_kisileri set iletisim = false where daire_id = v_daire and iletisim and bitis is null and kisi_id <> v_kisi; end if;
  if v_bag.id is not null then
    update public.daire_kisileri set iliski = coalesce(p->>'iliski', iliski), baslangic = coalesce((p->>'baslangic')::date, baslangic), iletisim = v_ilet and bitis is null where id = v_bag.id;
  else
    insert into public.daire_kisileri (daire_id, kisi_id, iliski, baslangic, iletisim) values (v_daire, v_kisi, coalesce(p->>'iliski','malik'), coalesce((p->>'baslangic')::date, app.bugun()), v_ilet) returning * into v_bag;
    update public.daireler set durum = 'dolu' where id = v_daire and durum = 'bos' and v_bag.iliski <> 'malik';
  end if;
  if p ? 'notlar' then
    if coalesce(trim(p->>'notlar'),'') = '' then delete from public.kisi_notlari where kisi_id = v_kisi;
    else insert into public.kisi_notlari (kisi_id, metin) values (v_kisi, trim(p->>'notlar')) on conflict (kisi_id) do update set metin = excluded.metin; end if;
  end if;
  if jsonb_typeof(p->'plakalar') = 'array' and v_bag.bitis is null then
    select coalesce(array_agg(distinct app.plaka(x)), '{}') into v_plaka from jsonb_array_elements_text(p->'plakalar') x where trim(x) <> '';
    delete from public.araclar where daire_id = v_daire and kisi_id = v_kisi and plaka <> all(v_plaka);
    insert into public.araclar (daire_id, kisi_id, plaka) select v_daire, v_kisi, x from unnest(v_plaka) x
      where not exists (select 1 from public.araclar a where a.daire_id = v_daire and a.kisi_id = v_kisi and a.plaka = x);
  end if;
  return v_bag.id;
end $$;

-- Tek yapılı sitede daireler gizli tek bir kayda bağlanır
create or replace function app.tek_yapi() returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid[];
begin
  select array_agg(id) into v from public.bloklar where site_id = app.site();
  if v is null then insert into public.bloklar (ad, sira) values ('Ana Yapı', 0) returning array[id] into v; end if;
  if cardinality(v) > 1 then raise exception 'Sitede birden fazla blok var. Blok adını yazın.'; end if;
  return v[1];
end $$;

-- 1–81 gibi bir aralıktaki eksik daireleri açar; var olanlara dokunmaz
create or replace function public.daire_olustur(p_ilk int, p_son int, p_katta int default null) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform app.yonetici_sart();
  if p_ilk < 1 or p_son < p_ilk or p_son - p_ilk >= 1000 or p_katta < 1 then raise exception 'Daire aralığını kontrol edin.'; end if;
  insert into public.daireler (blok_id, kat, kapi_no) select b, case when p_katta is null then 0 else (i - p_ilk) / p_katta + 1 end, i::text
    from generate_series(p_ilk, p_son) i, (select app.tek_yapi() b) t on conflict on constraint daire_benzersiz do nothing;
  get diagnostics n = row_count; return n;
end $$;

-- Excel sakin listesi. Aynı dairede aynı adla kayıtlı kişi güncellenir, listede olmayan kimse silinmez.
create or replace function public.sakin_yukle(p_satirlar jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v_blok uuid; v_daire uuid; v_bag uuid; v_eski text[]; e int := 0; g int := 0; d int := 0; v_ad text;
begin
  perform app.yonetici_sart();
  for r in select * from jsonb_to_recordset(p_satirlar) as x(satir int, blok text, kapi_no text, ad text, soyad text, telefon text, iliski text, plakalar jsonb) loop
    begin
      if coalesce(trim(r.kapi_no),'') = '' then raise exception 'Daire no boş'; end if;
      if coalesce(trim(r.blok),'') = '' then v_blok := app.tek_yapi();
      else select id into v_blok from public.bloklar where site_id = app.site() and lower(ad) = lower(trim(r.blok)); if v_blok is null then raise exception '% adlı blok yok', r.blok; end if; end if;
      select id into v_daire from public.daireler where site_id = app.site() and blok_id = v_blok and kapi_no = trim(r.kapi_no);
      if v_daire is null then insert into public.daireler (blok_id, kapi_no) values (v_blok, trim(r.kapi_no)) returning id into v_daire; d := d + 1; end if;
      v_ad := lower(trim(r.ad) || ' ' || trim(r.soyad));
      v_bag := null; v_eski := '{}';
      select dk.id, array(select a.plaka from public.araclar a where a.daire_id = v_daire and a.kisi_id = dk.kisi_id) into v_bag, v_eski
        from public.daire_kisileri dk join public.kisiler k on k.id = dk.kisi_id where dk.daire_id = v_daire and dk.bitis is null and lower(k.ad) = v_ad limit 1;
      if v_bag is null then
        perform public.sakin_kaydet(jsonb_build_object('daire_id', v_daire, 'ad', r.ad, 'soyad', r.soyad, 'telefon', r.telefon, 'iliski', coalesce(r.iliski,'malik'), 'plakalar', coalesce(r.plakalar,'[]'::jsonb)));
        e := e + 1;
      else
        perform public.sakin_kaydet((select jsonb_build_object('bag_id', v_bag, 'ad', r.ad, 'soyad', r.soyad, 'telefon', coalesce(r.telefon, k.telefon), 'telefon2', k.telefon2, 'eposta', k.eposta, 'iliski', coalesce(r.iliski, dk.iliski), 'iletisim', dk.iletisim, 'plakalar', coalesce(r.plakalar,'[]'::jsonb) || to_jsonb(v_eski))
          from public.daire_kisileri dk join public.kisiler k on k.id = dk.kisi_id where dk.id = v_bag));
        g := g + 1;
      end if;
    exception when others then raise exception 'Satır %: %', r.satir, sqlerrm; end;
  end loop;
  return jsonb_build_object('eklenen', e, 'guncellenen', g, 'yeni_daire', d);
end $$;

-- Personel rehberine kişi kimliği ve iletişim kişisi eklendi; borç ve not yine yok
create or replace function public.daire_rehberi() returns table (daire_id uuid, blok text, kat int, kapi_no text, durum text, kisiler jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.yonetici() or app.calisan()) then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  return query select d.id, b.ad, d.kat, d.kapi_no, d.durum,
    coalesce((select jsonb_agg(jsonb_build_object('kisi_id', k.id, 'ad', k.ad, 'telefon', k.telefon, 'iliski', dk.iliski, 'iletisim', dk.iletisim) order by dk.iliski)
      from public.daire_kisileri dk join public.kisiler k on k.id = dk.kisi_id
      where dk.daire_id = d.id and dk.baslangic <= app.bugun() and (dk.bitis is null or dk.bitis >= app.bugun())), '[]'::jsonb)
  from public.daireler d join public.bloklar b on b.id = d.blok_id where d.site_id = app.site() order by b.sira, b.ad, d.kat, length(d.kapi_no), d.kapi_no;
end $$;

revoke all on function app.telefon(text), app.plaka(text), app.tek_yapi() from public, anon, authenticated;
revoke all on function public.sakin_kaydet(jsonb), public.sakin_yukle(jsonb), public.daire_olustur(int,int,int) from public, anon;
grant execute on function public.sakin_kaydet(jsonb), public.sakin_yukle(jsonb), public.daire_olustur(int,int,int) to authenticated, service_role;
