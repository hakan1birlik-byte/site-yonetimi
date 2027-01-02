# Kurulum

Adımları sırayla yapın. Ücretsiz planlar başlangıç için yeterlidir. Hiçbir adımda bana veya başkasına şifre ya da gizli anahtar göndermeniz gerekmez.

## Önce bilgisayarınızda deneyin (isteğe bağlı)

1. [nodejs.org](https://nodejs.org) adresinden Node.js'in LTS sürümünü kurun.
2. Terminalde proje klasörünü açın, `npm install` yazın.
3. `npm run yerel` yazın. Uydurma verilerle deneme veritabanı açılır. Kapatınca girdikleriniz silinir.
4. İkinci bir terminalde `npm run dev` yazın ve `http://localhost:5173` adresini açın.
5. Deneme hesapları `yerel/demo-hesaplar.json` dosyasındadır.

> **Sizin projenizde durum:** 1–6. adımların hepsi yapıldı, bu adımları yeniden uygulamayın. Yönetici hesabınız açık; dışarıdan üyelik veritabanında kapalı. Yeni hesapları yalnızca uygulamadan (Ayarlar > Kullanıcılar) açın, Supabase ekranından açılan hesap reddedilir.
> Uygulama https://hakan1birlik-byte.github.io/site-yonetimi/ adresinde yayında. Kullandığı, herkese açık iki değer:
> `VITE_SUPABASE_URL` = `https://mqgydeiqonmewjuqgazr.supabase.co`
> `VITE_SUPABASE_ANON_KEY` = `sb_publishable_8WWmipPbZOfnyXkAXpIyGA_Q5mny2bu`

> Yayınlamadan denemek için: `npm run gercek` yazıp `http://localhost:5180` adresini açın. Buraya girdikleriniz gerçek projeye kaydedilir.

## 1. Supabase projesini açın

1. [supabase.com](https://supabase.com) adresinde hesap açın ve **New project** deyin.
2. Bölge olarak **Central EU (Frankfurt)** seçin. Veriler yurt dışında tutulur; bunu 9. adımdaki aydınlatma metninde hukukçunuzla netleştirin.
3. Veritabanı şifresini güvenli bir yerde saklayın.

## 2. Tabloları kurun

1. Supabase'de **SQL Editor** ekranını açın.
2. `supabase/migrations` klasöründeki dosyaları **adlarındaki sırayla** açın: `…0100_temel.sql` ile başlayın, `…2600_grup_mesaj_aidat_hatirlatma.sql` ile bitirin.
3. Her dosyanın tamamını kopyalayıp yapıştırın ve **Run** deyin. "Success" görmeden sonrakine geçmeyin. Hata çıkarsa durun ve hata metnini bana gönderin.

## 3. Yönetici hesabını açın

1. **Authentication > Users > Add user > Create new user** deyin. E-postanızı ve en az 10 karakterli bir şifre yazın, **Auto Confirm User** seçili olsun.
2. **Authentication > Sign In / Providers** ekranında **Allow new users to sign up** seçeneğini kapatın. Böylece kimse kendi kendine üye olamaz.
3. SQL Editor'de şu satırı kendi bilgilerinizle çalıştırın:

   ```sql
   select app.ilk_yonetici('e-postaniz@ornek.com', 'Adınız Soyadınız', 'Sitenizin Adı');
   ```

## 4. Kullanıcı açma işlevini yükleyin

Bu işlev, uygulama içinden sakin ve personel hesabı açmanızı sağlar.

1. **Edge Functions > Deploy a new function > Via Editor** deyin.
2. Adını tam olarak `kullanici-yonet` yapın.
3. `supabase/functions/kullanici-yonet/index.ts` dosyasının tamamını yapıştırıp **Deploy** deyin.
4. İşlevin ayarlarında **Verify JWT** seçeneğini kapatın. Yetkiyi işlev kendisi denetler.
5. Aynı adımlarla `bildirim-gonder` adında ikinci bir işlev açın. `supabase/functions/bildirim-gonder` klasöründeki `index.ts` ve `sifre.ts` dosyalarını ekleyin, **Verify JWT** kapalı olsun. Telefon bildirimlerini bu işlev gönderir; anahtarını ilk kullanımda kendisi üretir.

## 5. Kodu GitHub'a koyun, bağlantı bilgilerini girin

1. [github.com](https://github.com) üzerinde yeni bir depo açın. Ücretsiz planda GitHub Pages için depo **Public** olmalıdır. Kodda şifre veya kişisel veri yoktur.
2. Proje klasörünü depoya yükleyin (GitHub Desktop en kolay yoldur). Ana dalın adı `main` olmalıdır.
3. Supabase'de **Project Settings > API Keys** ekranından **Publishable key** değerini, **Data API** ekranından **Project URL** değerini kopyalayın.
4. Proje klasöründe `.env.production` adlı bir dosya açıp iki satır yazın:
   - `VITE_SUPABASE_URL=` ve Project URL
   - `VITE_SUPABASE_ANON_KEY=` ve Publishable key

> **Secret** veya **service_role** adlı anahtarı hiçbir yere yazmayın. O anahtar bütün verilere sınırsız erişir.

## 6. Yayınlayın

1. Terminalde `npm run yayinla` yazın. Testler geçerse uygulama derlenir ve `gh-pages` dalına yüklenir.
2. İlk seferde GitHub'da **Settings > Pages > Source** için **Deploy from a branch**, dal olarak `gh-pages` seçin. Site adresi aynı ekranda yazar.
3. Sonraki değişikliklerde yalnızca 1. maddeyi yineleyin.

## 7. İlk ayarlar

1. Siteye girin, **Hesabım** ekranından **İki adımlı girişi aç** deyin.
2. **Sakinler > Excel'den yükle** ile ad, soyad, daire no, cep no ve plakaları aktarın. Şablon 1–81 daire numarasıyla hazır iner; eksik daireler yüklerken açılır. m² ve arsa payını **Daireler** ekranından girin.
3. **Aidat ve Borç > Borçlandır** ekranından eski borçları aktarın.
4. **Kasa ve Gider > Hesap ve tedarikçiler** ekranında Kasa ve Banka için **Açılış bakiyesi** deyip bugünkü tutarları girin.
5. **Ayarlar** ekranında aşağıdaki varsayımları kontrol edin.

## 8. Hesapları açın

1. Önce **Personel ve Vardiya > Personel kartları** ekranından personeli ekleyin.
2. Sakin ve personel giriş ekranındaki **Kayıt ol** ile başvurur; siz **Sakinler** ekranından onaylarsınız. İsterseniz **Ayarlar > Kullanıcılar > Hesap aç** ile hesabı kendiniz açıp geçici şifre verin. Girişte cep telefonu veya kayıtlı e-posta kullanılır.
3. Telefonda siteyi açıp tarayıcı menüsünden **Ana ekrana ekle** derseniz uygulama gibi açılır.

Şifresini unutan kişiye **Ayarlar > Kullanıcılar > Yeni şifre** ile yenisini verin. Kendi şifrenizi unutursanız Supabase'de **Authentication > Users** ekranından yenileyin. İki adımlı giriş kullandığınız telefonu kaybederseniz aynı ekranda hesabınızı açıp doğrulama uygulaması kaydını (MFA factor) kaldırın.

## 9. Kişisel veriler

**Ayarlar > Kişisel veriler** ekranındaki aydınlatma metinleri ve kullanım koşulları genel bilgiye göre hazırlanmıştır. Gerçek kişileri kaydetmeden önce hukukçunuza kontrol ettirin. Uygulama T.C. kimlik no veya kart bilgisi istemez; not alanlarına da yazmayın.

## Yedek alma ve geri yükleme

- Haftada bir **Ayarlar > Yedek > Yedek indir** deyin. Dosyayı şifreli bir yerde saklayın.
- Yedeğe fotoğraf ve belge dosyaları, giriş şifreleri ve anket oyları girmez.

**Aynı projeye geri yüklemek:**

1. Yedek dosyasını proje klasörüne koyun.
2. Terminalde `npm run geri-yukle -- site-yedek-2027-01-04.json` yazın (dosya adını değiştirin).
3. Oluşan `.sql` dosyasını SQL Editor'de çalıştırın.

Var olan kayıtlar yedekteki hallerine döner, silinenler geri gelir. Yedekten sonra eklenenler silinmez.

**Yeni bir projeye geri yüklemek:** Yeni projede 1. ve 2. adımı yapın, 3. adımın yalnızca 1. ve 2. maddelerini uygulayın. Sonra 2. komutun sonuna `--yeni-proje` ekleyin. Kişilerin giriş hesaplarını yeniden açmanız gerekir.

## Kullanılan varsayımlar

| Konu | Şu anki hali | Nereden değişir |
|---|---|---|
| Daireler | 81 daire, tek yapı; ekranlarda blok yazmaz. Örnek veri denemek için 3 blokludur | Daireler, Ayarlar > Site |
| Aidat | Daireye eşit. Tutar boş, otomatik borçlandırma kapalı | Ayarlar > Aidat ve borç |
| Son ödeme günü | Ayın 10'u | Ayarlar > Aidat ve borç |
| Gecikme tazminatı | Aylık %5, gün gün, basit hesap | Ayarlar > Aidat ve borç |
| Isınma | %70 tüketim, %30 alan. Isı ölçer değerleri Excel'den | Ayarlar > Isıtma |
| Sıcak su | Merkezi değil | Ayarlar > Isıtma |
| Kazan sınırları | Boş. Yetkili servisin değerlerini girin | Ayarlar > Isıtma |
| Güvenlik | 7 gün 24 saat, aynı anda bir kişi | Ayarlar > Vardiya ve mesai |
| Danışma ve bina görevlisi | Hafta içi 09.00–18.00, bir saat ara | Ayarlar > Vardiya ve mesai |
| Yeniden değerleme oranı | 2027 için %27,83 girili. Resmî Gazete'den doğrulayın | Ayarlar > Aidat ve borç |

Hukuki oran ve süreler genel bilgiye göre girildi. Kullanmadan önce yönetim planınıza göre hukukçunuza ve mali müşavirinize kontrol ettirin.

## Bu sürümde olmayanlar

Şunlar ücretli hizmet, ayrı sözleşme veya hesap gerektirir; uygulamada varmış gibi gösterilmez:

- Otomatik WhatsApp, SMS ve e-posta. Şimdilik WhatsApp düğmesi hazır mesajı açar, siz gönderirsiniz.
- Telefona anlık bildirim. Bildirimler uygulama içindeki zilde görünür.
- Kartla online ödeme.
