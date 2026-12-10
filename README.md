# Robo Minik

Robo Minik, Doğa Koleji için bir robot sahnesi ve EVREN destekli Türkçe sohbet uygulamasıdır. Windows sürümü Ursina ve Tkinter kullanır. Web sürümü Render’da Python ile çalışır.

## Windows

Python 3.12 ile `python -m pip install ursina` çalıştırın. EVREN hesabınızda kullanım koşullarını onaylayıp bir API anahtarı oluşturun. PowerShell 7’de anahtarı ekranda görünmeden, yalnızca mevcut oturum için girin.

```powershell
$env:EVREN_API_KEY = Read-Host 'EVREN API anahtarı' -MaskInput
python robominik.py
```

Yalnızca sohbeti açmak için `python robominik.py --chat` çalıştırın.

## Render

GitHub deposunu Render Dashboard’daki **New → Blueprint** akışında seçin. Yapılandırma deponun kökündeki `render.yaml` dosyasından alınır. `EVREN_API_KEY` değerini Render’ın gizli ortam değişkeni alanına girin. Hizmet oluşturulduğunda Environment sayfasındaki `ROBO_ACCESS_CODE` değerini uygulamayı kullanacak kişilerle paylaşın. Bu erişim kodu ve EVREN anahtarı ayrı değerlerdir.

EVREN model yönlendirmesi varsayılan olarak `auto` kullanır. Hesabınızda farklı bir model seçmeniz gerekirse `EVREN_MODEL` değerini değiştirin. Web uygulamasını yerelde denemek için anahtarı ayarladıktan sonra `python web.py` çalıştırıp [yerel sayfayı](http://127.0.0.1:8000) açın.

Sohbet geçmişi yerelde oturum belleğinde tutulur. Yanıt üretmek için son mesajlar EVREN’e iletilir.
