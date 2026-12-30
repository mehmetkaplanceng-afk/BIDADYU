#!/bin/sh
# Kurum içi sertifika üretir. Kullanım: sertifika <IP veya ad> [<IP veya ad> ...]
#   /out/ca.key            kök anahtar: başka yere kopyalamayın, paylaşmayın
#   /out/bidadyu-ca.crt    kök sertifika: agent klasörüne ve yönetici bilgisayarlarına kopyalanır
#   /out/server/           nginx'in kullandığı sunucu sertifikası
# Yeniden çalıştırınca kök aynı kalır; sunucu adresi değişince agent'lara dokunmak gerekmez.
set -eu
[ $# -gt 0 ] || { echo "Sunucunun adresini yazın. Örnek: sertifika sunucu-adi.local 10.0.0.5"; exit 1; }

san="DNS:localhost,IP:127.0.0.1"
for name in "$@"; do
    case "$name" in
        *[!A-Za-z0-9.-]*|"") echo "Geçersiz adres: $name"; exit 1 ;;
        *[!0-9.]*) san="$san,DNS:$name" ;;
        *) san="$san,IP:$name" ;;
    esac
done

umask 077
mkdir -p /out/server
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

if [ ! -s /out/ca.key ] || [ ! -s /out/bidadyu-ca.crt ]; then
    # Kök yalnızca iç ağ adresleri, .local bilgisayar adları ve üniversitenin alan adı için sertifika verebilir
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -sha256 -days 3650 \
        -keyout /out/ca.key -out /out/bidadyu-ca.crt -subj "/CN=BIDADYU Yerel Kok Sertifikasi" \
        -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" \
        -addext "nameConstraints=critical,permitted;DNS:localhost,permitted;DNS:local,permitted;DNS:adiyaman.edu.tr,permitted;IP:127.0.0.0/255.0.0.0,permitted;IP:10.0.0.0/255.0.0.0,permitted;IP:172.16.0.0/255.240.0.0,permitted;IP:192.168.0.0/255.255.0.0"
fi

openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout "$tmp/server.key" -out "$tmp/server.csr" -subj "/CN=$1" 2>/dev/null
printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=%s\n' "$san" > "$tmp/ext"
openssl x509 -req -sha256 -days 825 -in "$tmp/server.csr" -CA /out/bidadyu-ca.crt -CAkey /out/ca.key -extfile "$tmp/ext" -out "$tmp/server.crt" 2>/dev/null
openssl verify -CAfile /out/bidadyu-ca.crt "$tmp/server.crt" > /dev/null || {
    echo "Sertifika doğrulanamadı. Adresler iç ağ IP'si, .local adı veya adiyaman.edu.tr altında olmalı."; exit 1; }
cat "$tmp/server.key" > /out/server/server.key
cat "$tmp/server.crt" > /out/server/server.crt
echo "Hazır: $san"
