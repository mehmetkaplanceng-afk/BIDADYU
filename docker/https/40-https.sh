#!/bin/sh
# Sertifika varsa HTTPS açılır; yoksa panel yalnızca HTTP ile çalışmaya devam eder.
if [ -s /etc/nginx/certs/server.crt ] && [ -s /etc/nginx/certs/server.key ]; then
    cp /etc/nginx/https.conf /etc/nginx/conf.d/https.conf
    echo "HTTPS açık"
else
    rm -f /etc/nginx/conf.d/https.conf
    echo "certs/server klasöründe sertifika yok, HTTPS kapalı"
fi
