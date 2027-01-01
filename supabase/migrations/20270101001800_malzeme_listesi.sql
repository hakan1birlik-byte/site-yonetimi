-- 18) MALZEME İSTEK LİSTESİ: hazır temizlik listesi, gönderilen listelerin arşivi; kargo kayıtları bina görevlisine kapalı
update app.ayar_varsayilan set deger = jsonb_set(deger, '{metin}', to_jsonb(replace(deger->>'metin', 'kapıcı adınızı ve telefonunuzu görür', 'bina görevlisi adınızı ve telefonunuzu görür'))) where anahtar = 'kvkk';

drop policy oku on public.kargolar;
create policy oku on public.kargolar for select to authenticated using (site_id = (select app.site()) and ((select app.rol()) in ('yonetici','guvenlik','danisma') or daire_id in (select app.dairelerim())));

-- Hazır liste: yönetici ekler, düzenler, gizler
create table public.malzeme_sablonu (like app.sablon including all, kategori text not null check (length(trim(kategori)) between 2 and 60), ad text not null check (length(trim(ad)) between 2 and 80), birim text not null default 'adet' check (length(trim(birim)) between 1 and 20), sira int not null default 1000, aktif boolean not null default true,
  constraint malzeme_sablonu_site_fk foreign key (site_id) references public.siteler(id), constraint malzeme_sablonu_tekil unique (site_id, ad));
-- Gönderilen her liste kalıcıdır: kalemler değiştirilemez, liste silinemez
create table public.malzeme_listeleri (like app.sablon including all, no bigint not null, isteyen text not null, notlar text, durum text not null default 'yeni' check (durum in ('yeni','tamam','iptal')), karar_notu text, karar_zamani timestamptz,
  constraint malzeme_listeleri_site_fk foreign key (site_id) references public.siteler(id), unique (site_id, no));
create table public.malzeme_kalemleri (like app.sablon including all, liste_id uuid not null references public.malzeme_listeleri(id), sira int not null, kategori text not null, ad text not null, miktar numeric not null check (miktar > 0 and miktar <= 9999), birim text not null,
  constraint malzeme_kalemleri_site_fk foreign key (site_id) references public.siteler(id), unique (liste_id, sira));

