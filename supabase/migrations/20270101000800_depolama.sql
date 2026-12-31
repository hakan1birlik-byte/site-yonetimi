-- 8) ÖZEL DOSYA ALANI. Yol: site_id/klasor/kullanici_id/dosya. Dosyalar yalnızca kısa süreli bağlantıyla açılır.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('belgeler','belgeler', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','application/pdf']) on conflict (id) do nothing;

create or replace function app.dosya_gorur(p_yol text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare k text[] := string_to_array(p_yol, '/'); r text := app.rol();
begin
  if r is null or k[1] is distinct from app.site()::text then return false; end if;
  if r = 'yonetici' or k[3] = auth.uid()::text then return true; end if;
  if r in ('guvenlik','danisma') and k[2] in ('olay','devriye','kargo','talep') then return true; end if;
  if r = 'kapici' and k[2] = 'kazan' then return true; end if;
  if k[2] = 'talep' then return exists (select 1 from public.talepler t left join public.talep_hareketleri h on h.talep_id = t.id where t.site_id = app.site() and (t.foto_yol = p_yol or h.foto_yol = p_yol)
    and (t.atanan_id = app.personel() or t.created_by = auth.uid() or t.daire_id in (select app.dairelerim()))); end if;
  if k[2] = 'fatura-isitma' then return exists (select 1 from public.isitma_donemleri d join public.isitma_paylari p on p.donem_id = d.id where d.fatura_yol = p_yol and p.daire_id in (select app.dairelerim())); end if;
  return false;
end $$;
revoke execute on function app.dosya_gorur(text) from public;
grant execute on function app.dosya_gorur(text) to authenticated;
create policy "belge okuma" on storage.objects for select to authenticated using (bucket_id = 'belgeler' and app.dosya_gorur(name));
create policy "belge yukleme" on storage.objects for insert to authenticated with check (bucket_id = 'belgeler' and app.rol() is not null and (storage.foldername(name))[1] = app.site()::text and (storage.foldername(name))[3] = auth.uid()::text);
