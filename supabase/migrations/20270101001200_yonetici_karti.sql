-- 12) YÖNETİCİ İÇİN İLETİŞİM KARTI ve taslak çizelgede planlanmamış günler
alter table public.personel drop constraint personel_gorev_check;
alter table public.personel add constraint personel_gorev_check check (gorev in ('guvenlik','danisma','kapici','yonetici'));

-- Taslak ayda hiç kimseye nöbet yazılmamış gün "izin günü" değil "plan yok" görünür
do $$ declare t text := pg_get_functiondef('public.danisma_cizelgesi(date,int)'::regprocedure);
  eski text := 'where v.personel_id = p.id and v.tarih >= date_trunc(''month'', g.g)::date and v.tarih < (date_trunc(''month'', g.g) + interval ''1 month'')::date)';
  yeni text := 'join public.personel k on k.id = v.personel_id where k.site_id = p.site_id and k.gorev = ''danisma'' and v.tarih = g.g::date)'; begin
  if position(eski in t) = 0 then raise exception 'danisma_cizelgesi beklenen biçimde değil'; end if;
  execute replace(t, eski, yeni);
end $$;
