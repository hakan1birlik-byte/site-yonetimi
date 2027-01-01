-- 19) HESABI OLANIN BAŞVURUSU: numaranın zaten hesabı varsa başvuru sessizce atlanmaz, yöneticiye düşer.
-- Yönetici onaylarsa yeni hesap açılmaz; var olan hesabın şifresi başvuruda belirlenen şifreyle değişir.
do $$ declare t text := pg_get_functiondef('public.basvuru_denetle(jsonb)'::regprocedure);
  eski text := ' or exists (select 1 from app.telefon_profilleri(t, array[p->>''rol'']))'; begin
  if position(eski in t) = 0 then raise exception 'basvuru_denetle beklenen biçimde değil'; end if;
  execute replace(t, eski, '');
end $$;

-- Başvuranın var olan hesabı: önce telefonu eşleşen kartın hesabı, yoksa aynı görevde aynı telefonla açılmış hesap
create or replace function app.basvuru_hesap(b public.kayit_basvurulari) returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiller p left join public.personel x on x.id = p.personel_id left join public.kisiler k on k.id = p.kisi_id
  where p.site_id = b.site_id and p.rol = b.rol and (coalesce(p.kisi_id, p.personel_id) = app.basvuru_eslesme(b)
    or right(regexp_replace(coalesce(x.telefon, k.telefon, ''),'\D','','g'),10) = right(regexp_replace(b.telefon,'\D','','g'),10))
  order by coalesce(p.kisi_id, p.personel_id) is not distinct from app.basvuru_eslesme(b) desc, lower(p.ad) = lower(b.ad || ' ' || b.soyad) desc, p.aktif desc, p.created_at limit 1 $$;
revoke all on function app.basvuru_hesap(public.kayit_basvurulari) from public, anon, authenticated;

drop function public.basvurular();
create function public.basvurular() returns table (id uuid, zaman timestamptz, rol text, ad text, telefon text, daire_id uuid, blok text, kapi_no text, iliski text, eslesen text, dairedekiler text, hesap text, hesap_acik boolean) language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.yonetici_sart();
  return query select b.id, b.created_at, b.rol, b.ad || ' ' || b.soyad, b.telefon, b.daire_id, bl.ad, d.kapi_no, b.iliski,
    case when b.rol = 'sakin' then (select k.ad from public.kisiler k where k.id = app.basvuru_eslesme(b)) else (select p.ad from public.personel p where p.id = app.basvuru_eslesme(b)) end,
    (select string_agg(k.ad, ', ' order by k.ad) from public.daire_kisileri dk join public.kisiler k on k.id = dk.kisi_id where dk.daire_id = b.daire_id and dk.bitis is null), h.ad, h.aktif
  from public.kayit_basvurulari b left join public.daireler d on d.id = b.daire_id left join public.bloklar bl on bl.id = d.blok_id left join public.profiller h on h.id = app.basvuru_hesap(b) where b.site_id = app.site() order by b.created_at;
end $$;
revoke all on function public.basvurular() from public, anon;
grant execute on function public.basvurular() to authenticated, service_role;

create or replace function public.basvuru_karar(p_id uuid, p_onay boolean, p_personel uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare b public.kayit_basvurulari; v uuid; v_bag uuid; h public.profiller; v_hesap uuid;
begin
  perform app.yonetici_sart();
  select * into b from public.kayit_basvurulari where id = p_id and site_id = app.site() for update;
  if b.id is null then raise exception 'Bu başvuru zaten sonuçlanmış.'; end if;
  if not p_onay then delete from auth.users u where u.id = b.auth_id and not exists (select 1 from public.profiller p where p.id = u.id); return; end if; -- başvuru da birlikte silinir
  v := app.basvuru_eslesme(b);
  v_hesap := app.basvuru_hesap(b);
  if b.rol <> 'sakin' and v is null and v_hesap is null and p_personel is not null then
    select p.id into v from public.personel p where p.id = p_personel and p.site_id = b.site_id and p.gorev = b.rol and p.aktif;
    if v is null then raise exception 'Seçilen personel kartı bu göreve uygun değil.'; end if;
    select p.id into v_hesap from public.profiller p where p.personel_id = v and p.rol = b.rol;
  end if;
  if v_hesap is not null then
    select * into h from public.profiller where id = v_hesap and site_id = b.site_id for update;
    if not h.aktif then raise exception 'Bu kişinin hesabı kapalı. Önce Ayarlar > Kullanıcılar ekranından açın.'; end if;
    if b.rol <> 'sakin' then update public.personel set telefon = b.telefon where id = h.personel_id and telefon is distinct from b.telefon;
    elsif not exists (select 1 from public.daire_kisileri where kisi_id = h.kisi_id and daire_id = b.daire_id and bitis is null) then
      insert into public.daire_kisileri (daire_id, kisi_id, iliski, baslangic) values (b.daire_id, h.kisi_id, b.iliski, app.bugun());
    end if;
    update auth.users set encrypted_password = (select u.encrypted_password from auth.users u where u.id = b.auth_id) where id = h.id;
    delete from auth.sessions where user_id = h.id; -- eski şifreyle açık kalan oturumlar kapanır
    update public.profiller set eposta = coalesce(eposta, b.eposta), kvkk_onay = b.created_at where id = h.id;
    insert into public.yasal_onaylar (site_id, kullanici_id, belge, surum, onay_zamani) values (b.site_id, h.id, 'aydinlatma', b.aydinlatma_surum, b.created_at), (b.site_id, h.id, 'kosullar', b.kosullar_surum, b.created_at) on conflict (kullanici_id, belge, surum) do nothing;
    delete from auth.users where id = b.auth_id; -- geçici hesap ve başvuru birlikte silinir
    return;
  end if;
  if v is not null and exists (select 1 from public.profiller p where p.kisi_id = v or p.personel_id = v) then raise exception 'Bu kişinin başka görevde hesabı var. Ayarlar > Kullanıcılar ekranından kontrol edin.'; end if;
  if b.rol <> 'sakin' then
    if v is null then insert into public.personel (ad, telefon, gorev, sira) values (b.ad || ' ' || b.soyad, b.telefon, b.rol, (select coalesce(max(sira),0) + 1 from public.personel where site_id = b.site_id)) returning id into v;
    else update public.personel set telefon = b.telefon where id = v and telefon is distinct from b.telefon; end if; -- girişte karttaki telefon kullanılır
  elsif v is null then
    v_bag := public.sakin_kaydet(jsonb_build_object('daire_id', b.daire_id, 'ad', b.ad, 'soyad', b.soyad, 'telefon', b.telefon, 'eposta', b.eposta, 'iliski', b.iliski));
    select dk.kisi_id into v from public.daire_kisileri dk where dk.id = v_bag;
  end if;
  perform public.profil_kaydet(b.auth_id, b.ad || ' ' || b.soyad, b.eposta, b.rol, case when b.rol <> 'sakin' then v end, case when b.rol = 'sakin' then v end, true);
  update public.profiller set kvkk_onay = b.created_at where id = b.auth_id;
  insert into public.yasal_onaylar (site_id, kullanici_id, belge, surum, onay_zamani) values (b.site_id, b.auth_id, 'aydinlatma', b.aydinlatma_surum, b.created_at), (b.site_id, b.auth_id, 'kosullar', b.kosullar_surum, b.created_at);
  delete from public.kayit_basvurulari where id = b.id;
end $$;
