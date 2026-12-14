# YolGözü mobil dağıtımı

React Native uygulaması `mobile/` dizininde. EAS, Android ve iOS uygulamalarını bulutta derler. Kurulan deneme sürümü Expo Go veya açık bir Metro sunucusu gerektirmez.

## 1. Mobil API'yi hazırlayın

İlk 4G/5G denemesi için API'yi sürekli açık bir Linux sunucuda ve ekip erişimli Tailscale ağında çalıştırın. Docker Compose ve Tailscale'in kurulu olduğu sunucuda, repo kökünden çalıştırın:

```bash
cp -n .env.example .env
# İlk altyapı denemesi için .env içinde VLM_PROVIDER=mock ayarlayın.
# Gerçek analiz için VLM_PROVIDER=gemini ve GEMINI_API_KEY ayarlayın.
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:8000/api/health
curl -fsS http://127.0.0.1:8000/api/vision/health
tailscale serve --bg http://127.0.0.1:8000
tailscale serve status
```

Compose yalnızca API'yi sunucunun yerel `127.0.0.1:8000` adresine bağlar. VLM'e API üzerinden erişilir. SQLite verileri adlandırılmış Docker biriminde kalır. Model anahtarlarını sunucudaki `.env` dosyasında saklayın. Kamera sonucunu doğrularken `mock` çıktısını gerçek analiz olarak değerlendirmeyin.

Tailscale Serve'in verdiği `https://…ts.net` adresini kullanın. Telefonda ekip ağına bağlanın, Wi-Fi'ı kapatın ve tarayıcıdan `/api/health` ile `/api/vision/health` uçlarını kontrol edin.

Mevcut yönetim paneli ve API, telefon, canlı konum ve SOS verilerini ekip ağına erişebilen istemcilere sunar. Genel dağıtımdan önce API ve panel erişimini kullanıcı ve yönetici rollerine bağlayın. `EXPO_PUBLIC_API_URL` uygulamaya gömülen sunucu adresidir.

## 2. Kurulabilir uygulamayı derleyin

Windows, Linux veya macOS'ta repo kökünden `mobile` dizinine geçin. İlk kurulumda ekip Expo hesabıyla giriş yapıp uygulamayı ortak EAS projesine bağlayın. Var olan bir projeye bağlanıyorsanız ekipten proje kimliğini alın. `eas init` ile yazılan proje bağlantısını `mobile-gecis` dalına commit edin.

```bash
cd mobile
npm ci
npx eas-cli@latest login
npx eas-cli@latest init
```

`EXPO_PUBLIC_API_URL` değişkenini EAS projesinin `preview` ortamına ekleyin. Örnek adresi sunucunun HTTPS adresiyle değiştirin. Sonuna `/api` eklemeyin.

```bash
npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_API_URL --value https://sunucu.ekip-agi.ts.net --visibility plaintext
npx eas-cli@latest build --platform android --profile preview
```

Android derlemesi bitince EAS bağlantısındaki APK'yı telefona indirin. İlk Android derlemesinde EAS bir imzalama anahtarı oluşturabilir. Ekip hesabında yönetilen aynı anahtarı sonraki sürümlerde de kullanın.

iPhone denemesi için ekip Apple Developer hesabında test cihazını kaydedin ve iOS preview derlemesini alın. Bulut derlemesi için yerel Mac gerekmez.

```bash
npx eas-cli@latest device:create
npx eas-cli@latest build --platform ios --profile preview
```

Mağaza derlemelerinde aynı değişkeni EAS `production` ortamına üretim adresiyle ekleyin. `--profile production` Android'de Play Store için AAB, iOS'ta App Store/TestFlight için imzalı paket üretir.

## 3. Cihazda doğrulayın

- Wi-Fi kapalıyken uygulamayı açın. Kamera ve konum izinlerinin ilk açılış davranışını kontrol edin.
- Kameradan tek analiz alın. Ardından canlı kamerayı açıp ardışık seslerin çakışmadığını ve 4G/5G kesintisinden sonra bağlantının toparlandığını kontrol edin.
- Bir Erzincan hattını açın. Seçili iniş hedefinde yaklaşık yakınlık, ses ve titreşimi gerçek bir cihazda doğrulayın.
- TalkBack ve VoiceOver ile hat seçimine, analizi başlatma ve durdurmaya, izin ve bağlantı hatalarına erişimi kontrol edin.
- SOS senaryosunu test ortamında sahte bilgilerle çalıştırın.
