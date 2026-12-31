-- 17) PERSONEL BAŞVURUSU: telefonu kartla eşleşmese de onaylanır. p_personel verilirse o karta bağlanır, verilmezse yeni kart açılır.
drop function public.basvuru_karar(uuid, boolean);
create or replace function public.basvuru_karar(p_id uuid, p_onay boolean, p_personel uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare b public.kayit_basvurulari; v uuid; v_bag uuid;
begin
  perform app.yonetici_sart();
  select * into b from public.kayit_basvurulari where id = p_id and site_id = app.site() for update;
  if b.id is null then raise exception 'Bu başvuru zaten sonuçlanmış.'; end if;
  if not p_onay then delete from auth.users u where u.id = b.auth_id and not exists (select 1 from public.profiller p where p.id = u.id); return; end if; -- başvuru da birlikte silinir
  v := app.basvuru_eslesme(b);
  if b.rol <> 'sakin' and v is null and p_personel is not null then
    select p.id into v from public.personel p where p.id = p_personel and p.site_id = b.site_id and p.gorev = b.rol and p.aktif;
    if v is null then raise exception 'Seçilen personel kartı bu göreve uygun değil.'; end if;
  end if;
  if v is not null and exists (select 1 from public.profiller p where p.kisi_id = v or p.personel_id = v) then raise exception 'Bu kişinin zaten hesabı var. Şifresini unuttuysa Ayarlar > Kullanıcılar ekranından yenileyin.'; end if;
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
revoke all on function public.basvuru_karar(uuid,boolean,uuid) from public, anon;
grant execute on function public.basvuru_karar(uuid,boolean,uuid) to authenticated, service_role;
