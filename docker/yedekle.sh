#!/bin/sh
# Sunucu çalışırken veritabanının tutarlı bir kopyasını alır. Kullanım: yedekle <dosya adı>
#   /app/data   backend'in veri klasörü
#   /out        yedeğin yazılacağı klasör
set -eu
case "${1:-}" in
    *[!A-Za-z0-9._-]*|""|.*) echo "Geçersiz dosya adı"; exit 1 ;;
esac
[ -s /app/data/bidadyu.db ] || { echo "Veritabanı bulunamadı"; exit 1; }
[ ! -e "/out/$1" ] || { echo "Bu adda bir yedek var"; exit 1; }
umask 077
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sqlite3 -readonly /app/data/bidadyu.db ".timeout 10000" "VACUUM INTO '$tmp/kopya.db'"
[ "$(sqlite3 "$tmp/kopya.db" 'PRAGMA integrity_check')" = ok ] || { echo "Yedek doğrulanamadı"; exit 1; }
cp "$tmp/kopya.db" "/out/$1"
cmp "$tmp/kopya.db" "/out/$1"
echo "Yedek hazır: $1"
