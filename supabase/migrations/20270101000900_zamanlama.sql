-- 9) ZAMANLANMIŞ İŞLER. Saatler UTC'dir: 21:05 UTC = Türkiye saatiyle 00:05
create extension if not exists pg_cron;
select cron.schedule('gunluk-isler', '5 21 * * *', $$select app.gunluk_isler()$$);
select cron.schedule('gec-kalan-kontrol', '*/5 * * * *', $$select app.gec_kalan_kontrol()$$);
