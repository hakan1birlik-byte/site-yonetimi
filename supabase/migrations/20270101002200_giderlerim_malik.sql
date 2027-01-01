-- 22) DAİRE GİDERLERİM maliklere de açık. Her kayıt yine yalnızca ekleyene görünür: malik kiracısınınkini, kiracı malikinkini göremez.
create or replace function app.gider_ekler(p_daire uuid default null) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiller p join public.daire_kisileri k on k.kisi_id = p.kisi_id where p.id = auth.uid() and p.aktif and p.rol = 'sakin' and k.iliski in ('kiraci','malik') and (k.bitis is null or k.bitis >= app.bugun()) and (p_daire is null or k.daire_id = p_daire)) $$;
revoke all on function app.gider_ekler(uuid) from public, anon;
grant execute on function app.gider_ekler(uuid) to authenticated, service_role;
drop policy ekle on public.daire_giderleri;
create policy ekle on public.daire_giderleri for insert to authenticated with check (site_id = (select app.site()) and kullanici_id = (select auth.uid()) and app.gider_ekler(daire_id));
do $$ declare t text := pg_get_functiondef('public.ben()'::regprocedure); eski text := '''kiraci'', app.kiraci_mi()'; begin
  if position(eski in t) = 0 then raise exception 'ben beklenen biçimde değil'; end if;
  execute replace(t, eski, '''giderlerim'', app.gider_ekler()');
  foreach t in array array['app.ayar_varsayilan','public.ayarlar'] loop
    execute format($q$update %s set deger = jsonb_set(deger, '{metin}', to_jsonb(replace(deger->>'metin', 'kiracıysanız Daire Giderlerim bölümüne', 'Daire Giderlerim bölümüne'))) where anahtar = 'kvkk' and deger ? 'metin'$q$, t);
  end loop;
end $$;
drop function app.kiraci_mi(uuid);