create or replace function app.malzeme_sablonu_kur(p_site uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.malzeme_sablonu (site_id, kategori, ad, birim, sira) select p_site, k, a, b, row_number() over () * 10 from (values
    ('Temizlik ürünleri','Yüzey temizleyici','bidon'),('Temizlik ürünleri','Arap sabunu','bidon'),('Temizlik ürünleri','Çamaşır suyu','bidon'),('Temizlik ürünleri','Kireç çözücü','şişe'),('Temizlik ürünleri','Cam temizleyici','şişe'),('Temizlik ürünleri','Yağ çözücü','şişe'),('Temizlik ürünleri','Ovma kremi','şişe'),('Temizlik ürünleri','Bulaşık deterjanı','şişe'),('Temizlik ürünleri','Paslanmaz çelik temizleyici (asansör)','şişe'),('Temizlik ürünleri','Sıvı el sabunu','bidon'),('Temizlik ürünleri','Oda kokusu','adet'),
    ('Bez ve sünger','Mikrofiber bez','adet'),('Bez ve sünger','Yer bezi','adet'),('Bez ve sünger','Toz bezi','paket'),('Bez ve sünger','Cam bezi','adet'),('Bez ve sünger','Temizlik süngeri','paket'),('Bez ve sünger','Ovma teli','paket'),
    ('Kova, paspas ve fırça','Paspas takımı','adet'),('Kova, paspas ve fırça','Yedek paspas ucu','adet'),('Kova, paspas ve fırça','Temizlik kovası','adet'),('Kova, paspas ve fırça','Saplı süpürge','adet'),('Kova, paspas ve fırça','Dış alan süpürgesi','adet'),('Kova, paspas ve fırça','Faraş','adet'),('Kova, paspas ve fırça','Yer çekçeği','adet'),('Kova, paspas ve fırça','Cam çekçeği','adet'),('Kova, paspas ve fırça','Yer fırçası','adet'),('Kova, paspas ve fırça','Tuvalet fırçası','adet'),('Kova, paspas ve fırça','Boş sprey şişesi','adet'),('Kova, paspas ve fırça','Uzatma sapı','adet'),
    ('Çöp poşeti','Çöp poşeti, küçük boy','rulo'),('Çöp poşeti','Çöp poşeti, orta boy','rulo'),('Çöp poşeti','Çöp poşeti, büyük boy','rulo'),('Çöp poşeti','Çöp poşeti, jumbo boy','rulo'),('Çöp poşeti','Geri dönüşüm poşeti','rulo'),
    ('Kâğıt ürünleri','Tuvalet kâğıdı','paket'),('Kâğıt ürünleri','Kâğıt havlu','paket'),
    ('Koruyucu malzeme','Temizlik eldiveni','çift'),('Koruyucu malzeme','Tek kullanımlık eldiven','kutu'),('Koruyucu malzeme','Maske','kutu'),('Koruyucu malzeme','Koruyucu gözlük','adet'),('Koruyucu malzeme','Kaymaz çizme','çift'),('Koruyucu malzeme','Kaygan zemin levhası','adet'),
    ('Bahçe ve kış','Bahçe eldiveni','çift'),('Bahçe ve kış','Tırmık','adet'),('Bahçe ve kış','Bahçe hortumu','adet'),('Bahçe ve kış','Kar küreği','adet'),('Bahçe ve kış','Buz çözücü yol tuzu','torba')) t(k, a, b)
  on conflict on constraint malzeme_sablonu_tekil do nothing $$;
select app.malzeme_sablonu_kur(id) from public.siteler;
create or replace function app.site_kur_malzeme() returns trigger language plpgsql security definer set search_path = '' as $$ begin perform app.malzeme_sablonu_kur(new.id); return new; end $$;
create trigger site_kur_3 after insert on public.siteler for each row execute function app.site_kur_malzeme();

do $$ declare t text; begin
  foreach t in array array['malzeme_sablonu','malzeme_listeleri','malzeme_kalemleri'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy oku on public.%I for select to authenticated using (site_id = (select app.site()) and (select app.rol()) in (''yonetici'',''kapici''))', t);
    execute format('create trigger a_sahip_koru before insert or update on public.%I for each row execute function app.sahip_koru()', t);
  end loop;
end $$;
create trigger z_gecmis after insert or update or delete on public.malzeme_listeleri for each row execute function app.gecmise_yaz();
grant insert, update (kategori, ad, birim, aktif) on public.malzeme_sablonu to authenticated;
create policy ekle on public.malzeme_sablonu for insert to authenticated with check (site_id = (select app.site()) and (select app.yonetici()));
create policy degistir on public.malzeme_sablonu for update to authenticated using (site_id = (select app.site()) and (select app.yonetici())) with check (site_id = (select app.site()));

-- p_kalemler: [{"kategori","ad","miktar","birim"}]
create or replace function public.malzeme_gonder(p_kalemler jsonb, p_not text default null) returns bigint language plpgsql security definer set search_path = '' as $$
declare s uuid := app.site(); v uuid; v_no bigint; n int; v_ad text := (app.ben()).ad;
begin
  if app.rol() is null or app.rol() not in ('kapici','yonetici') then raise exception 'Yetkiniz yok.' using errcode = '42501'; end if;
  if jsonb_typeof(p_kalemler) is distinct from 'array' or jsonb_array_length(p_kalemler) = 0 then raise exception 'Listeniz boş. Önce malzeme işaretleyin.'; end if;
  if jsonb_array_length(p_kalemler) > 200 then raise exception 'Bir listede en fazla 200 malzeme olabilir.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_kalemler) x(ad text, miktar numeric, birim text) where length(trim(coalesce(x.ad,''))) not between 2 and 80 or coalesce(x.miktar,0) <= 0 or x.miktar > 9999 or length(trim(coalesce(x.birim,''))) not between 1 and 20) then raise exception 'Malzeme adını ve miktarını kontrol edin.'; end if;
  perform 1 from public.siteler where id = s for update; -- numara sırası
  select coalesce(max(no),0) + 1 into v_no from public.malzeme_listeleri where site_id = s;
  insert into public.malzeme_listeleri (no, isteyen, notlar) values (v_no, v_ad, nullif(left(trim(p_not),1000),'')) returning id into v;
  insert into public.malzeme_kalemleri (liste_id, sira, kategori, ad, miktar, birim)
    select v, x.o, coalesce(nullif(left(trim(x.e->>'kategori'),60),''),'Diğer'), trim(x.e->>'ad'), (x.e->>'miktar')::numeric, trim(x.e->>'birim') from jsonb_array_elements(p_kalemler) with ordinality x(e, o);
  get diagnostics n = row_count;
  if app.rol() <> 'yonetici' then perform app.bildir_yonetici('Yeni malzeme listesi', v_ad || ' ' || n || ' malzeme istedi. Liste no ' || v_no || '.', '/malzeme'); end if;
  return v_no;
end $$;
create or replace function public.malzeme_karar(p_id uuid, p_durum text, p_not text default null) returns void language plpgsql security definer set search_path = '' as $$
declare l public.malzeme_listeleri;
begin
  perform app.yonetici_sart();
  if p_durum is null or p_durum not in ('tamam','iptal') then raise exception 'Durum geçersiz.'; end if;
  select * into l from public.malzeme_listeleri where id = p_id and site_id = app.site() for update;
  if l.id is null or l.durum <> 'yeni' then raise exception 'Bu liste zaten sonuçlanmış.'; end if;
  update public.malzeme_listeleri set durum = p_durum, karar_notu = nullif(trim(p_not),''), karar_zamani = now() where id = p_id;
  if l.created_by is distinct from auth.uid() then perform app.bildir(l.created_by, case when p_durum = 'tamam' then 'Malzemeler alındı' else 'Malzeme listesi onaylanmadı' end, 'Liste no ' || l.no || coalesce('. ' || nullif(trim(p_not),''), ''), '/malzeme'); end if;
end $$;
revoke all on function public.malzeme_gonder(jsonb,text), public.malzeme_karar(uuid,text,text) from public, anon;
grant execute on function public.malzeme_gonder(jsonb,text), public.malzeme_karar(uuid,text,text) to authenticated, service_role;
revoke all on function app.malzeme_sablonu_kur(uuid), app.site_kur_malzeme() from public, anon, authenticated;

do $$ declare t text := pg_get_functiondef('public.yonetici_ozet()'::regprocedure);
  isaret text := 'union all select jsonb_build_object(''onem'',''2'',''tur'',''bakim'''; begin
  if position(isaret in t) = 0 then raise exception 'yonetici_ozet beklenen biçimde değil'; end if;
  execute replace(t, isaret, 'union all select jsonb_build_object(''onem'',''2'',''tur'',''malzeme'',''metin'', count(*) || '' malzeme listesi bekliyor'',''link'',''/malzeme'') from public.malzeme_listeleri where site_id = s and durum = ''yeni'' having count(*) > 0
      ' || isaret);
end $$;
